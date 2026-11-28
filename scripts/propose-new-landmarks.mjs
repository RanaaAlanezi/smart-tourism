// READ-ONLY step 2 of adding landmarks: Qwen reads each Wikidata candidate's
// Arabic Wikipedia article, decides whether it's a place worth a visitor's
// trip with enough written about it, and if so writes the landmark record
// from the article alone. Writes the result to a JSON file; it does NOT
// touch Firestore (scripts/apply-new-landmarks.mjs does, after review).
//
//   node --env-file=.env.local scripts/propose-new-landmarks.mjs scripts/data/wikidata-candidates.json scripts/data/new-landmarks.json
//   add --resume to keep candidates an earlier run already decided
//
// Needs OPENROUTER_API_KEY; the model is QWEN_WRITER_MODEL (default
// qwen/qwen3-235b-a22b-2507). Every fact in a record must come from the
// article it was written from, which is stored with it as its source.
import fs from "node:fs";
import { initializeApp } from "firebase/app";
import { getFirestore, collection, getDocs } from "firebase/firestore";

const [IN, OUT] = process.argv.slice(2).filter((a) => !a.startsWith("--"));
const resume = process.argv.includes("--resume");
if (!IN || !OUT) {
  console.error("Usage: node --env-file=.env.local scripts/propose-new-landmarks.mjs <candidates.json> <new-landmarks.json> [--resume]");
  process.exit(1);
}
if (!process.env.OPENROUTER_API_KEY) {
  console.error("OPENROUTER_API_KEY is not set.");
  process.exit(1);
}

const MODEL = process.env.QWEN_WRITER_MODEL || "qwen/qwen3-235b-a22b-2507";
const UA = "SmartTourismApp/1.0 (student project; https://github.com/RanaaAlanezi)";
// Below this an article rarely says enough for a landmark page.
const MIN_ARTICLE_CHARS = 500;
const MAX_ARTICLE_CHARS = 6000;
// Qwen's 1-5 judgement of how worthwhile a visit is; below this, skipped.
const MIN_WORTH = 3;
// An existing landmark this close, sharing a word of its name, is the same place.
const DUPLICATE_KM = 3;
const PARALLEL = 4;

const CATEGORIES = ["historical", "archaeological", "natural", "beaches", "urban", "cultural"];
const REGIONS = [
  "منطقة الرياض", "منطقة مكة المكرمة", "منطقة المدينة المنورة", "منطقة القصيم", "المنطقة الشرقية",
  "منطقة عسير", "منطقة تبوك", "منطقة حائل", "منطقة الحدود الشمالية", "منطقة جازان",
  "منطقة نجران", "منطقة الباحة", "منطقة الجوف",
];

