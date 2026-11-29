// The interface language.
export type Lang = "ar" | "en";

export type AgeGroup = "child" | "teen" | "adult";

// A single flat category scheme, shared by the data and every filter UI
// (Explore, homepage tiles, map sidebar) — no separate "coarser" grouping
// layer, since this set is already the right granularity for both.
export type LandmarkCategory = "historical" | "archaeological" | "natural" | "beaches" | "urban" | "cultural";

// Internal metadata tags — separate from `category` on purpose. A tag adds
// a matching signal (search, personalized recommendations, a small badge
// on the detail page) without introducing another main Explore filter.
// "religious" marks landmarks that are themselves places of worship or
// explicitly religious sites (e.g. a historic mosque) — it never replaces
// or overrides the landmark's main category.
export type LandmarkTag = "religious";

export interface Landmark {
  id: string;
  name: string;
  // English name, used for search only (e.g. seed-imported records) — the
  // UI always displays the Arabic `name`.
  nameEn?: string;
  category: LandmarkCategory;
  city: string;
  region: string;
  summary: string;
  facts: string;
  // Short "Label: value" lines (English labels, e.g. "Height: 302 meters")
  // used only as AI grounding context — not shown in the UI. The local
  // quantized Qwen model reliably garbles numbers/names pulled from a
  // flowing prose paragraph (e.g. reading "302 meters" as "302 months")
  // but handles them correctly when they're given as short labeled facts.
  keyFacts?: string;
  image: string | null;
  // Where `image` came from, for photos fetched from Wikimedia Commons by
  // scripts/propose-landmark-images.mjs — their licenses require the
  // author and license to be shown alongside the photo.
  imageCredit?: ImageCredit;
  latitude: number | null;
  longitude: number | null;
  // True once a human has checked the facts/coordinates/image below are
  // accurate — bulk-imported seed records start false. Landmarks with no
  // coordinates simply don't get a map marker (see SaudiMap), regardless
  // of this flag.
  verified?: boolean;
  // Curated flag for the homepage's "أشهر الوجهات" section — Explore
  // shows every landmark regardless of this flag.
  featured?: boolean;
  // Optional metadata tags (see LandmarkTag) — additive signals for
  // search/recommendations/detail-page badges, not a second category.
  tags?: LandmarkTag[];
  // English for records added from Wikipedia (scripts/propose-new-landmarks.mjs);
  // older records get theirs from lib/landmark-i18n.ts instead.
  cityEn?: string | null;
  summaryEn?: string | null;
  factsEn?: string | null;
  // Where a record's text was written from, shown on its page.
  source?: { wikipedia?: string; wikidata?: string };
}

export interface ImageCredit {
  source: string;
  author: string;
  license: string;
  licenseUrl: string | null;
  sourceUrl: string;
}

// What a landmark's own page hands the assistant about it. The English name
// and coordinates find and check its Wikipedia article.
export type LandmarkContext = Pick<Landmark, "name" | "facts" | "keyFacts"> &
  Partial<Pick<Landmark, "nameEn" | "summary" | "city" | "region" | "category" | "tags" | "latitude" | "longitude" | "source">>;

// A landmark the assistant's answer mentions — just enough to render a
// link card under the reply.
export type ChatSource = Pick<Landmark, "id" | "name" | "city" | "category" | "image">;

// A web page the assistant was given to answer from, linked under the reply.
export interface WebLink {
  title: string;
  url: string;
}

// One line of the /api/chat response, which streams as newline-delimited
// JSON: the reply's text in pieces, then the landmarks it mentioned and the
// web pages it drew on. A "reset" means the text sent so far was abandoned
// and the reply restarts.
export type ChatStreamEvent =
  | { type: "delta"; text: string }
  | { type: "reset" }
  // `general`: the answer is from the model's own knowledge, not from the
  // platform's records or the web sources.
  | { type: "done"; sources: ChatSource[]; web: WebLink[]; general?: boolean }
  | { type: "error"; message: string };

export interface Interaction {
  id?: string;
  landmarkId: string;
  landmarkName: string;
  ageGroup: AgeGroup;
  userId: string;
  createdAt: number;
}

// An event (festival, season, exhibition...) added from the admin page and
// shown near the landmarks it's at or close to.
export interface TourismEvent {
  id: string;
  title: string;
  description: string;
  // Inclusive dates, "YYYY-MM-DD".
  startDate: string;
  endDate: string;
  city: string;
  // The landmark it takes place at, if any — its page then lists it first.
  landmarkId?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  // Tickets or details elsewhere.
  url?: string | null;
  // A photo for the card (a path under /events/ or a full URL), and who
  // it's from.
  image?: string | null;
  imageCredit?: string | null;
  createdAt: number;
}
