"use client";

import { useMemo, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { MapPin } from "lucide-react";
import { Landmark, LandmarkCategory } from "@/lib/types";
import { CATEGORY_GRADIENT } from "@/lib/categories";
import { useLang } from "@/lib/i18n";
import { shuffle } from "@/lib/games";

interface Mood {
  key: string;
  emoji: string;
  label: [string, string];
  line: [string, string];
  accent: string;
  matches: (l: Landmark) => boolean;
}

const inCategory = (...categories: LandmarkCategory[]) => (l: Landmark) => categories.includes(l.category);

// Moods map onto the landmark data's own categories and tags — nothing here
// is a judgement the data doesn't make.
const MOODS: Mood[] = [
  {
    key: "history",
    emoji: "🏛️",
    label: ["تاريخ وحكايات", "History & stories"],
    line: ["قلاع وقصور وآثار عمرها آلاف السنين", "Forts, palaces and sites thousands of years old"],
    accent: "#C79A45",
    matches: inCategory("historical", "archaeological"),
  },
  {
    key: "adventure",
    emoji: "🏔️",
    label: ["طبيعة ومغامرة", "Nature & adventure"],
    line: ["جبال وصحاري ومناظر تخطف الأنفاس", "Mountains, deserts and breathtaking views"],
    accent: "#3FA37C",
    matches: inCategory("natural"),
  },
  {
    key: "sea",
    emoji: "🏖️",
    label: ["بحر واسترخاء", "Sea & calm"],
    line: ["شواطئ وجزر ومياه فيروزية", "Beaches, islands and turquoise water"],
    accent: "#2BA3C4",
    matches: inCategory("beaches"),
  },
  {
    key: "city",
    emoji: "🌆",
    label: ["مدينة وحياة", "City life"],
    line: ["أبراج وحدائق ووجهات عصرية", "Towers, parks and modern spots"],
    accent: "#8B6FD6",
    matches: inCategory("urban"),
  },
  {
    key: "culture",
    emoji: "🎨",
    label: ["ثقافة وفنون", "Culture & art"],
    line: ["متاحف وأسواق وتراث حي", "Museums, markets and living heritage"],
    accent: "#E07A9F",
    matches: inCategory("cultural"),
  },
  {
    key: "spiritual",
    emoji: "🕌",
    label: ["روحانية", "Spiritual"],
    line: ["مساجد ومواقع لها مكانة في القلوب", "Mosques and places close to the heart"],
    accent: "#0B5D48",
    matches: (l) => Boolean(l.tags?.includes("religious")),
  },
];

const SHOWN = 8;

// "What's your mood today?": pick a mood, and matching destinations slide in.
export function MoodPicker({ landmarks }: { landmarks: Landmark[] }) {
  const { t } = useLang();
  const [moodKey, setMoodKey] = useState(MOODS[0].key);
  // Bumped on every pick, so the same mood picked again reshuffles.
  const [round, setRound] = useState(0);
  const mood = MOODS.find((m) => m.key === moodKey)!;

  const picks = useMemo(
    () => shuffle(landmarks.filter((l) => mood.matches(l) && l.image)).slice(0, SHOWN),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [landmarks, mood, round]
  );

  return (
    <div>
      <div className="flex flex-wrap justify-center gap-3">
        {MOODS.map((m) => {
          const active = m.key === moodKey;
          return (
            <button
              key={m.key}
              onClick={() => {
                setMoodKey(m.key);
                setRound((r) => r + 1);
              }}
              aria-pressed={active}
              className="group flex items-center gap-2 rounded-2xl border px-4 py-3 text-sm font-bold transition duration-300 hover:-translate-y-1"
              style={{
                borderColor: active ? m.accent : "var(--brand-line)",
                background: active ? `${m.accent}1A` : "var(--surface)",
                boxShadow: active ? `0 10px 24px -12px ${m.accent}` : "var(--shadow-card)",
              }}
            >
              <span className="text-2xl transition duration-300 group-hover:scale-125 group-hover:-rotate-12">{m.emoji}</span>
              {t(...m.label)}
            </button>
          );
        })}
      </div>

      <p key={mood.key} className="step-fade-in mt-5 text-center text-sm font-semibold" style={{ color: "var(--text-muted)" }}>
        {t(...mood.line)}
      </p>

      <div className="-mx-6 mt-6 flex snap-x snap-mandatory gap-4 overflow-x-auto px-6 pb-4 md:-mx-10 md:px-10 [scrollbar-width:thin]">
        {picks.map((l, index) => (
          <Link
            key={`${round}-${l.id}`}
            href={`/landmarks/${l.id}`}
            className="pop-in group relative h-80 w-60 shrink-0 snap-start overflow-hidden rounded-3xl"
            style={{ animationDelay: `${index * 70}ms`, background: CATEGORY_GRADIENT[l.category], boxShadow: "var(--shadow-card)" }}
          >
            {l.image && (
              <Image
                src={l.image}
                alt={l.name}
                fill
                sizes="240px"
                className="object-cover transition duration-700 ease-out group-hover:scale-110"
              />
            )}
            <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/10 to-transparent" />
            <span
              className="absolute start-3 top-3 flex h-9 w-9 items-center justify-center rounded-full text-lg backdrop-blur"
              style={{ background: "rgba(255,255,255,0.85)" }}
            >
              {mood.emoji}
            </span>
            <div className="absolute inset-x-0 bottom-0 p-4">
              <h3 className="text-lg font-extrabold leading-snug text-white">{l.name}</h3>
              <p className="mt-1 flex items-center gap-1 text-xs text-white/80">
                <MapPin size={12} />
                {l.city}
              </p>
              <span
                className="mt-3 block h-1 w-10 rounded-full transition-all duration-500 group-hover:w-24"
                style={{ background: mood.accent }}
              />
            </div>
          </Link>
        ))}
        {/* still loading: placeholder cards rather than "nothing here" */}
        {landmarks.length === 0 &&
          [0, 1, 2, 3, 4].map((i) => (
            <div key={i} className="h-80 w-60 shrink-0 animate-pulse rounded-3xl" style={{ background: "var(--surface-2)" }} />
          ))}
        {landmarks.length > 0 && picks.length === 0 && (
          <p className="py-10 text-sm" style={{ color: "var(--text-muted)" }}>
            {t("ما عندنا وجهات لهذا المزاج للحين.", "No destinations for this mood yet.")}
          </p>
        )}
      </div>
    </div>
  );
}
