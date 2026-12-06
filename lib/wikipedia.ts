import { Lang } from "@/lib/types";

// The assistant's web source: Arabic and English Wikipedia, through their
// public API (no key). The model never browses — this code fetches the
// text, and the model answers from it (retrieval-augmented generation).

export interface WebSource {
  title: string;
  url: string;
  text: string;
}

// Wikimedia's API policy asks for an identifying User-Agent.
const UA = "SmartTourismApp/1.0 (student project; https://github.com/RanaaAlanezi)";
// An article whose coordinates are farther than this from the landmark is
// about something else with the same name ("Kingdom Tower" is Jeddah's, not
// Riyadh's). Generous because mountain ranges and seas have one coordinate
// for a very large area.
const MAX_KM = 80;

type Wiki = "ar" | "en";

interface Located {
  name: string;
  nameEn?: string;
  city?: string;
  latitude?: number | null;
  longitude?: number | null;
  // The article the record was written from, when there is one.
  source?: { wikipedia?: string };
}

function km(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const h =
    Math.sin(toRad(b.lat - a.lat) / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(toRad(b.lon - a.lon) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

interface ApiPage {
  title: string;
  missing?: boolean;
  index?: number;
  extract?: string;
  coordinates?: { lat: number; lon: number }[];
  pageprops?: { disambiguation?: string; wikibase_item?: string };
}

// A disambiguation page lists several places of the same name ("برج
// المملكة" is both Riyadh's Kingdom Centre and Jeddah Tower) and says
// nothing about any of them.
const isDisambiguation = (page: ApiPage) =>
  page.pageprops?.disambiguation !== undefined || /\((توضيح|disambiguation)\)$/.test(page.title);

// Where each Wikidata item is (its P625 coordinate location). Arabic
// Wikipedia articles mostly keep their coordinates there rather than on the
// page, so this is what tells a same-named place elsewhere apart.
async function wikidataCoordinates(ids: string[]): Promise<Map<string, { lat: number; lon: number }>> {
  const found = new Map<string, { lat: number; lon: number }>();
  if (!ids.length) return found;
  const url = new URL("https://www.wikidata.org/w/api.php");
  for (const [k, v] of Object.entries({ action: "wbgetentities", format: "json", ids: ids.join("|"), props: "claims" })) {
    url.searchParams.set(k, v);
  }
  try {
    const res = await fetch(url, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(5000), next: { revalidate: 86400 } });
    if (!res.ok) return found;
    const data = await res.json();
    for (const [id, entity] of Object.entries(data?.entities ?? {})) {
      const value = (entity as { claims?: { P625?: { mainsnak?: { datavalue?: { value?: { latitude: number; longitude: number } } } }[] } })
        .claims?.P625?.[0]?.mainsnak?.datavalue?.value;
      if (value) found.set(id, { lat: value.latitude, lon: value.longitude });
    }
  } catch {
    // Without Wikidata the page's own coordinates (if any) still apply.
  }
  return found;
}

// Each page's coordinates: its own, or else its Wikidata item's.
async function locate(pages: ApiPage[]): Promise<Map<string, { lat: number; lon: number } | null>> {
  const fromWikidata = await wikidataCoordinates(
    pages.filter((p) => !p.coordinates?.[0] && p.pageprops?.wikibase_item).map((p) => p.pageprops!.wikibase_item!)
  );
  return new Map(
    pages.map((p) => [p.title, p.coordinates?.[0] ?? (p.pageprops?.wikibase_item ? fromWikidata.get(p.pageprops.wikibase_item) ?? null : null)])
  );
}

// Wikipedia answers in a few hundred milliseconds; the timeout keeps a slow
// moment there from holding up the answer, which then goes ahead without it.
async function query(wiki: Wiki, params: Record<string, string>): Promise<ApiPage[]> {
  const url = new URL(`https://${wiki}.wikipedia.org/w/api.php`);
  for (const [k, v] of Object.entries({ action: "query", format: "json", formatversion: "2", ...params })) {
    url.searchParams.set(k, v);
  }
  try {
    const res = await fetch(url, {
      headers: { "User-Agent": UA },
      signal: AbortSignal.timeout(5000),
      next: { revalidate: 86400 },
    });
    if (!res.ok) return [];
    const data = await res.json();
    return ((data?.query?.pages || []) as ApiPage[]).filter((p) => !p.missing);
  } catch {
    return [];
  }
}

const articleUrl = (wiki: Wiki, title: string) =>
  `https://${wiki}.wikipedia.org/wiki/${encodeURIComponent(title.replaceAll(" ", "_"))}`;

// Sections after these are lists of links and references, not prose.
const TRAILING_SECTIONS = /\n==\s*(انظر أيضًا|انظر أيضا|المراجع|مراجع|وصلات خارجية|See also|References|External links|Notes|Further reading)\s*==[\s\S]*$/;

function clean(extract: string, maxChars: number): string {
  return extract
    .replace(TRAILING_SECTIONS, "")
    .replace(/\n={2,}\s*([^=\n]+?)\s*={2,}/g, "\n$1:")
    .replace(/\n{2,}/g, "\n")
    .trim()
    .slice(0, maxChars);
}

// How close a search result must be to count as the landmark itself: a
// search, unlike an exact title, often finds things merely nearby.
const SEARCH_MAX_KM = 25;

// The Wikipedia article about a landmark: the article it was written from,
// or the one titled exactly with its Arabic or English name, or else the
// top search result for its name and city. Disambiguation pages never
// count, and an article is accepted only if it's where the landmark is
// (by its own or its Wikidata coordinates). Its text is cut to maxChars.
export async function landmarkArticle(landmark: Located, maxChars: number): Promise<WebSource | null> {
  const exact = await exactArticle(landmark, maxChars);
  if (exact) return exact;
  if (landmark.latitude == null || landmark.longitude == null) return null;
  const here = { lat: landmark.latitude, lon: landmark.longitude };
  const arabic = landmark.name.replace(/\s*\([^)]*\)/g, "").trim() || landmark.name;
  const found = await query("ar", {
    generator: "search",
    gsrsearch: `${arabic} ${landmark.city ?? ""}`.trim(),
    gsrlimit: "5",
    prop: "coordinates|pageprops",
    colimit: "max",
  });
  const candidates = found.sort((a, b) => (a.index ?? 0) - (b.index ?? 0)).filter((p) => !isDisambiguation(p));
  const where = await locate(candidates);
  const match = candidates.find((p) => {
    const at = where.get(p.title);
    return at && km(here, at) <= SEARCH_MAX_KM;
  });
  if (!match) return null;
  const [page] = await query("ar", { titles: match.title, prop: "extracts", explaintext: "1" });
  return page?.extract ? { title: page.title, url: articleUrl("ar", page.title), text: clean(page.extract, maxChars) } : null;
}

async function exactArticle(landmark: Located, maxChars: number): Promise<WebSource | null> {
  const here =
    landmark.latitude != null && landmark.longitude != null ? { lat: landmark.latitude, lon: landmark.longitude } : null;
  const arabic = landmark.name.replace(/\s*\([^)]*\)/g, "").trim() || landmark.name;
  // A record written from a Wikipedia article names it; that article first.
  const sourced = landmark.source?.wikipedia?.match(/^https:\/\/(ar|en)\.wikipedia\.org\/wiki\/(.+)$/);
  const attempts: [Wiki, string][] = [
    ...(sourced ? [[sourced[1] as Wiki, decodeURIComponent(sourced[2]).replaceAll("_", " ")] as [Wiki, string]] : []),
    ["ar", arabic],
    ...(landmark.nameEn ? [["en", landmark.nameEn] as [Wiki, string]] : []),
  ];
  for (const [wiki, title] of attempts) {
    const [page] = await query(wiki, {
      titles: title,
      redirects: "1",
      prop: "extracts|coordinates|pageprops",
      explaintext: "1",
    });
    if (!page?.extract || isDisambiguation(page)) continue;
    const coord = (await locate([page])).get(page.title);
    if (here && coord && km(here, coord) > MAX_KM) continue;
    return { title: page.title, url: articleUrl(wiki, page.title), text: clean(page.extract, maxChars) };
  }
  return null;
}

// The titles a Wikipedia search finds, best match first.
export async function searchTitles(searchQuery: string, lang: Lang, limit = 4): Promise<string[]> {
  const wiki: Wiki = lang === "en" ? "en" : "ar";
  const pages = await query(wiki, { generator: "search", gsrsearch: searchQuery, gsrlimit: String(limit), prop: "pageprops" });
  return pages
    .sort((a, b) => (a.index ?? 0) - (b.index ?? 0))
    .filter((p) => !isDisambiguation(p))
    .map((p) => p.title);
}

// One article by its exact title, cut to maxChars.
export async function articleByTitle(title: string, lang: Lang, maxChars: number): Promise<WebSource | null> {
  const wiki: Wiki = lang === "en" ? "en" : "ar";
  const [page] = await query(wiki, { titles: title, redirects: "1", prop: "extracts|pageprops", explaintext: "1" });
  if (!page?.extract || isDisambiguation(page)) return null;
  return { title: page.title, url: articleUrl(wiki, page.title), text: clean(page.extract, maxChars) };
}
