import { NextRequest, NextResponse } from "next/server";

// Restaurants and cafés near a landmark, from Google Places (Nearby Search,
// the "New" Places API). The key stays on the server; the reply is cached
// by the CDN for a day per location, so each landmark costs one lookup a day
// however many visitors open it.

export interface Restaurant {
  name: string;
  kind: string | null;
  rating: number | null;
  ratings: number | null;
  // 1 (inexpensive) to 4 (very expensive), when Google knows it.
  price: number | null;
  openNow: boolean | null;
  address: string | null;
  mapsUrl: string | null;
  distanceM: number | null;
}

const RADIUS_M = 2000;
const MAX_RESULTS = 8;
const PRICE: Record<string, number> = {
  PRICE_LEVEL_INEXPENSIVE: 1,
  PRICE_LEVEL_MODERATE: 2,
  PRICE_LEVEL_EXPENSIVE: 3,
  PRICE_LEVEL_VERY_EXPENSIVE: 4,
};

function metres(a: { latitude: number; longitude: number }, b: { latitude: number; longitude: number }): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const h =
    Math.sin(toRad(b.latitude - a.latitude) / 2) ** 2 +
    Math.cos(toRad(a.latitude)) * Math.cos(toRad(b.latitude)) * Math.sin(toRad(b.longitude - a.longitude) / 2) ** 2;
  return Math.round(2 * 6371000 * Math.asin(Math.sqrt(h)));
}

interface PlacesResponse {
  places?: {
    displayName?: { text?: string };
    primaryTypeDisplayName?: { text?: string };
    rating?: number;
    userRatingCount?: number;
    priceLevel?: string;
    currentOpeningHours?: { openNow?: boolean };
    shortFormattedAddress?: string;
    googleMapsUri?: string;
    location?: { latitude: number; longitude: number };
  }[];
}

export async function GET(req: NextRequest) {
  const key = process.env.GOOGLE_PLACES_API_KEY;
  // Without a key the feature is simply off; the page hides the section.
  if (!key) return NextResponse.json({ error: "restaurants are not configured" }, { status: 503 });

  const params = req.nextUrl.searchParams;
  const latitude = Number(params.get("lat"));
  const longitude = Number(params.get("lon"));
  const lang = params.get("lang") === "en" ? "en" : "ar";
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
    return NextResponse.json({ error: "lat and lon are required" }, { status: 400 });
  }

  const res = await fetch("https://places.googleapis.com/v1/places:searchNearby", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Goog-Api-Key": key,
      "X-Goog-FieldMask":
        "places.displayName,places.primaryTypeDisplayName,places.rating,places.userRatingCount,places.priceLevel,places.currentOpeningHours.openNow,places.shortFormattedAddress,places.googleMapsUri,places.location",
    },
    body: JSON.stringify({
      includedTypes: ["restaurant", "cafe"],
      maxResultCount: MAX_RESULTS,
      rankPreference: "POPULARITY",
      languageCode: lang,
      regionCode: "SA",
      locationRestriction: { circle: { center: { latitude, longitude }, radius: RADIUS_M } },
    }),
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) {
    console.error("restaurants: places request failed", res.status, await res.text());
    return NextResponse.json({ error: "places lookup failed" }, { status: 502 });
  }

  const data = (await res.json()) as PlacesResponse;
  const here = { latitude, longitude };
  const restaurants: Restaurant[] = (data.places || [])
    .filter((p) => p.displayName?.text)
    .map((p) => ({
      name: p.displayName!.text!,
      kind: p.primaryTypeDisplayName?.text ?? null,
      rating: p.rating ?? null,
      ratings: p.userRatingCount ?? null,
      price: p.priceLevel ? PRICE[p.priceLevel] ?? null : null,
      openNow: p.currentOpeningHours?.openNow ?? null,
      address: p.shortFormattedAddress ?? null,
      mapsUrl: p.googleMapsUri ?? null,
      distanceM: p.location ? metres(here, p.location) : null,
    }))
    // Best rated first, with places rated by only a handful pushed down.
    .sort((a, b) => (b.rating ?? 0) * Math.min(1, (b.ratings ?? 0) / 50) - (a.rating ?? 0) * Math.min(1, (a.ratings ?? 0) / 50));

  return NextResponse.json(
    { restaurants },
    // "Open now" goes stale, but within a day the list itself barely changes.
    { headers: { "Cache-Control": "public, s-maxage=86400, stale-while-revalidate=43200" } }
  );
}
