import { useSyncExternalStore } from "react";
import { addGamePoints } from "./games";

// The visitor's tourist passport: a stamp for every landmark they say
// they've visited (the "I visited" button on its page), kept in the browser
// between visits (like the game points). When the browser can tell the
// visitor is actually at the landmark, the stamp is marked as verified.

export const POINTS_PER_STAMP = 5;
export const POINTS_PER_VERIFIED_STAMP = 15;
// How close to a landmark's coordinates counts as being there. Generous,
// since a landmark's one coordinate can be a few hundred metres from its
// entrance, and big sites (AlUla, a mountain) spread over kilometres.
const VERIFIED_WITHIN_KM = 3;

const PASSPORT_KEY = "smart-tourism-passport";
const PASSPORT_EVENT = "smart-tourism-passport-change";

export interface Stamp {
  id: string;
  // When it was stamped (ms since epoch).
  at: number;
  // The browser placed the visitor at the landmark when they stamped it.
  verified?: boolean;
}

// Used when the browser refuses localStorage (e.g. private mode), so stamps
// still count for the current visit.
let fallback: Stamp[] = [];
// useSyncExternalStore needs the same array back until something changes.
let cachedRaw: string | null = null;
let cached: Stamp[] = [];
const EMPTY: Stamp[] = [];

function readStamps(): Stamp[] {
  try {
    const raw = localStorage.getItem(PASSPORT_KEY);
    if (raw !== cachedRaw) {
      cachedRaw = raw;
      cached = raw ? (JSON.parse(raw) as Stamp[]) : [];
    }
    return cached;
  } catch {
    return fallback;
  }
}

function subscribe(onChange: () => void) {
  window.addEventListener("storage", onChange);
  window.addEventListener(PASSPORT_EVENT, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(PASSPORT_EVENT, onChange);
  };
}

// Stamps a landmark; true only the first time (and then awards points).
export function stampLandmark(id: string, verified = false): boolean {
  const stamps = readStamps();
  if (stamps.some((s) => s.id === id)) return false;
  const next = [...stamps, { id, at: Date.now(), ...(verified ? { verified } : {}) }];
  fallback = next;
  try {
    localStorage.setItem(PASSPORT_KEY, JSON.stringify(next));
  } catch {
    // Kept in `fallback` for this visit.
  }
  addGamePoints(verified ? POINTS_PER_VERIFIED_STAMP : POINTS_PER_STAMP);
  window.dispatchEvent(new Event(PASSPORT_EVENT));
  return true;
}

export function usePassport(): Stamp[] {
  return useSyncExternalStore(subscribe, readStamps, () => EMPTY);
}

// Whether the visitor is at a landmark right now, by the browser's location.
// False whenever that can't be told (no permission, no fix in time, or a
// landmark without coordinates) — the stamp is still given, just not marked
// as verified.
export async function isAtLandmark(latitude: number | null, longitude: number | null): Promise<boolean> {
  if (latitude == null || longitude == null || !("geolocation" in navigator)) return false;
  const position = await new Promise<GeolocationPosition | null>((resolve) =>
    navigator.geolocation.getCurrentPosition(resolve, () => resolve(null), { timeout: 8000, maximumAge: 5 * 60 * 1000 })
  );
  if (!position) return false;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const { latitude: lat, longitude: lon } = position.coords;
  const h =
    Math.sin(toRad(latitude - lat) / 2) ** 2 +
    Math.cos(toRad(lat)) * Math.cos(toRad(latitude)) * Math.sin(toRad(longitude - lon) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h)) <= VERIFIED_WITHIN_KM;
}

// ---- The passport holder: a name and an avatar the visitor picks ----

export interface PassportProfile {
  name: string;
  // An emoji from AVATARS, shown as the passport photo.
  avatar: string;
  // "ST" and seven digits, made up once when the passport is issued.
  number: string;
  issuedAt: number;
}

export const AVATARS = ["🧕", "👳‍♂️", "🧔", "👩", "👨", "👧", "👦", "👵", "👴", "🧑‍🚀", "🐪", "🦅"];

const PROFILE_KEY = "smart-tourism-passport-profile";
let fallbackProfile: PassportProfile | null = null;
let cachedProfileRaw: string | null = null;
let cachedProfile: PassportProfile | null = null;

function readProfile(): PassportProfile | null {
  try {
    const raw = localStorage.getItem(PROFILE_KEY);
    if (raw !== cachedProfileRaw) {
      cachedProfileRaw = raw;
      cachedProfile = raw ? (JSON.parse(raw) as PassportProfile) : null;
    }
    return cachedProfile;
  } catch {
    return fallbackProfile;
  }
}

// Issues the passport (number and date) the first time, and saves edits.
export function savePassportProfile(changes: Partial<Pick<PassportProfile, "name" | "avatar">>) {
  const current = readProfile() ?? {
    name: "",
    avatar: AVATARS[0],
    number: `ST${String(Math.floor(Math.random() * 1e7)).padStart(7, "0")}`,
    issuedAt: Date.now(),
  };
  const next = { ...current, ...changes };
  fallbackProfile = next;
  try {
    localStorage.setItem(PROFILE_KEY, JSON.stringify(next));
  } catch {
    // Kept in `fallbackProfile` for this visit.
  }
  window.dispatchEvent(new Event(PASSPORT_EVENT));
}

export function usePassportProfile(): PassportProfile | null {
  return useSyncExternalStore(subscribe, readProfile, () => null);
}
