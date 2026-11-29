"use client";

import Link from "next/link";
import { CATEGORY_ICON, FILTER_LABELS, FilterCategory, filterLabel } from "@/lib/categories";
import { Globe } from "lucide-react";
import { setLang, useLang } from "@/lib/i18n";
import { Logo } from "./Logo";

// Labels as [Arabic, English].
const SITE_LINKS: { href: string; label: [string, string] }[] = [
  { href: "/", label: ["الرئيسية", "Home"] },
  { href: "/explore", label: ["استكشف", "Explore"] },
  { href: "/map", label: ["الخريطة", "Map"] },
  { href: "/assistant", label: ["المساعد الذكي", "AI Assistant"] },
  { href: "/games", label: ["الألعاب", "Games"] },
  { href: "/passport", label: ["جوازي", "Passport"] },
  { href: "/saved", label: ["المحفوظات", "Saved"] },
];

export function Footer() {
  const { lang, t } = useLang();
  const linkClass = "text-sm transition hover:text-[var(--gold-on-dark)]";
  // The footer is the one deep-green band on the bright site, so its text
  // uses the light-on-dark shades rather than the page's.
  const softText = "rgba(241,237,225,0.72)";
  const divider = "rgba(241,237,225,0.12)";

  return (
    <footer className="border-t" style={{ borderColor: divider, background: "linear-gradient(160deg, #0B4A3A 0%, #072B22 100%)" }}>
      <div className="mx-auto grid max-w-7xl gap-10 px-6 py-12 md:grid-cols-[1.4fr_1fr_1fr] md:px-10">
        <div>
          <Logo />
          <p className="mt-4 max-w-xs text-sm leading-7" style={{ color: softText }}>
            {t(
              "دليلك الذكي لاكتشاف معالم المملكة العربية السعودية: استكشف، اسأل، والعب.",
              "Your smart guide to the landmarks of Saudi Arabia: explore, ask and play."
            )}
          </p>
        </div>

        <nav aria-label={t("روابط الموقع", "Site links")}>
          <h2 className="mb-4 text-sm font-extrabold" style={{ color: "var(--gold-on-dark)" }}>
            {t("الموقع", "Site")}
          </h2>
          <ul className="grid grid-cols-2 gap-x-4 gap-y-2.5" style={{ color: softText }}>
            {SITE_LINKS.map((link) => (
              <li key={link.href}>
                <Link href={link.href} className={linkClass}>
                  {t(...link.label)}
                </Link>
              </li>
            ))}
          </ul>
        </nav>

        <nav aria-label={t("استكشف حسب النوع", "Explore by type")}>
          <h2 className="mb-4 text-sm font-extrabold" style={{ color: "var(--gold-on-dark)" }}>
            {t("استكشف حسب النوع", "Explore by type")}
          </h2>
          <ul className="grid grid-cols-2 gap-x-4 gap-y-2.5" style={{ color: softText }}>
            {(Object.keys(FILTER_LABELS) as FilterCategory[]).map((category) => {
              const Icon = CATEGORY_ICON[category];
              return (
                <li key={category}>
                  <Link href={`/explore?category=${category}`} className={`flex items-center gap-2 ${linkClass}`}>
                    <Icon size={14} />
                    {filterLabel(category, lang)}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
      </div>

      <div className="flex flex-wrap items-center justify-center gap-4 border-t px-6 py-5 text-xs" style={{ borderColor: divider, color: softText }}>
        <span>© 2026 Smart Tourism</span>
        {/* Switches the whole site to the other language, labelled with the
            language it switches to. */}
        <button
          onClick={() => setLang(lang === "ar" ? "en" : "ar")}
          className="group flex items-center gap-1.5 rounded-full px-3 py-1.5 font-bold transition hover:scale-105"
          style={{ background: "var(--brand-gold)", color: "var(--brand-green-dark)" }}
        >
          <Globe size={13} className="transition duration-500 group-hover:rotate-180" />
          {t("English", "العربية")}
        </button>
      </div>
    </footer>
  );
}
