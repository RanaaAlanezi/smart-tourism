"use client";

import { useEffect, useMemo, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, ChevronLeft, ChevronRight, Compass, MapPin, Search, Sparkles } from "lucide-react";
import { Landmark } from "@/lib/types";
import { categoryLabel } from "@/lib/categories";
import { useLang } from "@/lib/i18n";
import { Navbar } from "./Navbar";
import { SurpriseMe } from "./SurpriseMe";
import { CountUp } from "./Motion";

type Pair = [string, string];

// The places the headline cycles through: "Discover <AlUla> smartly".
const PLACES: Pair[] = [
  ["العُلا", "AlUla"],
  ["الرياض", "Riyadh"],
  ["جدة", "Jeddah"],
  ["أبها", "Abha"],
  ["الدرعية", "Diriyah"],
  ["تبوك", "Tabuk"],
];

// Questions the search box types out by itself, to show it takes questions.
const PROMPTS: Pair[] = [
  ["وش أسوي في جدة يومين؟", "What can I do in Jeddah in two days?"],
  ["ما قصة قصر المصمك؟", "What's the story of Masmak Palace?"],
  ["أبغى أماكن طبيعية وأجواء باردة", "Nature spots with cool weather"],
  ["أفضل وقت لزيارة العلا؟", "Best time to visit AlUla?"],
];

const SLIDE_MS = 6500;
const WORD_MS = 2200;
// How fast the placeholder types and erases.
const TYPE_MS = 55;
const HOLD_MS = 1600;

export interface HeroStat {
  label: string;
  value: number;
}

