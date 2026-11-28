// READ-ONLY step: proposes a freely licensed photo for every landmark from
// Wikimedia Commons, chosen by Qwen. Writes a review report (JSON) and a
// side-by-side preview page (HTML next to it); it does NOT touch Firestore.
// Apply the result afterwards with scripts/apply-landmark-images.mjs.
//
//   node --env-file=.env.local scripts/propose-landmark-images.mjs scripts/data/landmark-images.json
//   add --landmarks=<new-landmarks.json> to choose photos for landmarks not yet
//   in Firestore (the "ok" records from scripts/propose-new-landmarks.mjs)
//   add --resume to keep the landmarks an earlier run already finished
//   (the report is saved after every landmark) and redo the rest, including
//   any that failed with a network error
//
// Needs OPENROUTER_API_KEY; the vision model is QWEN_VISION_MODEL (default
// qwen/qwen3.7-flash).
//
// 1. Candidates. The landmark's English and Arabic names are looked up on
//    English/Arabic Wikipedia. An article titled exactly like the landmark
//    is about it, so all the photos in it are candidates (unless its
//    coordinates are far away: "Kingdom Tower" is Jeddah's, not Riyadh's).
//    From a search result only the lead photo is, and only when the article
//    is near the landmark and shares a distinctive word with its name — a
//    name search alone matched "Al-Qarah Mountain" (Al-Ahsa) to the Dhofar
//    Mountains in Oman. Geotagged Commons photos taken near the landmark,
//    whose file names mention it, are added too.
// 2. Qwen looks at each candidate and says whether it shows the landmark
//    (not a sign, a map, a satellite view or somewhere else) and how good a
//    banner photo it is; the best accepted one is proposed.
// Status: ok = Qwen accepted a photo from an article about the landmark,
// review = Qwen accepted a photo whose link to the landmark is weaker (a
// search result or a nearby photo — worth a look), none = nothing accepted.
import fs from "node:fs";
import path from "node:path";
import { initializeApp } from "firebase/app";
import { getFirestore, collection, getDocs } from "firebase/firestore";

const OUT = process.argv.slice(2).find((a) => !a.startsWith("--"));
const resume = process.argv.includes("--resume");
const landmarksFile = process.argv.find((a) => a.startsWith("--landmarks="))?.slice("--landmarks=".length);
if (!OUT) {
  console.error("Usage: node --env-file=.env.local scripts/propose-landmark-images.mjs <report.json>");
  process.exit(1);
}
if (!process.env.OPENROUTER_API_KEY) {
  console.error("OPENROUTER_API_KEY is not set (Qwen judges the photos through OpenRouter).");
  process.exit(1);
}

const VISION_MODEL = process.env.QWEN_VISION_MODEL || "qwen/qwen3.7-flash";
// Wikimedia's API policy asks for an identifying User-Agent.
const UA = "SmartTourismApp/1.0 (student project; https://github.com/RanaaAlanezi)";
const OK_KM = 15;
// Mountain ranges, seas and island groups have one article coordinate for a
// very large area, so a farther article can still be the right one.
const REVIEW_KM = 80;
const COMMONS_RADIUS_M = 3000;
const MIN_WIDTH = 900;
// Commons only serves thumbnails at its standard widths (330, 500, 960,
// 1280, ...); any other width is refused with a 400.
const BANNER_WIDTH = 1280;
const JUDGE_WIDTH = 960;
const PHOTOS_PER_ARTICLE = 5;
const MAX_CANDIDATES = 8;
const PARALLEL = 4;
// Below this Qwen's own description is "blurry, dark or badly framed".
const MIN_QUALITY = 3;
// File names that are almost never a photo of the place itself.
const NOT_A_PHOTO = /logo|map|flag|seal|emblem|diagram|plan|satellite|ISS-\d|calligraphy|خريطة|شعار|علم_/i;
const PHOTO_EXT = /\.(jpe?g|png|webp)$/i;

