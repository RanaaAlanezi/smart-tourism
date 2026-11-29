"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { BookMarked, Compass, CornerDownLeft, Gamepad2, Heart, Map as MapIcon, MapPin, Search, Sparkles, X } from "lucide-react";
import { Landmark } from "@/lib/types";
import { getLandmarks } from "@/lib/landmarks";
import { localizeLandmarks } from "@/lib/landmark-i18n";
import { categoryLabel } from "@/lib/categories";
import { useLang } from "@/lib/i18n";

// Fetched once, the first time the palette opens, and shared after that.
let landmarksPromise: Promise<Landmark[]> | null = null;
const loadLandmarks = () => (landmarksPromise ??= getLandmarks().catch(() => ((landmarksPromise = null), [])));

type Pair = [string, string];
const PAGES: { href: string; label: Pair; icon: typeof Compass }[] = [
  { href: "/explore", label: ["استكشف كل الوجهات", "Explore all destinations"], icon: Compass },
  { href: "/map", label: ["الخريطة التفاعلية", "Interactive map"], icon: MapIcon },
  { href: "/passport", label: ["جوازي الرقمي", "My digital passport"], icon: BookMarked },
  { href: "/games", label: ["الألعاب", "Games"], icon: Gamepad2 },
  { href: "/saved", label: ["المحفوظات", "Saved"], icon: Heart },
];

interface Item {
  key: string;
  href: string;
  render: React.ReactNode;
}

// A quick-search box over everything: type a landmark's name or city to
// jump to it, a question to ask the AI assistant, or pick a page. Opens from
// the navbar's search button or Ctrl/⌘+K; arrows and Enter to choose.
export function CommandPalette({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { lang, t } = useLang();
  const router = useRouter();
  const [fetched, setFetched] = useState<Landmark[]>([]);
  const landmarks = useMemo(() => localizeLandmarks(fetched, lang), [fetched, lang]);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    loadLandmarks().then(setFetched);
    const timer = setTimeout(() => inputRef.current?.focus(), 30);
    return () => clearTimeout(timer);
  }, [open]);

  const q = query.trim();
  const items: Item[] = useMemo(() => {
    const list: Item[] = [];
    if (q) {
      const lower = q.toLowerCase();
      const found = landmarks
        .filter((l) => l.name.includes(q) || l.city.includes(q) || l.nameEn?.toLowerCase().includes(lower))
        // Photographed landmarks first.
        .sort((a, b) => Number(Boolean(b.image)) - Number(Boolean(a.image)))
        .slice(0, 6);
      for (const l of found) {
        list.push({
          key: l.id,
          href: `/landmarks/${l.id}`,
          render: (
            <>
              <span className="relative h-11 w-11 shrink-0 overflow-hidden rounded-xl" style={{ background: "var(--surface-2)" }}>
                {l.image && <Image src={l.image} alt="" fill sizes="44px" className="object-cover" />}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate font-bold">{l.name}</span>
                <span className="flex items-center gap-1 text-xs" style={{ color: "var(--text-muted)" }}>
                  <MapPin size={11} />
                  {l.city} · {categoryLabel(l.category, lang)}
                </span>
              </span>
            </>
          ),
        });
      }
      list.push({
        key: "ask",
        href: `/assistant?q=${encodeURIComponent(q)}`,
        render: (
          <>
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl" style={{ background: "var(--brand-green)" }}>
              <Sparkles size={18} color="#E4C892" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate font-bold">{t(`اسأل المساعد الذكي: "${q}"`, `Ask the AI assistant: "${q}"`)}</span>
              <span className="text-xs" style={{ color: "var(--text-muted)" }}>{t("يجاوب من مصادر موثّقة ومن معرفته", "Answers from verified sources and its own knowledge")}</span>
            </span>
          </>
        ),
      });
    }
    for (const page of PAGES) {
      if (q && !t(...page.label).includes(q)) continue;
      list.push({
        key: page.href,
        href: page.href,
        render: (
          <>
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl" style={{ background: "var(--surface-2)" }}>
              <page.icon size={18} color="var(--brand-gold)" />
            </span>
            <span className="font-semibold">{t(...page.label)}</span>
          </>
        ),
      });
    }
    return list;
  }, [q, landmarks, lang, t]);

  const choose = (item: Item | undefined) => {
    if (!item) return;
    onClose();
    setQuery("");
    router.push(item.href);
  };

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[60] flex items-start justify-center px-4 pt-[12vh]"
      style={{ background: "rgba(5,16,12,0.55)", backdropFilter: "blur(6px)" }}
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={t("بحث سريع", "Quick search")}
    >
      <div
        className="pop-in w-full max-w-xl overflow-hidden rounded-3xl border"
        style={{ background: "var(--surface)", borderColor: "var(--brand-line)", boxShadow: "0 40px 80px -30px rgba(0,0,0,0.6)" }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 border-b px-5 py-4" style={{ borderColor: "var(--brand-line)" }}>
          <Search size={18} style={{ color: "var(--text-muted)" }} />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActive(0);
            }}
            onKeyDown={(e) => {
              if (e.key === "Escape") onClose();
              else if (e.key === "ArrowDown") {
                e.preventDefault();
                setActive((a) => Math.min(a + 1, items.length - 1));
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setActive((a) => Math.max(a - 1, 0));
              } else if (e.key === "Enter") choose(items[active]);
            }}
            placeholder={t("ابحث عن معلم أو مدينة، أو اكتب سؤالك...", "Search a landmark or city, or type a question...")}
            className="min-w-0 flex-1 bg-transparent text-base outline-none"
          />
          <button onClick={onClose} aria-label={t("إغلاق", "Close")} className="rounded-lg p-1.5" style={{ color: "var(--text-muted)" }}>
            <X size={16} />
          </button>
        </div>

        <div className="max-h-[55vh] overflow-y-auto p-2">
          {!q && (
            <p className="px-3 pb-1 pt-2 text-xs font-bold" style={{ color: "var(--text-muted)" }}>
              {t("صفحات", "Pages")}
            </p>
          )}
          {items.map((item, i) => (
            <button
              key={item.key}
              onMouseEnter={() => setActive(i)}
              onClick={() => choose(item)}
              className="flex w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-start text-sm transition"
              style={{ background: i === active ? "var(--surface-2)" : "transparent" }}
            >
              {item.render}
              {i === active && <CornerDownLeft size={14} className="shrink-0" style={{ color: "var(--text-muted)" }} />}
            </button>
          ))}
          {q && landmarks.length === 0 && (
            <p className="px-3 py-3 text-sm" style={{ color: "var(--text-muted)" }}>{t("جارٍ تحميل المعالم...", "Loading landmarks...")}</p>
          )}
        </div>

        <div className="flex items-center gap-4 border-t px-5 py-2.5 text-[0.7rem]" style={{ borderColor: "var(--brand-line)", color: "var(--text-muted)" }}>
          <span>↑↓ {t("للتنقل", "to move")}</span>
          <span>↵ {t("للفتح", "to open")}</span>
          <span>Esc {t("للإغلاق", "to close")}</span>
        </div>
      </div>
    </div>
  );
}