// The homepage's first screen: the featured landmarks' photos cross-fading
// behind a headline whose place name changes, a search box that takes
// questions for the AI assistant (or finds landmarks by name), and a stack of
// cards for the landmark on screen.
export function HomeHero({ landmarks, stats }: { landmarks: Landmark[]; stats: HeroStat[] }) {
  const { lang, t } = useLang();
  const router = useRouter();
  const [slide, setSlide] = useState(0);
  const [word, setWord] = useState(0);
  const [query, setQuery] = useState("");
  const [typed, setTyped] = useState("");

  const slides = useMemo(() => landmarks.filter((l) => l.featured && l.image).slice(0, 8), [landmarks]);
  const current = slides.length ? slides[slide % slides.length] : null;

  // Moves to the next photo; restarting on every change gives a manual
  // next/previous its full time on screen.
  useEffect(() => {
    if (slides.length < 2) return;
    const timer = setTimeout(() => setSlide((s) => (s + 1) % slides.length), SLIDE_MS);
    return () => clearTimeout(timer);
  }, [slide, slides.length]);

  useEffect(() => {
    const timer = setInterval(() => setWord((w) => (w + 1) % PLACES.length), WORD_MS);
    return () => clearInterval(timer);
  }, []);

  // Types each prompt out, holds it, erases it, then the next one.
  useEffect(() => {
    const promptText = (i: number) => PROMPTS[i][lang === "en" ? 1 : 0];
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      // No typing animation: the first prompt, set once.
      const timer = setTimeout(() => setTyped(promptText(0)), 0);
      return () => clearTimeout(timer);
    }
    let prompt = 0;
    let length = 0;
    let erasing = false;
    let timer: ReturnType<typeof setTimeout>;
    const step = () => {
      const text = promptText(prompt);
      if (!erasing) {
        length++;
        setTyped(text.slice(0, length));
        if (length >= text.length) {
          erasing = true;
          timer = setTimeout(step, HOLD_MS);
          return;
        }
      } else {
        length--;
        setTyped(text.slice(0, length));
        if (length <= 0) {
          erasing = false;
          prompt = (prompt + 1) % PROMPTS.length;
        }
      }
      timer = setTimeout(step, erasing ? TYPE_MS / 2 : TYPE_MS);
    };
    timer = setTimeout(step, 800);
    return () => clearTimeout(timer);
  }, [lang]);

  // Landmarks whose name or city matches what's typed, offered as shortcuts.
  const matches = useMemo(() => {
    const q = query.trim();
    if (q.length < 2) return [];
    return landmarks
      .filter((l) => l.name?.includes(q) || l.nameEn?.toLowerCase().includes(q.toLowerCase()) || l.city?.includes(q))
      .slice(0, 5);
  }, [landmarks, query]);

  function ask(e: React.FormEvent) {
    e.preventDefault();
    const q = query.trim();
    if (!q) return;
    router.push(`/assistant?q=${encodeURIComponent(q)}`);
  }

  const go = (step: number) => setSlide((s) => (s + step + slides.length) % Math.max(slides.length, 1));

  return (
    <section className="relative flex min-h-[720px] flex-col overflow-hidden rounded-b-[2rem] md:min-h-[820px] md:rounded-b-[3rem]">
      {/* the photos: the landing image first, then the featured landmarks */}
      <div className="absolute inset-0">
        <Image
          src="/hero-clean.jpg"
          alt=""
          fill
          priority
          sizes="100vw"
          className={`object-cover transition-opacity duration-[1600ms] ${current ? "opacity-0" : "opacity-100"}`}
        />
        {slides.map((l, i) => (
          <Image
            key={l.id}
            src={l.image!}
            alt={l.name}
            fill
            sizes="100vw"
            priority={i === 0}
            className={`object-cover transition-opacity duration-[1600ms] ${i === slide % slides.length ? "hero-zoom opacity-100" : "opacity-0"}`}
          />
        ))}
      </div>
      <div className="absolute inset-0 rtl:bg-gradient-to-l ltr:bg-gradient-to-r from-[rgba(5,16,12,0.94)] via-[rgba(5,16,12,0.62)] to-[rgba(5,16,12,0.2)]" />
      <div className="absolute inset-0 bg-gradient-to-t from-[rgba(5,16,12,0.85)] via-transparent to-[rgba(5,16,12,0.35)]" />

      <Navbar transparent />

      <div className="relative mx-auto grid w-full max-w-7xl flex-1 items-center gap-12 px-6 pb-12 pt-32 md:px-10 lg:pt-16 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
        <div className="text-white">
          <span
            className="fade-up inline-flex items-center gap-2 rounded-full border px-4 py-1.5 text-xs font-bold backdrop-blur"
            style={{ borderColor: "rgba(228,200,146,0.45)", background: "rgba(5,16,12,0.45)", color: "var(--gold-on-dark)" }}
          >
            <Sparkles size={13} />
            {t("دليلك الذكي لمعالم المملكة · مدعوم بالذكاء الاصطناعي", "Your smart guide to the Kingdom · powered by AI")}
          </span>

          <h1 className="fade-up mt-6 text-5xl font-black leading-[1.15] drop-shadow-lg md:text-7xl" style={{ animationDelay: "120ms" }}>
            {t("اكتشف", "Discover")}{" "}
            <span key={word} className="word-in inline-block" style={{ color: "var(--gold-on-dark)" }}>
              {t(...PLACES[word])}
            </span>
            <br />
            {t("بذكاء", "smartly")}
          </h1>
          <p className="fade-up mt-5 max-w-xl text-base leading-8 text-white/80 md:text-lg" style={{ animationDelay: "240ms" }}>
            {t(
              `${landmarks.length || "مئات"} معلمًا في كل مناطق المملكة، ومساعد ذكي يجاوب على أسئلتك، وجواز رقمي تجمع فيه أختام رحلاتك.`,
              `${landmarks.length || "Hundreds of"} landmarks across the Kingdom, an AI assistant that answers your questions, and a digital passport for your trips.`
            )}
          </p>

          {/* ask the assistant, or jump to a landmark by name */}
          <form onSubmit={ask} className="fade-up relative z-30 mt-8 max-w-xl" style={{ animationDelay: "360ms" }}>
            <div className="flex items-center gap-2 rounded-2xl bg-white/95 p-2 shadow-2xl backdrop-blur">
              <Search size={18} className="ms-3 shrink-0 text-zinc-400" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                aria-label={t("اسأل المساعد الذكي أو ابحث عن معلم", "Ask the AI assistant or search for a landmark")}
                placeholder={typed + "|"}
                className="min-w-0 flex-1 bg-transparent py-2.5 text-sm text-zinc-800 outline-none placeholder:text-zinc-400"
              />
              <button
                type="submit"
                className="flex shrink-0 items-center gap-1.5 rounded-xl px-5 py-2.5 text-sm font-bold transition hover:brightness-110"
                style={{ background: "var(--brand-gold)", color: "var(--brand-green-dark)" }}
              >
                <Sparkles size={15} />
                {t("اسأل", "Ask")}
              </button>
            </div>
            {matches.length > 0 && (
              <div className="absolute inset-x-0 top-full z-30 mt-2 overflow-hidden rounded-2xl bg-white p-2 shadow-xl" role="listbox">
                {matches.map((l) => (
                  <Link key={l.id} href={`/landmarks/${l.id}`} className="flex items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-sm hover:bg-black/[.04]">
                    <span className="font-semibold text-zinc-800">{l.name}</span>
                    <span className="flex items-center gap-1 text-xs text-zinc-400">
                      <MapPin size={11} />
                      {l.city}
                    </span>
                  </Link>
                ))}
                <button type="submit" className="mt-1 flex w-full items-center gap-2 rounded-xl px-3 py-2.5 text-start text-sm font-semibold hover:bg-black/[.04]" style={{ color: "var(--brand-green)" }}>
                  <Sparkles size={14} />
                  {t(`اسأل المساعد: "${query.trim()}"`, `Ask the assistant: "${query.trim()}"`)}
                </button>
              </div>
            )}
          </form>

          <div className="fade-up mt-7 flex flex-wrap items-center gap-3" style={{ animationDelay: "480ms" }}>
            <Link
              href="/explore"
              className="flex items-center gap-2 rounded-full px-7 py-3 text-sm font-bold shadow-lg transition hover:scale-105"
              style={{ background: "var(--brand-gold)", color: "var(--brand-green-dark)" }}
            >
              <Compass size={16} />
              {t("ابدأ الاستكشاف", "Start exploring")}
            </Link>
            <SurpriseMe landmarks={landmarks} />
          </div>

          {/* Kept invisible (but in place) until the landmarks arrive, so
              the counters don't start from a misleading 0. */}
          <dl
            className="mt-10 inline-flex flex-wrap gap-x-8 gap-y-3 rounded-2xl border px-6 py-4 backdrop-blur transition-opacity duration-700"
            style={{ borderColor: "rgba(255,255,255,0.14)", background: "rgba(5,16,12,0.35)", opacity: landmarks.length ? 1 : 0 }}
            aria-hidden={!landmarks.length}
          >
            {stats.map((stat) => (
              <div key={stat.label} className="flex flex-col-reverse">
                <dt className="text-xs font-semibold text-white/65">{stat.label}</dt>
                <dd className="text-2xl font-black md:text-3xl" style={{ color: "var(--gold-on-dark)" }}>
                  <CountUp value={stat.value} />
                </dd>
              </div>
            ))}
          </dl>
        </div>

        {/* the landmark on screen, with the next two peeking out behind it */}
        {current && (
          <div className="relative hidden h-[460px] lg:block">
            {[2, 1, 0].map((depth) => {
              const l = slides[(slide + depth) % slides.length];
              const front = depth === 0;
              return (
                <Link
                  key={`${l.id}-${depth}`}
                  href={`/landmarks/${l.id}`}
                  tabIndex={front ? 0 : -1}
                  aria-hidden={!front}
                  className={`absolute inset-y-0 end-0 w-[340px] overflow-hidden rounded-[1.75rem] transition-all duration-700 ${front ? "pop-in hover:-translate-y-2" : "pointer-events-none"}`}
                  style={{
                    transform: `translateX(${(lang === "ar" ? -1 : 1) * depth * 46}px) rotate(${(lang === "ar" ? 1 : -1) * depth * 5}deg) scale(${1 - depth * 0.06})`,
                    zIndex: 3 - depth,
                    opacity: front ? 1 : 0.6,
                    boxShadow: "0 30px 60px -20px rgba(0,0,0,0.6)",
                  }}
                >
                  <Image src={l.image!} alt={front ? l.name : ""} fill sizes="340px" className="object-cover" />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/10 to-transparent" />
                  {front && (
                    <div className="absolute inset-x-0 bottom-0 p-6 text-white">
                      <span className="rounded-full px-3 py-1 text-[0.7rem] font-bold" style={{ background: "var(--brand-gold)", color: "var(--brand-green-dark)" }}>
                        {categoryLabel(l.category, lang)}
                      </span>
                      <h2 className="mt-3 text-2xl font-black leading-snug">{l.name}</h2>
                      <p className="mt-1 flex items-center gap-1 text-sm text-white/80">
                        <MapPin size={13} />
                        {l.city}
                      </p>
                      <p className="mt-2 line-clamp-2 text-sm text-white/75">{l.summary}</p>
                      <span className="mt-4 inline-flex items-center gap-1.5 text-sm font-bold" style={{ color: "var(--gold-on-dark)" }}>
                        {t("اكتشف المعلم", "See the landmark")}
                        <ArrowLeft size={14} />
                      </span>
                    </div>
                  )}
                </Link>
              );
            })}

            <div className="absolute -bottom-14 end-0 flex items-center gap-3">
              <button
                onClick={() => go(-1)}
                aria-label={t("السابق", "Previous")}
                className="flex h-10 w-10 items-center justify-center rounded-full border border-white/25 bg-white/10 text-white backdrop-blur transition hover:bg-white/20"
              >
                <ChevronRight size={16} />
              </button>
              <div className="flex gap-1.5">
                {slides.map((l, i) => (
                  <button
                    key={l.id}
                    onClick={() => setSlide(i)}
                    aria-label={l.name}
                    className="h-1.5 rounded-full transition-all duration-500"
                    style={{ width: i === slide % slides.length ? 28 : 8, background: i === slide % slides.length ? "var(--brand-gold)" : "rgba(255,255,255,0.35)" }}
                  />
                ))}
              </div>
              <button
                onClick={() => go(1)}
                aria-label={t("التالي", "Next")}
                className="flex h-10 w-10 items-center justify-center rounded-full border border-white/25 bg-white/10 text-white backdrop-blur transition hover:bg-white/20"
              >
                <ChevronLeft size={16} />
              </button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
