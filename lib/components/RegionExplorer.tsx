"use client";

import { useMemo } from "react";
import Image from "next/image";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { Landmark } from "@/lib/types";
import { arabicRegion } from "@/lib/landmark-i18n";
import { useLang } from "@/lib/i18n";

// The Kingdom's regions as photo cards — each one's best-known photographed
// landmark, how many landmarks it has, and a link to them in Explore.
// Regions with more landmarks come first.
export function RegionExplorer({ landmarks }: { landmarks: Landmark[] }) {
  const { t } = useLang();

  const regions = useMemo(() => {
    const groups = Map.groupBy(landmarks, (l) => l.region);
    return [...groups.entries()]
      .map(([region, items]) => {
        // A featured landmark's photo where there is one, else any photo.
        const cover = items.find((l) => l.featured && l.image) ?? items.find((l) => l.image);
        return { region, count: items.length, cover, cities: new Set(items.map((l) => l.city)).size };
      })
      .filter((r) => r.cover)
      .sort((a, b) => b.count - a.count);
  }, [landmarks]);

  if (!regions.length) {
    return (
      <div className="flex gap-4 overflow-hidden">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="h-72 w-64 shrink-0 animate-pulse rounded-3xl" style={{ background: "var(--surface-2)" }} />
        ))}
      </div>
    );
  }

  return (
    <div className="-mx-6 flex snap-x snap-mandatory gap-4 overflow-x-auto px-6 pb-4 md:-mx-10 md:px-10 [scrollbar-width:thin]">
      {regions.map(({ region, count, cover, cities }, index) => (
        <Link
          key={region}
          // Explore filters by the Arabic region name, whatever the language.
          href={`/explore?region=${encodeURIComponent(arabicRegion(region))}`}
          className="group relative h-72 w-64 shrink-0 snap-start overflow-hidden rounded-3xl"
          style={{ boxShadow: "var(--shadow-card)" }}
        >
          <Image
            src={cover!.image!}
            alt={region}
            fill
            sizes="256px"
            priority={index < 2}
            className="object-cover transition duration-700 ease-out group-hover:scale-110"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/20 to-transparent" />
          <div className="absolute inset-x-0 bottom-0 p-5 text-white">
            <p className="text-xs font-bold" style={{ color: "var(--gold-on-dark)" }}>
              {t(`${count} معلم · ${cities} مدينة`, `${count} landmarks · ${cities} cities`)}
            </p>
            <h3 className="mt-1 text-xl font-black leading-snug">{region}</h3>
            <span className="mt-3 inline-flex items-center gap-1.5 text-sm font-bold text-white/85 transition group-hover:gap-2.5">
              {t("استكشف المنطقة", "Explore the region")}
              <ArrowLeft size={14} />
            </span>
          </div>
        </Link>
      ))}
    </div>
  );
}
