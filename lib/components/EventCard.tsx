"use client";

import Link from "next/link";
import { CalendarDays, ExternalLink, MapPin } from "lucide-react";
import { TourismEvent } from "@/lib/types";
import { formatEventDates, isHappeningNow } from "@/lib/events";
import { useLang } from "@/lib/i18n";

// One event: its dates as a calendar tab, title, place, and a link out.
export function EventCard({ event, landmarkName }: { event: TourismEvent; landmarkName?: string }) {
  const { lang, t } = useLang();
  const now = isHappeningNow(event);
  const start = new Date(`${event.startDate}T12:00:00`);

  return (
    <div
      className="flex gap-4 rounded-2xl border p-4 transition hover:-translate-y-0.5"
      style={{ borderColor: now ? "var(--brand-gold)" : "var(--brand-line)", background: "var(--surface)", boxShadow: "var(--shadow-card)" }}
    >
      <div
        className="flex h-16 w-14 shrink-0 flex-col items-center justify-center rounded-xl text-white"
        style={{ background: "linear-gradient(160deg, #0B5D48, #073A2D)" }}
      >
        <span className="text-xl font-black leading-none">{start.getDate()}</span>
        <span className="mt-1 text-[0.65rem] font-bold" style={{ color: "var(--gold-on-dark)" }}>
          {start.toLocaleDateString(lang === "en" ? "en-GB" : "ar-SA-u-ca-gregory", { month: "short" })}
        </span>
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="font-extrabold leading-snug">{event.title}</h3>
          {now && (
            <span className="rounded-full px-2 py-0.5 text-[0.65rem] font-bold" style={{ background: "var(--brand-gold)", color: "var(--brand-green-dark)" }}>
              {t("قائمة الآن", "On now")}
            </span>
          )}
        </div>
        <p className="mt-1 line-clamp-2 text-sm" style={{ color: "var(--text-muted)" }}>{event.description}</p>
        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-semibold" style={{ color: "var(--text-muted)" }}>
          <span className="flex items-center gap-1">
            <CalendarDays size={12} />
            {formatEventDates(event, lang)}
          </span>
          <span className="flex items-center gap-1">
            <MapPin size={12} />
            {landmarkName && event.landmarkId ? (
              <Link href={`/landmarks/${event.landmarkId}`} className="hover:underline">{landmarkName}</Link>
            ) : (
              event.city
            )}
          </span>
          {event.url && (
            <a href={event.url} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1" style={{ color: "var(--brand-green)" }}>
              <ExternalLink size={12} />
              {t("التفاصيل والتذاكر", "Details & tickets")}
            </a>
          )}
        </div>
      </div>
    </div>
  );
}
