"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { BookMarked, Compass, Gamepad2, Globe, Heart, Home, Map as MapIcon, Menu, Search, Sparkles, Trophy, X } from "lucide-react";
import { levelFor, useGamePoints } from "@/lib/games";
import { setLang, useLang } from "@/lib/i18n";
import { useFavorites } from "@/lib/favorites";
import { Logo } from "./Logo";
import { CommandPalette } from "./CommandPalette";

// Labels as [Arabic, English].
const LINKS: { href: string; label: [string, string]; icon: typeof Home }[] = [
  { href: "/", label: ["الرئيسية", "Home"], icon: Home },
  { href: "/explore", label: ["استكشف", "Explore"], icon: Compass },
  { href: "/map", label: ["الخريطة", "Map"], icon: MapIcon },
  { href: "/assistant", label: ["المساعد الذكي", "AI Assistant"], icon: Sparkles },
  { href: "/games", label: ["الألعاب", "Games"], icon: Gamepad2 },
  { href: "/passport", label: ["جوازي", "Passport"], icon: BookMarked },
];

// Where the sliding highlight sits inside the link bar.
interface Slot {
  left: number;
  width: number;
}

const slotOf = (element: HTMLElement): Slot => ({ left: element.offsetLeft, width: element.offsetWidth });

// A landmark's page belongs to "explore" as far as the bar is concerned.
function isActive(pathname: string, href: string) {
  if (href === "/explore") return pathname === href || pathname.startsWith("/landmarks");
  return pathname === href;
}

