// READ-ONLY step 1 of adding landmarks: lists candidate Saudi landmarks from
// Wikidata — places in Saudi Arabia, with coordinates and an Arabic
// Wikipedia article, of a kind a visitor would go to (forts, palaces,
// museums, archaeological sites, mountains, islands, ...). Writes them to a
// JSON file; touches nothing else. scripts/propose-new-landmarks.mjs then
// has Qwen write each one up from its Wikipedia article.
//
//   node scripts/fetch-wikidata-landmarks.mjs scripts/data/wikidata-candidates.json
import fs from "node:fs";

const OUT = process.argv[2];
if (!OUT) {
  console.error("Usage: node scripts/fetch-wikidata-landmarks.mjs <candidates.json>");
  process.exit(1);
}

const UA = "SmartTourismApp/1.0 (student project; https://github.com/RanaaAlanezi)";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Wikidata classes worth visiting, each with the app category it most likely
// belongs to (Qwen confirms or corrects the category from the article).
const KINDS = {
  Q570116: "tourist attraction",
  Q839954: "archaeological site",
  Q33506: "museum",
  Q57821: "fortification",
  Q23413: "castle",
  Q16560: "palace",
  Q8502: "mountain",
  Q22698: "park",
  Q40080: "beach",
  Q23442: "island",
  Q187971: "wadi",
  Q37654: "marketplace",
  Q12518: "tower",
  Q23397: "lake",
  Q35509: "cave",
  Q43742: "oasis",
  Q32815: "mosque",
  Q1081138: "historic site",
  Q358: "heritage site",
  Q4989906: "monument",
  Q9259: "World Heritage Site",
  Q3918: "university", // dropped below; listed so the reason is visible
};
const SKIP = new Set(["Q3918"]);
// "Region of Saudi Arabia" — the 13 first-level administrative regions.
const REGION_CLASS = "Q74063";

async function sparql(query) {
  const url = "https://query.wikidata.org/sparql?format=json&query=" + encodeURIComponent(query);
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      const res = await fetch(url, { headers: { "User-Agent": UA, Accept: "application/sparql-results+json" } });
      if (res.ok) return (await res.json()).results.bindings;
      // 429/502: the public endpoint is busy — wait and try again.
    } catch {
      // Connection reset — try again.
    }
    await sleep(5000 * (attempt + 1));
  }
  throw new Error("Wikidata query kept failing");
}

const id = (uri) => uri.replace("http://www.wikidata.org/entity/", "");

async function main() {
  const byItem = new Map();
  for (const [kind, label] of Object.entries(KINDS)) {
    if (SKIP.has(kind)) continue;
    const rows = await sparql(`
      SELECT ?item ?arTitle ?enTitle ?coord ?region ?regionLabel ?admin ?adminLabel ?image WHERE {
        ?item wdt:P31/wdt:P279* wd:${kind}; wdt:P17 wd:Q851; wdt:P625 ?coord.
        ?ar schema:about ?item; schema:isPartOf <https://ar.wikipedia.org/>; schema:name ?arTitle.
        OPTIONAL { ?en schema:about ?item; schema:isPartOf <https://en.wikipedia.org/>; schema:name ?enTitle. }
        OPTIONAL { ?item wdt:P131* ?region. ?region wdt:P31 wd:${REGION_CLASS}. }
        OPTIONAL { ?item wdt:P131 ?admin. }
        OPTIONAL { ?item wdt:P18 ?image. }
        SERVICE wikibase:label { bd:serviceParam wikibase:language "ar,en". }
      }`);
    let added = 0;
    for (const row of rows) {
      const key = id(row.item.value);
      const [lon, lat] = row.coord.value.replace(/^Point\(|\)$/g, "").split(" ").map(Number);
      const existing = byItem.get(key);
      if (existing) {
        if (!existing.kinds.includes(label)) existing.kinds.push(label);
        continue;
      }
      byItem.set(key, {
        wikidata: key,
        arTitle: row.arTitle.value,
        enTitle: row.enTitle?.value || null,
        latitude: lat,
        longitude: lon,
        region: row.regionLabel?.value || null,
        admin: row.adminLabel?.value || null,
        hasImage: Boolean(row.image),
        kinds: [label],
      });
      added++;
    }
    console.log(`${label.padEnd(20)} ${String(rows.length).padStart(5)} rows, ${added} new`);
    await sleep(1500);
  }

  const candidates = [...byItem.values()];
  fs.writeFileSync(OUT, JSON.stringify(candidates, null, 2) + "\n");
  console.log(`\n${candidates.length} candidates (${candidates.filter((c) => c.region).length} with a region) -> ${OUT}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