const firebaseConfig = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function km(a, b) {
  const toRad = (d) => (d * Math.PI) / 180;
  const h =
    Math.sin(toRad(b.latitude - a.latitude) / 2) ** 2 +
    Math.cos(toRad(a.latitude)) * Math.cos(toRad(b.latitude)) * Math.sin(toRad(b.longitude - a.longitude) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

async function fetchRetry(url, options = {}) {
  for (let attempt = 0; ; attempt++) {
    try {
      const res = await fetch(url, options);
      if (res.ok || attempt === 3 || (res.status < 500 && res.status !== 429)) return res;
    } catch (err) {
      if (attempt === 3) throw err;
    }
    await sleep(3000 * (attempt + 1));
  }
}

const TRAILING_SECTIONS = /\n==\s*(انظر أيضًا|انظر أيضا|المراجع|مراجع|وصلات خارجية|مصادر|هوامش)\s*==[\s\S]*$/;

async function article(title) {
  const url = new URL("https://ar.wikipedia.org/w/api.php");
  for (const [k, v] of Object.entries({ action: "query", format: "json", formatversion: 2, titles: title, redirects: 1, prop: "extracts", explaintext: 1 })) {
    url.searchParams.set(k, String(v));
  }
  const res = await fetchRetry(url, { headers: { "User-Agent": UA } });
  if (!res.ok) throw new Error(`wikipedia ${res.status}`);
  const page = (await res.json()).query?.pages?.[0];
  if (!page?.extract) return null;
  const text = page.extract
    .replace(TRAILING_SECTIONS, "")
    .replace(/\n={2,}\s*([^=\n]+?)\s*={2,}/g, "\n$1:")
    .replace(/\n{2,}/g, "\n")
    .trim();
  return { title: page.title, text: text.slice(0, MAX_ARTICLE_CHARS) };
}

const distinctive = (text) =>
  (text || "")
    .toLowerCase()
    .split(/[\s\-_'’(),.]+/)
    .map((w) => w.replace(/^(al|ال)-?(?=\S{3})/, ""))
    .filter((w) => w.length > 2 && !["قلعة", "قصر", "مسجد", "جبل", "جزيرة", "متحف", "سوق", "وادي", "castle", "palace", "mosque", "mountain", "island", "museum"].includes(w));

function duplicateOf(candidate, existing) {
  const words = new Set([...distinctive(candidate.arTitle), ...distinctive(candidate.enTitle)]);
  return existing.find(
    (l) =>
      l.latitude != null &&
      km(candidate, l) <= DUPLICATE_KM &&
      [...distinctive(l.name), ...distinctive(l.nameEn)].some((w) => words.has(w))
  );
}

function prompt(candidate, source) {
  return (
    `You are writing landmark records for "Smart Tourism", a guide to visiting Saudi Arabia.\n` +
    `Below is the Arabic Wikipedia article "${source.title}". Wikidata says it is a ${candidate.kinds.join(" / ")}` +
    `${candidate.region ? ` in ${candidate.region}` : ""}${candidate.admin ? ` (administrative area: ${candidate.admin})` : ""}, at ${candidate.latitude.toFixed(4)}, ${candidate.longitude.toFixed(4)}.\n\n` +
    `ARTICLE:\n${source.text}\n\n` +
    `Decide first whether this is a place a tourist or visitor would actually go to and enjoy (a known landmark, heritage site, museum, natural attraction, island visitors can reach, historic mosque...), and whether the article says enough to describe it. ` +
    `An ordinary neighbourhood mosque, an uninhabited islet nobody visits, a mountain known only by name, or an article with almost no information should get "include": false.\n\n` +
    `Reply with JSON only, with these fields:\n` +
    `{"include": true|false, "worth": 1-5 (how worthwhile a visit is; 5 = famous must-see), "reason": "<short English reason>",\n` +
    ` "name": "<Arabic name as visitors know it>", "nameEn": "<English name>",\n` +
    ` "category": one of ${JSON.stringify(CATEGORIES)} (historical = forts, palaces, old towns; archaeological = ancient ruins, rock art, inscriptions; natural = mountains, valleys, caves, deserts; beaches = coasts and islands; urban = modern city sights, towers, parks; cultural = museums, markets, heritage villages),\n` +
    ` "religious": true if it is itself a mosque or religious site,\n` +
    ` "city": "<Arabic name of the city or town it is in or next to>", "cityEn": "<English>",\n` +
    ` "region": exactly one of ${JSON.stringify(REGIONS)},\n` +
    ` "summary": "<one Arabic sentence, at most 15 words>", "summaryEn": "<the same in English>",\n` +
    ` "facts": "<2 to 4 Arabic sentences in Modern Standard Arabic>", "factsEn": "<the same in English>",\n` +
    ` "keyFacts": "<short 'Label: value' pairs with English labels separated by ' | ', e.g. 'Built: 1865 | Height: 30 meters'>"}\n\n` +
    `Every name, date, number and claim in summary, facts and keyFacts must be stated in the article above. Do not add anything from your own knowledge. If the article gives no figures, keyFacts may be short. ` +
    `Never write a superlative ("the largest", "the oldest", "the first") unless the article says it.`
  );
}

async function askQwen(text) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const res = await fetchRetry("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: `Bearer ${process.env.OPENROUTER_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({ model: MODEL, temperature: 0.1, max_tokens: 1400, messages: [{ role: "user", content: text }] }),
    });
    const content = res.ok ? (await res.json()).choices?.[0]?.message?.content : null;
    const json = content?.match(/\{[\s\S]*\}/)?.[0];
    if (json) {
      try {
        return JSON.parse(json);
      } catch {
        // Malformed JSON — ask again.
      }
    }
    await sleep(2000 * (attempt + 1));
  }
  throw new Error("no usable JSON from the model");
}

const slug = (text) =>
  text
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);

