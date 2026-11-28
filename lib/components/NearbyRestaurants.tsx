"use client";

import { useEffect, useState } from "react";
import { ExternalLink, Star, UtensilsCrossed } from "lucide-react";
import { useLang } from "@/lib/i18n";
import type { Restaurant } from "@/app/api/restaurants/route";

// Restaurants and cafés around a landmark (see /api/restaurants). Shows
// nothing at all when there's no Google key configured, the lookup fails,
// or nothing is nearby — it's a bonus on the page, not a promise.
export function NearbyRestaurants({ latitude, longitude, className = "", style }: { latitude: number | null; longitude: number | null; className?: string; style?: React.CSSProperties }) {
  const { lang, t } = useLang();
  const [restaurants, setRestaurants] = useState<Restaurant[] | null>(null);

  useEffect(() => {
    if (latitude == null || longitude == null) return;
    let cancelled = false;
    fetch(`/api/restaurants?lat=${latitude.toFixed(4)}&lon=${longitude.toFixed(4)}&lang=${lang}`)
      .then((res) => (res.ok ? res.json() : { restaurants: [] }))
      .then((data) => !cancelled && setRestaurants(data.restaurants ?? []))
      .catch(() => !cancelled && setRestaurants([]));
    return () => {
      cancelled = true;
    };
  }, [latitude, longitude, lang]);

  if (!restaurants?.length) return null;

  const distance = (m: number) => (m < 1000 ? t(`${m} م`, `${m} m`) : t(`${(m / 1000).toFixed(1)} كم`, `${(m / 1000).toFixed(1)} km`));

  return (
    <section className={className} style={style}>
      <h2 className="flex items-center gap-2 text-lg font-extrabold">
        <UtensilsCrossed size={18} color="var(--brand-gold)" />
        {t("مطاعم ومقاهي قريبة", "Restaurants & cafés nearby")}
      </h2>
      <p className="mb-4 mt-1 text-sm" style={{ color: "var(--text-muted)" }}>
        {t("الأعلى تقييمًا حول المعلم · من خرائط Google", "Top rated around the landmark · from Google Maps")}
      </p>
      <div className="grid gap-3 sm:grid-cols-2">
        {restaurants.map((r) => (
          <a
            key={`${r.name}-${r.distanceM}`}
            href={r.mapsUrl ?? undefined}
            target="_blank"
            rel="noopener noreferrer"
            className="group flex items-start gap-3 rounded-2xl border p-3 transition hover:-translate-y-0.5"
            style={{ borderColor: "var(--brand-line)", background: "var(--surface)" }}
          >
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-xl" style={{ background: "var(--surface-2)" }}>
              {r.kind && /مقه|قهوة|cafe|coffee/i.test(r.kind) ? "☕" : "🍽️"}
            </span>
            <span className="min-w-0 flex-1">
              <span className="flex items-center gap-1.5">
                <span className="truncate font-bold">{r.name}</span>
                <ExternalLink size={12} className="shrink-0 opacity-0 transition group-hover:opacity-60" />
              </span>
              <span className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs" style={{ color: "var(--text-muted)" }}>
                {r.rating != null && (
                  <span className="flex items-center gap-0.5 font-bold" style={{ color: "var(--brand-gold-light)" }}>
                    <Star size={12} fill="currentColor" />
                    {r.rating.toFixed(1)}
                    {r.ratings != null && <span className="font-normal" style={{ color: "var(--text-muted)" }}>({r.ratings})</span>}
                  </span>
                )}
                {r.price != null && <span>{"﷼".repeat(r.price)}</span>}
                {r.kind && <span>{r.kind}</span>}
                {r.distanceM != null && <span>{distance(r.distanceM)}</span>}
                {r.openNow != null && (
                  <span className="font-semibold" style={{ color: r.openNow ? "var(--brand-green)" : "#B4532A" }}>
                    {r.openNow ? t("مفتوح الآن", "Open now") : t("مغلق الآن", "Closed now")}
                  </span>
                )}
              </span>
            </span>
          </a>
        ))}
      </div>
    </section>
  );
}
