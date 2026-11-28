"use client";

import { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useLang } from "@/lib/i18n";

// Wide enough for an open booklet (two pages side by side).
const SPREAD_MIN_WIDTH = 900;
const PAGE_WIDTH = 400;
const PAGE_RATIO = 1.42;

// A booklet whose pages turn in 3D. Leaf 0 carries the cover on its front
// and the first page on its back; each following leaf carries the next two
// pages. On a narrow screen it shows one page at a time instead, and each
// leaf carries a single page. Click a page (or use the arrows/keyboard) to
// turn it.
export function PassportBook({ cover, pages }: { cover: React.ReactNode; pages: React.ReactNode[] }) {
  const { lang, t } = useLang();
  const rtl = lang === "ar";
  const [spread, setSpread] = useState(true);
  const [pageWidth, setPageWidth] = useState(PAGE_WIDTH);
  // How many leaves have been turned: 0 = closed.
  const [turned, setTurned] = useState(0);

  useEffect(() => {
    const fit = () => {
      const wide = window.innerWidth >= SPREAD_MIN_WIDTH;
      setSpread(wide);
      setPageWidth(wide ? PAGE_WIDTH : Math.min(PAGE_WIDTH, window.innerWidth - 32));
    };
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, []);

  // As leaves: [front, back] pairs.
  const padded = spread && pages.length % 2 === 1 ? [...pages, null] : pages;
  const leaves: [React.ReactNode, React.ReactNode][] = spread
    ? [[cover, padded[0]], ...Array.from({ length: (padded.length - 1 + 1) >> 1 }, (_, i): [React.ReactNode, React.ReactNode] => [padded[2 * i + 1], padded[2 * i + 2]])]
    : [cover, ...pages].map((page): [React.ReactNode, React.ReactNode] => [page, null]);
  const usable = leaves.filter(([front]) => front !== undefined);
  // The last leaf stays down, so its front is always the final page.
  const maxTurned = usable.length - 1;
  const pageHeight = Math.round(pageWidth * PAGE_RATIO);

  const go = (step: number) => setTurned((n) => Math.max(0, Math.min(maxTurned, n + step)));

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.closest("input, textarea, select")) return;
      if (e.key === "ArrowLeft") go(rtl ? 1 : -1);
      if (e.key === "ArrowRight") go(rtl ? -1 : 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  // In a spread the side clicked says the direction: the page ahead of the
  // spine turns forward, the one behind it turns back.
  function onBookClick(e: React.MouseEvent<HTMLDivElement>) {
    if ((e.target as HTMLElement).closest("button, input, a, select, textarea, [data-no-turn]")) return;
    // A closed booklet opens wherever it's clicked.
    if (!spread || turned === 0) return go(1);
    const box = e.currentTarget.getBoundingClientRect();
    const onLeft = e.clientX < box.left + box.width / 2;
    go(onLeft === rtl ? 1 : -1);
  }

  const closed = turned === 0;
  // A closed booklet shows only its cover, so it's slid over to sit centred.
  const shift = spread && closed ? (rtl ? pageWidth / 2 : -pageWidth / 2) : 0;

  return (
    <div className="flex flex-col items-center">
      <div
        className="book relative cursor-pointer select-none transition-transform duration-700"
        style={{ width: spread ? pageWidth * 2 : pageWidth, height: pageHeight, transform: `translateX(${shift}px)` }}
        onClick={onBookClick}
      >
        {usable.map(([front, back], i) => {
          const isTurned = i < turned;
          const side = spread ? (rtl ? { left: 0 } : { right: 0 }) : { left: 0 };
          return (
            <div
              key={i}
              className="book-leaf"
              style={{
                ...side,
                width: spread ? "50%" : "100%",
                transformOrigin: rtl ? "right center" : "left center",
                transform: isTurned ? `rotateY(${rtl ? 180 : -180}deg)` : "rotateY(0deg)",
                zIndex: isTurned ? i : usable.length - i,
                // On one-page screens a turned leaf has nothing to show.
                pointerEvents: !spread && isTurned ? "none" : undefined,
              }}
            >
              {/* A face turned away is invisible but would still catch clicks
                  meant for the page showing in its place. */}
              <div
                className={`book-face ${i === 0 ? "no-crease rounded-2xl" : rtl ? "rounded-l-2xl" : "rounded-r-2xl"}`}
                style={{ pointerEvents: isTurned ? "none" : undefined }}
              >
                {front}
              </div>
              {back !== null && back !== undefined && (
                <div
                  className={`book-face book-face-back ${rtl ? "rounded-r-2xl" : "rounded-l-2xl"}`}
                  style={{ pointerEvents: isTurned ? undefined : "none" }}
                >
                  {back}
                </div>
              )}
            </div>
          );
        })}
      </div>

      <div className="mt-6 flex items-center gap-4">
        <button
          onClick={() => go(-1)}
          disabled={turned === 0}
          aria-label={t("الصفحة السابقة", "Previous page")}
          className="flex h-11 w-11 items-center justify-center rounded-full border transition hover:scale-110 disabled:opacity-30"
          style={{ borderColor: "var(--brand-line)", background: "var(--surface)" }}
        >
          <ChevronRight size={18} />
        </button>
        <span className="min-w-36 text-center text-sm font-bold" style={{ color: "var(--text-muted)" }}>
          {closed ? t("اضغط على الغلاف لفتح جوازك", "Tap the cover to open") : t(`الصفحة ${turned} من ${maxTurned}`, `Page ${turned} of ${maxTurned}`)}
        </span>
        <button
          onClick={() => go(1)}
          disabled={turned === maxTurned}
          aria-label={t("الصفحة التالية", "Next page")}
          className="flex h-11 w-11 items-center justify-center rounded-full border transition hover:scale-110 disabled:opacity-30"
          style={{ borderColor: "var(--brand-line)", background: "var(--surface)" }}
        >
          <ChevronLeft size={18} />
        </button>
      </div>
    </div>
  );
}