export function Navbar({ transparent = false }: { transparent?: boolean }) {
  const pathname = usePathname();
  const { lang, t } = useLang();
  const points = useGamePoints();
  const [open, setOpen] = useState(false);
  const [searching, setSearching] = useState(false);
  const { favoriteIds } = useFavorites();
  const [scrolled, setScrolled] = useState(false);
  // The highlight follows the pointer (`hovered`) and rests on the current
  // page's link (`current`) when nothing is hovered.
  const [hovered, setHovered] = useState<Slot | null>(null);
  const [current, setCurrent] = useState<Slot | null>(null);
  const barRef = useRef<HTMLElement>(null);
  const progressRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onScroll = () => {
      setScrolled(window.scrollY > 24);
      // The reading-progress line is written straight to the element —
      // going through state would re-render the bar on every scroll frame.
      const scrollable = document.documentElement.scrollHeight - window.innerHeight;
      const progress = scrollable > 0 ? Math.min(window.scrollY / scrollable, 1) : 0;
      if (progressRef.current) progressRef.current.style.transform = `scaleX(${progress})`;
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  // Measures the current page's link. Re-measured whenever the bar changes
  // size (first paint, web font arriving, window resize), not just once.
  useEffect(() => {
    const bar = barRef.current;
    if (!bar) return;
    const measure = () => {
      const link = bar.querySelector<HTMLElement>('[aria-current="page"]');
      setCurrent(link ? slotOf(link) : null);
    };
    const observer = new ResizeObserver(measure);
    observer.observe(bar);
    return () => observer.disconnect();
  }, [pathname, lang]);

  // Ctrl/⌘+K opens the quick search from anywhere.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearching((v) => !v);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const highlight = hovered ?? current;
  const solid = scrolled || !transparent;
  // Over the homepage's hero photo the bar is dark glass with light text;
  // everywhere else (and once scrolled) it sits on the bright page.
  const onPhoto = !solid;

  return (
    <>
    <header
      className={`inset-x-0 top-0 z-40 px-4 transition-all duration-300 md:px-10 ${
        transparent ? "fixed" : "sticky"
      } ${scrolled ? "py-2" : "py-4"}`}
      style={
        solid
          ? {
              background: scrolled ? "rgba(247,243,234,0.86)" : "var(--background)",
              backdropFilter: scrolled ? "blur(14px) saturate(1.4)" : undefined,
              borderBottom: "1px solid var(--brand-line)",
              boxShadow: scrolled ? "0 10px 30px -20px rgba(27,38,33,0.35)" : undefined,
            }
          : { borderBottom: "1px solid transparent" }
      }
    >
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-4">
        {/* The logo and the links together on the reading side (the right, in
            Arabic), the tools on the other. */}
        <div className="flex min-w-0 items-center gap-6">
        <Link href="/" className="group flex shrink-0 items-center gap-2.5">
          <span className="transition duration-300 group-hover:-rotate-3 group-hover:scale-110">
            <Logo />
          </span>
          <span className="hidden leading-tight xl:block">
            <span className="block text-sm font-black" style={{ color: onPhoto ? "#FFFFFF" : "var(--brand-green)" }}>
              {t("السياحة الذكية", "Smart Tourism")}
            </span>
            <span className="block text-[0.65rem] font-semibold" style={{ color: onPhoto ? "var(--gold-on-dark)" : "var(--brand-gold-light)" }}>
              {t("اكتشف السعودية بذكاء", "Discover Saudi, smartly")}
            </span>
          </span>
        </Link>

        {/* link bar with a highlight that slides to the hovered link */}
        <nav
          ref={barRef}
          onMouseLeave={() => setHovered(null)}
          className="relative hidden items-center rounded-full border p-1 text-sm font-semibold lg:flex"
          style={{
            borderColor: onPhoto ? "rgba(241,237,225,0.16)" : "var(--brand-line)",
            background: onPhoto ? "rgba(5,16,12,0.45)" : "var(--surface)",
            backdropFilter: "blur(12px)",
            boxShadow: onPhoto ? undefined : "var(--shadow-card)",
            color: onPhoto ? "#F1EDE1" : "var(--foreground)",
          }}
        >
          {highlight && (
            <span
              aria-hidden
              className="pointer-events-none absolute inset-y-1 left-0 rounded-full transition-all duration-300 ease-out"
              style={{
                width: highlight.width,
                transform: `translateX(${highlight.left}px)`,
                background: onPhoto
                  ? "linear-gradient(135deg, rgba(199,154,69,0.32), rgba(199,154,69,0.12))"
                  : "linear-gradient(135deg, rgba(11,93,72,0.12), rgba(11,93,72,0.05))",
                boxShadow: onPhoto
                  ? "inset 0 0 0 1px rgba(228,200,146,0.55), 0 0 18px -4px rgba(199,154,69,0.6)"
                  : "inset 0 0 0 1px rgba(11,93,72,0.28)",
              }}
            />
          )}
          {LINKS.map((l) => {
            const active = isActive(pathname, l.href);
            return (
              <Link
                key={l.href}
                href={l.href}
                aria-current={active ? "page" : undefined}
                onMouseEnter={(e) => setHovered(slotOf(e.currentTarget))}
                onFocus={(e) => setHovered(slotOf(e.currentTarget))}
                onBlur={() => setHovered(null)}
                className="group relative flex items-center gap-1.5 whitespace-nowrap rounded-full px-3 py-2 transition-colors xl:px-4"
                style={{ color: active ? (onPhoto ? "var(--gold-on-dark)" : "var(--brand-green)") : undefined }}
              >
                <l.icon
                  size={15}
                  className="transition duration-300 group-hover:-translate-y-0.5 group-hover:scale-125"
                  style={{ color: "var(--brand-gold)" }}
                />
                {t(...l.label)}
              </Link>
            );
          })}
        </nav>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => setSearching(true)}
            aria-label={t("بحث سريع", "Quick search")}
            className="flex h-9 items-center gap-2 rounded-full border px-3 text-xs font-semibold transition hover:scale-105"
            style={
              onPhoto
                ? { borderColor: "rgba(241,237,225,0.2)", background: "rgba(5,16,12,0.45)", color: "#F1EDE1" }
                : { borderColor: "var(--brand-line)", background: "var(--surface)", color: "var(--text-muted)" }
            }
          >
            <Search size={15} />
            <kbd className="hidden rounded-md px-1.5 py-0.5 font-sans text-[0.65rem] xl:inline" style={{ background: onPhoto ? "rgba(255,255,255,0.12)" : "var(--surface-2)" }}>
              Ctrl K
            </kbd>
          </button>
          <Link
            href="/saved"
            aria-label={t(`المحفوظات (${favoriteIds.size})`, `Saved (${favoriteIds.size})`)}
            className="relative hidden h-9 w-9 items-center justify-center rounded-full border transition hover:scale-105 sm:flex"
            style={
              onPhoto
                ? { borderColor: "rgba(241,237,225,0.2)", background: "rgba(5,16,12,0.45)", color: "#F1EDE1" }
                : { borderColor: "var(--brand-line)", background: "var(--surface)", color: "var(--foreground)" }
            }
          >
            <Heart size={15} fill={pathname === "/saved" ? "currentColor" : "none"} />
            {favoriteIds.size > 0 && (
              <span
                className="absolute -end-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[0.6rem] font-bold"
                style={{ background: "#E07A5F", color: "white" }}
              >
                {favoriteIds.size}
              </span>
            )}
          </Link>
          {/* the player's game points — a live shortcut to the games */}
          <Link
            href="/games"
            title={t(`المستوى ${levelFor(points)}`, `Level ${levelFor(points)}`)}
            className="hidden items-center gap-1.5 rounded-full border px-3 py-2 text-xs font-bold transition hover:scale-105 hover:border-[var(--brand-gold)] sm:flex"
            style={
              onPhoto
                ? { borderColor: "rgba(241,237,225,0.2)", background: "rgba(5,16,12,0.45)", color: "var(--gold-on-dark)" }
                : { borderColor: "var(--brand-line)", background: "var(--surface)", color: "var(--brand-gold-light)" }
            }
          >
            <Trophy size={14} />
            {points}
          </Link>
          {/* Switches the whole site to the other language, and is labelled
              with the language it switches to. */}
          <button
            onClick={() => setLang(lang === "ar" ? "en" : "ar")}
            aria-label={t("Switch to English", "التبديل إلى العربية")}
            className="group hidden h-9 items-center gap-1.5 whitespace-nowrap rounded-full px-3 text-xs font-bold transition hover:scale-105 sm:flex"
            style={{ background: "var(--brand-gold)", color: "var(--brand-green-dark)" }}
          >
            <Globe size={14} className="transition duration-500 group-hover:rotate-180" />
            {t("EN", "ع")}
          </button>
          <button
            onClick={() => setOpen((v) => !v)}
            aria-label={open ? t("إغلاق القائمة", "Close menu") : t("فتح القائمة", "Open menu")}
            aria-expanded={open}
            className="flex h-10 w-10 items-center justify-center rounded-full transition active:scale-90 lg:hidden"
            style={{ background: "var(--surface-2)", color: "var(--foreground)" }}
          >
            {open ? <X size={18} /> : <Menu size={18} />}
          </button>
        </div>
      </div>

      {/* how far down the page the visitor has read */}
      <div
        ref={progressRef}
        aria-hidden
        className="absolute inset-x-0 bottom-0 h-0.5 ltr:origin-left rtl:origin-right"
        style={{ background: "linear-gradient(90deg, var(--brand-gold-light), var(--brand-gold))", transform: "scaleX(0)" }}
      />

      {open && (
        <div
          className="step-fade-in absolute inset-x-0 top-full z-30 mx-4 mt-2 rounded-2xl border p-3 shadow-xl lg:hidden"
          style={{ borderColor: "var(--brand-line)", background: "var(--surface)" }}
        >
          <nav className="flex flex-col gap-1 text-sm font-semibold">
            {LINKS.map((l, index) => {
              const active = isActive(pathname, l.href);
              return (
                <Link
                  key={l.href}
                  href={l.href}
                  onClick={() => setOpen(false)}
                  className="fade-up flex items-center gap-3 rounded-xl px-3 py-2.5"
                  style={{
                    animationDelay: `${index * 45}ms`,
                    color: active ? "var(--brand-green)" : "var(--foreground)",
                    background: active ? "var(--surface-2)" : "transparent",
                  }}
                >
                  <l.icon size={16} style={{ color: "var(--brand-gold)" }} />
                  {t(...l.label)}
                </Link>
              );
            })}
            <Link
              href="/saved"
              onClick={() => setOpen(false)}
              className="flex items-center gap-3 rounded-xl px-3 py-2.5"
              style={{ color: pathname === "/saved" ? "var(--brand-green)" : "var(--foreground)", background: pathname === "/saved" ? "var(--surface-2)" : "transparent" }}
            >
              <Heart size={16} style={{ color: "var(--brand-gold)" }} />
              {t("المحفوظات", "Saved")}
              {favoriteIds.size > 0 && <span className="text-xs" style={{ color: "var(--text-muted)" }}>({favoriteIds.size})</span>}
            </Link>
            <div className="mt-2 flex items-center gap-2 border-t pt-3" style={{ borderColor: "var(--brand-line)" }}>
              <Link
                href="/games"
                onClick={() => setOpen(false)}
                className="flex items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-sm font-bold"
                style={{ borderColor: "var(--brand-line)", color: "var(--brand-gold-light)" }}
              >
                <Trophy size={14} />
                {points}
              </Link>
              <button
                onClick={() => setLang(lang === "ar" ? "en" : "ar")}
                className="flex flex-1 items-center justify-center gap-1.5 rounded-lg py-2 text-sm font-bold"
                style={{ background: "var(--brand-gold)", color: "var(--brand-green-dark)" }}
              >
                <Globe size={15} />
                {t("English", "العربية")}
              </button>
            </div>
          </nav>
        </div>
      )}
    </header>
    {/* Outside the header: once scrolled, its backdrop blur would make it
        the frame a fixed overlay is positioned in. */}
    <CommandPalette open={searching} onClose={() => setSearching(false)} />
    </>
  );
}
