import { collection, deleteDoc, doc, getDocs, setDoc } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { Landmark, TourismEvent } from "@/lib/types";

// Events within this distance of a landmark count as "near" it.
const NEAR_KM = 30;

export async function getEvents(): Promise<TourismEvent[]> {
  const snapshot = await getDocs(collection(db, "events"));
  return snapshot.docs
    .map((d) => ({ id: d.id, ...(d.data() as Omit<TourismEvent, "id">) }))
    .sort((a, b) => a.startDate.localeCompare(b.startDate));
}

export async function saveEvent(event: TourismEvent): Promise<void> {
  const { id, ...data } = event;
  await setDoc(doc(db, "events", id), data);
}

export async function deleteEvent(id: string): Promise<void> {
  await deleteDoc(doc(db, "events", id));
}

const today = () => new Date().toISOString().slice(0, 10);

export function isUpcoming(event: TourismEvent): boolean {
  return event.endDate >= today();
}

export function isHappeningNow(event: TourismEvent): boolean {
  const now = today();
  return event.startDate <= now && now <= event.endDate;
}

function km(a: { latitude: number; longitude: number }, b: { latitude: number; longitude: number }): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const h =
    Math.sin(toRad(b.latitude - a.latitude) / 2) ** 2 +
    Math.cos(toRad(a.latitude)) * Math.cos(toRad(b.latitude)) * Math.sin(toRad(b.longitude - a.longitude) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

// Upcoming events at or near a landmark: those held at it first, then the
// rest of its city or within NEAR_KM, soonest first.
export function eventsNear(events: TourismEvent[], landmark: Landmark): TourismEvent[] {
  const rank = (e: TourismEvent) => {
    if (e.landmarkId === landmark.id) return 0;
    if (e.city === landmark.city) return 1;
    if (e.latitude != null && e.longitude != null && landmark.latitude != null && landmark.longitude != null) {
      const at = { latitude: e.latitude, longitude: e.longitude };
      if (km(at, { latitude: landmark.latitude, longitude: landmark.longitude }) <= NEAR_KM) return 2;
    }
    return -1;
  };
  return events
    .filter(isUpcoming)
    .map((e) => ({ e, r: rank(e) }))
    .filter(({ r }) => r >= 0)
    .sort((a, b) => a.r - b.r || a.e.startDate.localeCompare(b.e.startDate))
    .map(({ e }) => e);
}

export function formatEventDates(event: TourismEvent, lang: string): string {
  const fmt = (d: string) =>
    new Date(`${d}T12:00:00`).toLocaleDateString(lang === "en" ? "en-GB" : "ar-SA-u-nu-latn-ca-gregory", { day: "numeric", month: "long" });
  return event.startDate === event.endDate ? fmt(event.startDate) : `${fmt(event.startDate)} – ${fmt(event.endDate)}`;
}
