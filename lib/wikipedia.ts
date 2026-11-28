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

// The Wikipedia article about a landmark, matched by its exact English or
// Arabic name and accepted only if the article's coordinates (when it has
// any) are near the landmark's. Its text is cut to maxChars.
export async function landmarkArticle(landmark: Located, maxChars: number): Promise<WebSource | null> {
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
      prop: "extracts|coordinates",
      explaintext: "1",
    });
    if (!page?.extract) continue;
    const coord = page.coordinates?.[0];
    if (here && coord && km(here, coord) > MAX_KM) continue;
    return { title: page.title, url: articleUrl(wiki, page.title), text: clean(page.extract, maxChars) };
  }
  return null;
}

// The opening paragraphs of the articles a Wikipedia search finds, for
// questions that aren't about one of the platform's landmarks.
export async function searchArticles(searchQuery: string, lang: Lang, maxChars: number, limit = 2): Promise<WebSource[]> {
  const wiki: Wiki = lang === "en" ? "en" : "ar";
  const pages = await query(wiki, {
    generator: "search",
    gsrsearch: searchQuery,
    gsrlimit: String(limit),
    prop: "extracts",
    exintro: "1",
    explaintext: "1",
  });
  return pages
    .sort((a, b) => (a.index ?? 0) - (b.index ?? 0))
    .filter((p) => p.extract && p.extract.length > 80)
    .map((p) => ({ title: p.title, url: articleUrl(wiki, p.title), text: clean(p.extract!, maxChars) }));
}
