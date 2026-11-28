"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { ArrowLeft, Dices, MapPin, RotateCcw, X } from "lucide-react";
import { Landmark } from "@/lib/types";
import { categoryLabel } from "@/lib/categories";
import { useLang } from "@/lib/i18n";
import { burstConfetti } from "@/lib/confetti";

// How many photos flick past before the spinner lands, and how the pause
// between them grows — fast at first, slowing like a wheel running down.
const SPIN_STEPS = 26;
const firstDelay = 55;
const delayAt = (step: number) => firstDelay + Math.pow(step / SPIN_STEPS, 3) * 420;

// "Where should I go?": spins through the landmarks' photos like a slot
// machine and lands on one at random.
export function SurpriseMe({ landmarks, className = "" }: { landmarks: Landmark[]; className?: string }) {
  const { lang, t } = useLang();
  const [open, setOpen] = useState(false);
  const [shown, setShown] = useState<Landmark | null>(null);
  const [landed, setLanded] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const resultRef = useRef<HTMLDivElement>(null);

  // Only landmarks with a photo make a satisfying spin.
  const pool = landmarks.filter((l) => l.image);

  function spin() {
    if (!pool.length) return;
    if (timer.current) clearTimeout(timer.current);
    setLanded(false);
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const pick = () => pool[Math.floor(Math.random() * pool.length)];
    let step = reduced ? SPIN_STEPS : 0;
    const tick = () => {
      setShown(pick());
      if (step >= SPIN_STEPS) {
        setLanded(true);
        return;
      }
      step++;
      timer.current = setTimeout(tick, delayAt(step));
    };
    tick();
  }

  function start() {
    setOpen(true);
    spin();
  }

  useEffect(() => {
    if (!landed || !resultRef.current) return;
    const box = resultRef.current.getBoundingClientRect();
    burstConfetti({ x: box.left + box.width / 2, y: box.top + 40 });
  }, [landed]);

  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <>
      <button
        onClick={start}
        disabled={!pool.length}
        className={`group flex items-center gap-2 rounded-full px-7 py-3 text-sm font-bold shadow-lg transition hover:scale-105 disabled:opacity-60 ${className}`}
        style={{ background: "linear-gradient(135deg, #F1EDE1, #FFFFFF)", color: "var(--brand-green)" }}
      >
        <Dices size={17} className="transition duration-500 group-hover:rotate-[200deg]" />
        {t("وين أروح؟ فاجئني!", "Where to? Surprise me!")}
      </button>

      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          style={{ background: "rgba(5,16,12,0.72)", backdropFilter: "blur(6px)" }}
          onClick={() => setOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-label={t("وجهة عشوائية", "A random destination")}
        >
          <div
            ref={resultRef}
            className="pop-in relative w-full max-w-md overflow-hidden rounded-3xl"
            style={{ background: "var(--surface)", boxShadow: "0 30px 80px -20px rgba(0,0,0,0.6)" }}
            onClick={(e) => e.stopPropagation()}
          >
            <button
              onClick={() => setOpen(false)}
              aria-label={t("إغلاق", "Close")}
              className="absolute end-3 top-3 z-10 flex h-9 w-9 items-center justify-center rounded-full bg-black/45 text-white backdrop-blur"
            >
              <X size={16} />
            </button>

            <div className="relative h-64 overflow-hidden bg-black">
              {shown?.image && (
                <Image
                  key={shown.id + String(landed)}
                  src={shown.image}
                  alt={shown.name}
                  fill
                  sizes="448px"
                  className={`object-cover ${landed ? "" : "spin-flick blur-[1px]"}`}
                />
              )}
              <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/10 to-transparent" />
              <div className="absolute inset-x-0 bottom-0 p-5">
                {!landed ? (
                  <p className="text-center text-sm font-bold tracking-wide text-white/80">
                    {t("نختار لك وجهة...", "Picking your destination...")}
                  </p>
                ) : (
                  shown && (
                    <div className="pop-in">
                      <span
                        className="mb-2 inline-block rounded-full px-3 py-1 text-[0.7rem] font-bold"
                        style={{ background: "var(--brand-gold)", color: "var(--brand-green-dark)" }}
                      >
                        {categoryLabel(shown.category, lang)}
                      </span>
                      <h3 className="text-2xl font-black text-white">{shown.name}</h3>
                      <p className="mt-1 flex items-center gap-1 text-sm text-white/80">
                        <MapPin size={13} />
                        {shown.city}
                      </p>
                    </div>
                  )
                )}
              </div>
            </div>

            {landed && shown && (
              <div className="pop-in p-5" style={{ animationDelay: "120ms" }}>
                <p className="line-clamp-3 text-sm leading-7" style={{ color: "var(--text-muted)" }}>
                  {shown.summary}
                </p>
                <div className="mt-4 flex gap-2">
                  <Link
                    href={`/landmarks/${shown.id}`}
                    className="flex flex-1 items-center justify-center gap-2 rounded-full py-3 text-sm font-bold transition hover:brightness-110"
                    style={{ background: "var(--brand-green)", color: "white" }}
                  >
                    {t("يلا نروح!", "Let's go!")}
                    <ArrowLeft size={15} />
                  </Link>
                  <button
                    onClick={spin}
                    className="flex items-center gap-1.5 rounded-full border px-4 py-3 text-sm font-bold transition hover:border-[var(--brand-gold)]"
                    style={{ borderColor: "var(--brand-line)" }}
                  >
                    <RotateCcw size={14} />
                    {t("مرة ثانية", "Again")}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}
