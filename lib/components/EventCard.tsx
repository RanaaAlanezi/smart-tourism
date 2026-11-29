"use client";

import Link from "next/link";
import { CalendarDays, ExternalLink, MapPin } from "lucide-react";
import { TourismEvent } from "@/lib/types";
import { formatEventDates, isHappeningNow } from "@/lib/events";
import { useLang } from "@/lib/i18n";

// One event as a photo card: the picture with its start date and an "on
// now" badge over it, then the title, a line of description, where and when,
// and a link to its own page.
export function EventCard({ event, landmarkName }: { event: TourismEvent; landmarkName?: string }) {
  const { lang, t } = useLang();
  const now = isHappeningNow(event);
  const start = new Date(`${event.startDate}T12:00:00`);
  const month = start.toLocaleDateString(lang === "en" ? "en-GB" : "ar-SA-u-ca-gregory", { month: "short" });

  return (
    <article
      className="group flex h-full flex-col overflow-hidden rounded-3xl border transition duration-300 hover:-translate-y-1.5 hover:shadow-[0_24px_48px_-24px_rgba(27,38,33,0.45)]"
      style={{ borderColor: now ? "var(--brand-gold)" : "var(--brand-line)", background: "var(--surface)", boxShadow: "var(--shadow-card)" }}
    >
      <div
        className="relative h-44 overflow-hidden"
        style={event.image ? undefined : { background: "linear-gradient(150deg, #0B5D48, #073A2D)" }}
      >
        {event.image ? (
          // A plain img: events can point at any host, which next/image
          // would have to be configured for one by one.
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={event.image}
            alt={event.title}
            loading="lazy"
            className="h-full w-full object-cover transition duration-700 ease-out group-hover:scale-110"
          />
        ) : (
          <CalendarDays size={48} className="absolute inset-0 m-auto opacity-30" color="#E4C892" />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-black/55 via-transparent to-black/10" />

        <div className="absolute start-3 top-3 flex h-14 w-12 flex-col items-center justify-center rounded-xl bg-white/95 shadow-md backdrop-blur">
          <span className="text-lg font-black leading-none" style={{ color: "var(--brand-green)" }}>{start.getDate()}</span>
          <span className="mt-0.5 text-[0.62rem] font-bold" style={{ color: "var(--brand-gold-light)" }}>{month}</span>
        </div>
        {now && (
          <span
            className="absolute end-3 top-3 flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[0.68rem] font-bold shadow-md"
            style={{ background: "var(--brand-gold)", color: "var(--brand-green-dark)" }}
          >
            <span className="h-1.5 w-1.5 animate-pulse rounded-full" style={{ background: "var(--brand-green-dark)" }} />
            {t("قائمة الآن", "On now")}
          </span>
        )}
        {event.image && event.imageCredit && (
          <span className="absolute bottom-2 end-3 text-[0.6rem] text-white/75">{t(`الصورة: ${event.imageCredit}`, `Photo: ${event.imageCredit}`)}</span>
        )}
      </div>

      <div className="flex flex-1 flex-col p-4">
        <h3 className="font-extrabold leading-snug">{event.title}</h3>
        {event.description && (
          <p className="mt-1.5 line-clamp-2 text-sm leading-6" style={{ color: "var(--text-muted)" }}>{event.description}</p>
        )}
        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-semibold" style={{ color: "var(--text-muted)" }}>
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
        </div>
        {event.url && (
          <a
            href={event.url}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-auto inline-flex w-fit items-center gap-1.5 pt-4 text-sm font-bold"
            style={{ color: "var(--brand-green)" }}
          >
            {t("التفاصيل والتذاكر", "Details & tickets")}
            <ExternalLink size={13} />
          </a>
        )}
      </div>
    </article>
  );
}