// One candidate -> { status, ... }.
async function decide(candidate, existing) {
  const duplicate = duplicateOf(candidate, existing);
  if (duplicate) return { status: "duplicate", of: duplicate.id };
  const source = await article(candidate.arTitle);
  if (!source || source.text.length < MIN_ARTICLE_CHARS) return { status: "thin", chars: source?.text.length ?? 0 };

  const r = await askQwen(prompt(candidate, source));
  if (!r.include || Number(r.worth) < MIN_WORTH) return { status: "skipped", worth: r.worth, reason: r.reason };
  const problems = [
    !CATEGORIES.includes(r.category) && `category ${r.category}`,
    !REGIONS.includes(r.region) && `region ${r.region}`,
    !(r.name && r.nameEn && r.city && r.summary && r.facts) && "missing fields",
  ].filter(Boolean);
  if (problems.length) return { status: "invalid", reason: problems.join(", ") };

  return {
    status: "ok",
    record: {
      id: slug(r.nameEn),
      name: r.name.trim(),
      nameEn: r.nameEn.trim(),
      category: r.category,
      city: r.city.trim(),
      cityEn: r.cityEn?.trim() || null,
      region: r.region,
      summary: r.summary.trim(),
      summaryEn: r.summaryEn?.trim() || null,
      facts: r.facts.trim(),
      factsEn: r.factsEn?.trim() || null,
      keyFacts: r.keyFacts?.trim() || null,
      latitude: candidate.latitude,
      longitude: candidate.longitude,
      tags: r.religious ? ["religious"] : [],
      worth: Number(r.worth),
      source: {
        wikipedia: `https://ar.wikipedia.org/wiki/${encodeURIComponent(source.title.replaceAll(" ", "_"))}`,
        wikidata: `https://www.wikidata.org/wiki/${candidate.wikidata}`,
      },
    },
  };
}

async function main() {
  const candidates = JSON.parse(fs.readFileSync(IN, "utf8"));
  const db = getFirestore(initializeApp(firebaseConfig));
  const existing = (await getDocs(collection(db, "landmarks"))).docs.map((d) => ({ id: d.id, ...d.data() }));
  const previous = resume && fs.existsSync(OUT) ? JSON.parse(fs.readFileSync(OUT, "utf8")) : [];
  const done = new Map(previous.filter((r) => r.status !== "error").map((r) => [r.wikidata, r]));

  const results = [];
  let next = 0;
  // Windows briefly locks a file another program (the editor, a virus
  // scanner) is reading; a save that hits that is skipped, and the next one
  // writes everything anyway.
  const save = () => {
    try {
      fs.writeFileSync(OUT, JSON.stringify(results, null, 2) + "\n");
    } catch (err) {
      console.warn(`(couldn't save just now: ${err.code})`);
    }
  };

  async function worker() {
    while (next < candidates.length) {
      const candidate = candidates[next++];
      let result = done.get(candidate.wikidata);
      if (!result) {
        try {
          result = { wikidata: candidate.wikidata, arTitle: candidate.arTitle, ...(await decide(candidate, existing)) };
        } catch (err) {
          result = { wikidata: candidate.wikidata, arTitle: candidate.arTitle, status: "error", reason: err.cause?.code || err.message };
        }
        const note = result.record ? `${result.record.name} (${result.record.category}, ${result.record.city}, worth ${result.record.worth})` : result.reason || result.of || "";
        console.log(`${result.status.padEnd(9)} ${candidate.arTitle}  ${note}`);
      }
      results.push(result);
      save();
    }
  }
  await Promise.all(Array.from({ length: PARALLEL }, worker));

  // Two candidates can come out as the same landmark id; number the repeats.
  const seen = new Map(existing.map((l) => [l.id, 1]));
  for (const r of results.filter((x) => x.record)) {
    const n = seen.get(r.record.id) || 0;
    if (n) r.record.id = `${r.record.id}-${n + 1}`;
    seen.set(r.record.id, n + 1);
  }
  save();

  const count = (s) => results.filter((r) => r.status === s).length;
  console.log(`\nok ${count("ok")}, skipped ${count("skipped")}, thin ${count("thin")}, duplicate ${count("duplicate")}, invalid ${count("invalid")}, error ${count("error")} (of ${results.length})`);
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
