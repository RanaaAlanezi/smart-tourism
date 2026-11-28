"use client";

import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { Landmark } from "@/lib/types";
import { CATEGORY_PIN_COLOR } from "@/lib/categories";
import { useLang } from "@/lib/i18n";
import { usePassport } from "@/lib/passport";
import { PassportStamp } from "./PassportStamp";

type Pair = [string, string];

const STEPS: { emoji: string; title: Pair; text: Pair }[] = [
  { emoji: "🗺️", title: ["زُر معلمًا", "Visit a landmark"], text: ["اختر وجهتك من المنصة وروح لها", "Pick a destination and go"] },
  { emoji: "🛂", title: ["اضغط «زرته!»", "Press “I visited!”"], text: ["في صفحة المعلم، ويُختم جوازك فورًا", "On its page — your passport is stamped"] },
  { emoji: "📍", title: ["ختم موثّق", "Verified stamp"], text: ["إذا كنت عند المعلم فعلًا، يتأكد موقعك ويعطيك نقاطًا أكثر", "If you're really there, your location verifies it for extra points"] },
  { emoji: "🏆", title: ["اجمع الأوسمة", "Earn badges"], text: ["أختام من كل المناطق تفتح لك أوسمة جديدة", "Stamps from every region unlock badges"] },
];

// The homepage's introduction to the digital passport: how stamps are
// collected, a few sample stamps, and the visitor's own count.
export function PassportTeaser({ landmarks }: { landmarks: Landmark[] }) {
  const { t } = useLang();
  const stamps = usePassport();
  const samples = landmarks.filter((l) => l.featured).slice(0, 3);

  return (
    <div
      className="relative overflow-hidden rounded-[2rem] p-7 text-white md:p-12"
      style={{ background: "linear-gradient(135deg, #0B5D48 0%, #073A2D 60%, #05251C 100%)", boxShadow: "0 30px 60px -30px rgba(7,58,45,0.8)" }}
    >
      <div aria-hidden className="pointer-events-none absolute -end-24 -top-24 h-80 w-80 rounded-full border-[18px] opacity-10" style={{ borderColor: "#E4C892" }} />

      <div className="relative grid items-center gap-10 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
        <div>
          <span className="rounded-full px-3 py-1 text-xs font-bold" style={{ background: "rgba(228,200,146,0.15)", color: "var(--gold-on-dark)" }}>
            {t("جديد ✨", "New ✨")}
          </span>
          <h2 className="mt-4 text-3xl font-black md:text-4xl">{t("جواز سفرك الرقمي 🛂", "Your digital passport 🛂")}</h2>
          <p className="mt-3 max-w-lg text-sm leading-7 text-white/75">
            {t(
              "كل معلم تزوره في المملكة يُختم في جوازك الرقمي. اجمع الأختام، تحدّ أصدقاءك، واكتشف كم من المملكة زرت.",
              "Every landmark you visit in the Kingdom gets stamped in your digital passport. Collect stamps, challenge your friends, and see how much of the Kingdom you've seen."
            )}
          </p>

          <ol className="mt-7 grid gap-3 sm:grid-cols-2">
            {STEPS.map((step, index) => (
              <li
                key={step.emoji}
                className="flex gap-3 rounded-2xl p-4"
                style={{ background: "rgba(255,255,255,0.07)", border: "1px solid rgba(228,200,146,0.18)" }}
              >
                <span className="text-2xl">{step.emoji}</span>
                <span>
                  <span className="block text-sm font-extrabold">
                    <span style={{ color: "var(--gold-on-dark)" }}>{index + 1}. </span>
                    {t(...step.title)}
                  </span>
                  <span className="mt-0.5 block text-xs leading-5 text-white/65">{t(...step.text)}</span>
                </span>
              </li>
            ))}
          </ol>

          <Link
            href="/passport"
            className="mt-7 inline-flex items-center gap-2 rounded-full px-7 py-3 text-sm font-bold transition hover:scale-105"
            style={{ background: "var(--brand-gold)", color: "var(--brand-green-dark)" }}
          >
            {stamps.length
              ? t(`افتح جوازي · ${stamps.length} ختم`, `Open my passport · ${stamps.length} stamps`)
              : t("افتح جوازي", "Open my passport")}
            <ArrowLeft size={15} />
          </Link>
        </div>

        {/* a passport page with a few sample stamps */}
        <div
          className="relative mx-auto flex h-80 w-full max-w-sm items-center justify-center rounded-3xl"
          style={{ background: "repeating-linear-gradient(0deg, #FBF8F2 0 26px, #F1EADB 26px 27px)", boxShadow: "0 20px 40px -20px rgba(0,0,0,0.6)" }}
        >
          {samples.map((l, index) => (
            <div
              key={l.id}
              className="absolute"
              style={{
                transform: `translate(${[-70, 60, -10][index]}px, ${[-60, -20, 70][index]}px) rotate(${[-14, 9, -4][index]}deg)`,
              }}
            >
              <PassportStamp name={l.name} city={l.city} category={l.category} color={CATEGORY_PIN_COLOR[l.category]} size={118} />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