const firebaseConfig = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// fetch, retried when the connection drops (a run makes hundreds of
// requests, and one reset connection shouldn't end it) or the server answers
// with a temporary error. Resolves with the last response either way.
async function fetchRetry(url, options = {}) {
  for (let attempt = 0; ; attempt++) {
    try {
      const res = await fetch(url, options);
      if (res.ok || attempt === 2 || (res.status < 500 && res.status !== 429)) return res;
    } catch (err) {
      if (attempt === 2) throw err;
    }
    await sleep(2000 * (attempt + 1));
  }
}

function km(a, b) {
  const R = 6371;
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLon = toRad(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

async function api(host, params) {
  const url = new URL(`https://${host}/w/api.php`);
  for (const [k, v] of Object.entries({ action: "query", format: "json", formatversion: 2, ...params })) {
    url.searchParams.set(k, String(v));
  }
  const res = await fetchRetry(url, { headers: { "User-Agent": UA } });
  if (!res.ok) throw new Error(`${host} request failed (${res.status}): ${url}`);
  return res.json();
}

const stripHtml = (s) => (s || "").replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
const isPhotoName = (fileName) => PHOTO_EXT.test(fileName) && !NOT_A_PHOTO.test(fileName);

// Commons details for a file, or null if it isn't a usable photograph there
// (files uploaded only to a Wikipedia under "fair use" aren't freely licensed).
async function commonsPhoto(fileName) {
  if (!isPhotoName(fileName)) return null;
  const data = await api("commons.wikimedia.org", {
    titles: `File:${fileName}`,
    prop: "imageinfo",
    iiprop: "url|size|extmetadata",
    iiurlwidth: BANNER_WIDTH,
  });
  const info = data.query?.pages?.[0]?.imageinfo?.[0];
  if (!info || info.width < MIN_WIDTH || info.width / info.height > 3 || info.height / info.width > 1.6) return null;
  const meta = info.extmetadata || {};
  return {
    file: fileName,
    url: info.thumburl || info.url,
    width: info.width,
    height: info.height,
    author: stripHtml(meta.Artist?.value) || "Unknown",
    license: stripHtml(meta.LicenseShortName?.value) || "See source",
    licenseUrl: meta.LicenseUrl?.value || null,
    sourceUrl: info.descriptionurl,
  };
}

// Words that say what kind of place it is rather than which one: an article
// sharing only "mosque" with the landmark's name is about another mosque.
const GENERIC = new Set(
  (
    "the and of al el mosque palace castle fort fortress mountain mountains village heritage historic historical museum park tower market souq souk island islands beach lake cave center centre district gate house city old site art rock" +
    " " +
    "ال قلعة قصر مسجد جبل جبال قرية التراثية تراثية متحف حديقة برج سوق جزيرة جزر شاطئ بحيرة غار كهف مركز حي بوابة بيت مدينة القديمة التاريخي التاريخية"
  ).split(" ")
);

const distinctiveWords = (text) =>
  (text || "")
    .toLowerCase()
    .split(/[\s\-_'’(),.]+/)
    .map((w) => w.replace(/^(al|ال)-?(?=\S{3})/, ""))
    .filter((w) => w.length > 2 && !GENERIC.has(w));

function namesShareWord(landmark, title) {
  const own = new Set([...distinctiveWords(landmark.nameEn), ...distinctiveWords(landmark.name)]);
  return distinctiveWords(title).some((w) => own.has(w));
}

// Articles on one Wikipedia, with each one's coordinates and lead image:
// either the article whose title is exactly `query` (following redirects),
// or the top search results for it.
async function articles(lang, query, exact) {
  const data = await api(`${lang}.wikipedia.org`, {
    ...(exact ? { titles: query, redirects: 1 } : { generator: "search", gsrsearch: query, gsrlimit: 5 }),
    prop: "coordinates|pageimages",
    piprop: "name",
    colimit: "max",
  });
  return (data.query?.pages || [])
    .filter((p) => !p.missing)
    .sort((a, b) => (a.index ?? 0) - (b.index ?? 0))
    .map((p) => ({
      title: p.title,
      wiki: `${lang}:${p.title}`,
      image: p.pageimage,
      coord: p.coordinates?.[0] ? { lat: p.coordinates[0].lat, lon: p.coordinates[0].lon } : null,
    }));
}

// The photos an article shows, by file name (its lead photo first).
async function articlePhotos(lang, title, lead) {
  const data = await api(`${lang}.wikipedia.org`, { titles: title, prop: "images", imlimit: 50 });
  const names = (data.query?.pages?.[0]?.images || []).map((i) => i.title.replace(/^[^:]+:/, "").replaceAll(" ", "_"));
  return [...new Set([lead, ...names].filter((n) => n && isPhotoName(n)))].slice(0, PHOTOS_PER_ARTICLE);
}

async function wikipediaCandidates(landmark, here) {
  // A record written from a Wikipedia article: that article is about it.
  const sourced = landmark.source?.wikipedia?.match(/^https:\/\/(ar|en)\.wikipedia\.org\/wiki\/(.+)$/);
  const names = [
    sourced && [sourced[1], decodeURIComponent(sourced[2]).replaceAll("_", " ")],
    landmark.nameEn && ["en", landmark.nameEn],
    ["ar", landmark.name],
  ].filter(Boolean);
  const attempts = [
    ...names.map(([lang, name]) => [lang, name, true]),
    ...names.map(([lang, name]) => [lang, name, false]),
    ["ar", `${landmark.name} ${landmark.city}`, false],
  ];
  const found = [];
  for (const [lang, query, exact] of attempts) {
    for (const article of await articles(lang, query, exact)) {
      if (!exact && (!article.image || !article.coord || !namesShareWord(landmark, article.title))) continue;
      const distanceKm = article.coord ? Math.round(km(here, article.coord) * 10) / 10 : null;
      if (distanceKm != null && distanceKm > REVIEW_KM) continue;
      const trusted = exact && (distanceKm == null || distanceKm <= OK_KM);
      const files = exact ? await articlePhotos(lang, article.title, article.image) : [article.image];
      for (const file of files) found.push({ file, wiki: article.wiki, distanceKm, trusted, via: exact ? "wikipedia-title" : "wikipedia-search" });
    }
  }
  return found;
}

// Geotagged Commons photos near the landmark whose file name shares a word
// with the landmark's name (nearby photos are often of something else).
async function commonsNearbyCandidates(landmark, here) {
  const words = [...distinctiveWords(landmark.nameEn), ...distinctiveWords(landmark.name)];
  if (!words.length) return [];
  const data = await api("commons.wikimedia.org", {
    list: "geosearch",
    gscoord: `${here.lat}|${here.lon}`,
    gsradius: COMMONS_RADIUS_M,
    gsnamespace: 6,
    gslimit: 50,
  });
  return (data.query?.geosearch || [])
    .map((hit) => ({ file: hit.title.replace(/^File:/, "").replaceAll(" ", "_"), dist: hit.dist }))
    .filter((hit) => words.some((w) => hit.file.toLowerCase().includes(w)))
    .slice(0, 3)
    .map((hit) => ({ file: hit.file, wiki: null, distanceKm: Math.round(hit.dist / 100) / 10, trusted: false, via: "commons-nearby" }));
}

const thumbAt = (url, width) => (url.includes("/thumb/") ? url.replace(/\/\d+px-/, `/${width}px-`) : url);

// Qwen's verdict on one candidate photo: { shows_landmark, quality, reason }.
async function judge(landmark, photo) {
  const image = await fetchRetry(thumbAt(photo.url, JUDGE_WIDTH), { headers: { "User-Agent": UA } });
  if (!image.ok) return { shows_landmark: false, quality: 0, reason: `image download failed (${image.status})` };
  const mime = image.headers.get("content-type") || "image/jpeg";
  const dataUrl = `data:${mime};base64,${Buffer.from(await image.arrayBuffer()).toString("base64")}`;
  const about = `"${landmark.nameEn || landmark.name}" (${landmark.name}), a ${landmark.category} landmark in ${landmark.city}, Saudi Arabia. Description: ${landmark.summary}`;
  const prompt =
    `This photo is a candidate banner photo for the landmark ${about}\n` +
    `Judge it and reply with JSON only: {"shows_landmark": true|false, "quality": 1-5, "reason": "<one short English sentence>"}. ` +
    `shows_landmark is false for an information sign, a map, a satellite view, a painting or drawing, a logo, a close-up where the place can't be recognised, or a photo of a different place. ` +
    `quality: 5 = sharp, well-composed photo a tourist would want to see; 1 = blurry, dark or badly framed.`;

  for (let attempt = 0; attempt < 3; attempt++) {
    const res = await fetchRetry("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: `Bearer ${process.env.OPENROUTER_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: VISION_MODEL,
        temperature: 0,
        max_tokens: 300,
        // A yes/no look at a photo doesn't need it, and the model's thinking
        // otherwise uses up max_tokens before it writes the answer.
        reasoning: { enabled: false },
        messages: [{ role: "user", content: [{ type: "text", text: prompt }, { type: "image_url", image_url: { url: dataUrl } }] }],
      }),
    });
    const content = res.ok ? (await res.json()).choices?.[0]?.message?.content : null;
    const json = content?.match(/\{[\s\S]*\}/)?.[0];
    if (json) {
      try {
        const v = JSON.parse(json);
        return { shows_landmark: v.shows_landmark === true, quality: Number(v.quality) || 0, reason: String(v.reason || "") };
      } catch {
        // Malformed JSON — ask again.
      }
    }
    await sleep(2000 * (attempt + 1));
  }
  return { shows_landmark: false, quality: 0, reason: "no usable answer from the model" };
}

function previewHtml(rows) {
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const cards = rows
    .map((r) => {
      const where = r.via ? `<br>${esc(r.via)} · ${r.distanceKm ?? "?"} km<br>${esc(r.wiki || "")}` : "";
      const verdict = r.qwen ? `<br><i>Qwen: ${r.qwen.quality}/5 — ${esc(r.qwen.reason)}</i>` : "";
      const proposed = r.url
        ? `<a href="${esc(r.sourceUrl)}"><img src="${esc(thumbAt(r.url, 500))}"></a><br><small>${esc(r.author)} · ${esc(r.license)}</small>`
        : "—";
      return `<tr class="${r.status}"><td><b>${esc(r.name)}</b><br>${esc(r.id)}<br><span class="tag">${r.status}</span>
<br>${r.judged ?? 0} photo(s) judged${where}${verdict}</td>
<td>${r.oldImage ? `<img src="../../public${esc(r.oldImage)}">` : "—"}</td><td>${proposed}</td></tr>`;
    })
    .join("\n");
  return `<!doctype html><meta charset="utf-8"><title>Landmark images review</title>
<style>body{font-family:system-ui;margin:16px}table{border-collapse:collapse;width:100%}td{border:1px solid #ccc;padding:6px;vertical-align:top;width:33%}
img{max-width:100%;max-height:220px}.tag{padding:1px 6px;border-radius:4px;background:#eee}.ok .tag{background:#c8f0c8}.review .tag{background:#fde7a8}.none .tag{background:#f6c2c2}</style>
<h1>Wikimedia photos chosen by Qwen</h1><p>Left: current image. Right: the photo Qwen picked (click for its source page). Set "use": false in the JSON for any you don't want.</p>
<table><tr><th>Landmark</th><th>Current</th><th>Proposed</th></tr>${cards}</table>`;
}

async function proposeFor(landmark, here) {
  const seen = new Set();
  const candidates = [...(await wikipediaCandidates(landmark, here)), ...(await commonsNearbyCandidates(landmark, here))]
    .filter((c) => !seen.has(c.file) && seen.add(c.file))
    .slice(0, MAX_CANDIDATES);

  const judged = [];
  for (const candidate of candidates) {
    const photo = await commonsPhoto(candidate.file);
    if (!photo) continue;
    judged.push({ ...candidate, ...photo, qwen: await judge(landmark, photo) });
  }
  // Best photo first; among equals, one from an article about the landmark.
  const accepted = judged
    .filter((c) => c.qwen.shows_landmark && c.qwen.quality >= MIN_QUALITY)
    .sort((a, b) => b.qwen.quality - a.qwen.quality || b.trusted - a.trusted);
  const rejected = judged.filter((c) => !accepted.includes(c)).map((c) => ({ file: c.file, qwen: c.qwen }));
  const best = accepted[0];
  if (!best) return { status: "none", use: false, judged: judged.length, rejected };
  const { trusted, ...chosen } = best;
  return { ...chosen, status: trusted ? "ok" : "review", use: true, judged: judged.length, rejected };
}

async function main() {
  const docs = landmarksFile
    ? JSON.parse(fs.readFileSync(landmarksFile, "utf8"))
        .filter((r) => r.status === "ok" && r.record)
        .map((r) => ({ id: r.record.id, data: () => r.record }))
    : (await getDocs(collection(getFirestore(initializeApp(firebaseConfig)), "landmarks"))).docs;
  const snap = { docs };
  const previous = resume && fs.existsSync(OUT) ? JSON.parse(fs.readFileSync(OUT, "utf8")) : [];
  const rows = [];
  // Several landmarks at once: almost all the time goes on waiting for
  // Wikimedia and the model, not on this machine.
  let next = 0;
  async function worker() {
    while (next < snap.docs.length) {
      const d = snap.docs[next++];
      const landmark = d.data();
      // Rows Qwen judged (they carry a "judged" count) and that didn't fail.
      const kept = previous.find((r) => r.id === d.id && r.judged != null && !r.reason?.startsWith("error:"));
      if (kept) {
        rows.push(kept);
        continue;
      }
      const base = { id: d.id, name: landmark.name, oldImage: landmark.image || null };
      if (landmark.latitude == null || landmark.longitude == null) {
        rows.push({ ...base, status: "none", reason: "landmark has no coordinates to check a match against", use: false });
        continue;
      }
      let row;
      try {
        row = { ...base, ...(await proposeFor(landmark, { lat: landmark.latitude, lon: landmark.longitude })) };
      } catch (err) {
        // Wikimedia or OpenRouter kept failing for this one; the rest still run.
        row = { ...base, status: "none", use: false, reason: `error: ${err.cause?.code || err.message}` };
      }
      rows.push(row);
      // Saved as it goes, so a run cut short can be picked up with --resume.
      // (A save that hits a file Windows has briefly locked is skipped; the
      // next one writes everything.)
      try {
        fs.writeFileSync(OUT, JSON.stringify(rows, null, 2) + "\n");
      } catch (err) {
        console.warn(`(couldn't save just now: ${err.code})`);
      }
      const pick = row.file ? ` -> ${row.file} (Qwen ${row.qwen.quality}/5, ${row.judged} judged)` : ` (${row.reason || `${row.judged} judged`})`;
      console.log(`${row.status.padEnd(6)} ${d.id}${pick}`);
    }
  }
  await Promise.all(Array.from({ length: PARALLEL }, worker));

  // One photo proposed for several landmarks is right for at most one of
  // them (Jabal al-Nour and Hira Cave can share; AlUla Oasis and Old Town
  // likely shouldn't) — so none of them is applied without a look.
  const byFile = Map.groupBy(rows.filter((r) => r.file), (r) => r.file);
  for (const group of byFile.values()) {
    if (group.length < 2) continue;
    for (const r of group) Object.assign(r, { status: "review", use: false, reason: `same photo as ${group.filter((o) => o !== r).map((o) => o.id).join(", ")}` });
  }

  fs.writeFileSync(OUT, JSON.stringify(rows, null, 2) + "\n");
  const htmlPath = OUT.replace(/\.json$/, "") + ".preview.html";
  fs.writeFileSync(htmlPath, previewHtml(rows));
  const count = (s) => rows.filter((r) => r.status === s).length;
  const judgedTotal = rows.reduce((n, r) => n + (r.judged || 0), 0);
  console.log(`\nQwen (${VISION_MODEL}) judged ${judgedTotal} photos.`);
  console.log(`ok ${count("ok")}, review ${count("review")}, none ${count("none")} (of ${rows.length}); ${rows.filter((r) => r.use).length} to apply`);
  console.log(`Report: ${OUT}\nPreview: ${path.resolve(htmlPath)}`);
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
