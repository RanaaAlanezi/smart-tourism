"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import {
  ArrowLeft,
  Brain,
  CircleHelp,
  Gamepad2,
  Link2,
  ListOrdered,
  Sparkles,
} from "lucide-react";
import { DestinationCard } from "@/lib/components/DestinationCard";
import { MapExplorer } from "@/lib/components/MapExplorer";
import { Reveal } from "@/lib/components/Motion";
import { MoodPicker } from "@/lib/components/MoodPicker";
import { PassportTeaser } from "@/lib/components/PassportTeaser";
import { RegionExplorer } from "@/lib/components/RegionExplorer";
import { EventCard } from "@/lib/components/EventCard";
import { getEvents, isUpcoming } from "@/lib/events";
import { TourismEvent } from "@/lib/types";
import { HomeHero } from "@/lib/components/HomeHero";
import { getLandmarks } from "@/lib/landmarks";
import { Landmark } from "@/lib/types";
import { getCityTemperature } from "@/lib/weather";
import { FilterCategory, filterLabel, CATEGORY_GRADIENT, CATEGORY_ICON, CATEGORY_PIN_COLOR } from "@/lib/categories";
import { useLang } from "@/lib/i18n";
import { localizeLandmarks } from "@/lib/landmark-i18n";
import { useFavorites } from "@/lib/favorites";

const TYPE_TILES: FilterCategory[] = ["historical", "archaeological", "natural", "beaches", "urban", "cultural"];

// Text below is written as [Arabic, English] pairs.
type Pair = [string, string];

const GAME_TILES: { title: Pair; subtitle: Pair; icon: typeof Brain }[] = [
  { title: ["لعبة الذاكرة", "Memory Game"], subtitle: ["طابق الصورة بالاسم", "Match photo to name"], icon: Brain },
  { title: ["اختبار المعلومات", "Knowledge Quiz"], subtitle: ["أسئلة عن المعالم", "Questions about landmarks"], icon: CircleHelp },
  { title: ["مطابقة العناصر", "Matching"], subtitle: ["اربط المعلم بمدينته", "Link landmark to city"], icon: Link2 },
  { title: ["ترتيب الأحداث", "Timeline"], subtitle: ["رتّب الخط الزمني", "Order the events"], icon: ListOrdered },
];

// How many featured destinations the homepage shows before sending the
// visitor to Explore for the rest.
const FEATURED_ON_HOME = 8;

const AI_SUGGESTIONS: Pair[] = [
  ["أبغى أماكن تاريخية في العلا", "Historical places in AlUla"],
  ["وش أسوي في جدة يومين؟", "What can I do in Jeddah in two days?"],
  ["أماكن طبيعية وأجواء باردة", "Nature spots with cool weather"],
];

export default function Home() {
  const { lang, t } = useLang();
  // Stored as fetched (Arabic); shown in the visitor's language.
  const [fetched, setLandmarks] = useState<Landmark[]>([]);
  const landmarks = useMemo(() => localizeLandmarks(fetched, lang), [fetched, lang]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [temps, setTemps] = useState<Record<string, number>>({});
  const { favoriteIds, toggleFavorite, signedIn } = useFavorites();
  const [events, setEvents] = useState<TourismEvent[]>([]);

  useEffect(() => {
    // A bonus section: hidden when there are none or they can't be loaded.
    getEvents().then(setEvents).catch(() => setEvents([]));
  }, []);
  const upcomingEvents = useMemo(() => events.filter(isUpcoming).slice(0, 4), [events]);
  const landmarkNames = useMemo(() => new Map(landmarks.map((l) => [l.id, l.name])), [landmarks]);

  useEffect(() => {
    getLandmarks()
      .then(setLandmarks)
      .catch((err) => setError(String(err)))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    const cities = [...new Set(landmarks.map((l) => l.city))];
    cities.forEach((city) => {
      if (city in temps) return;
      getCityTemperature(city).then((t) => {
        if (t !== null) setTemps((prev) => ({ ...prev, [city]: t }));
      });
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [landmarks]);

  const favoriteLandmarks = useMemo(
    () => landmarks.filter((l) => favoriteIds.has(l.id)),
    [landmarks, favoriteIds]
  );

  // The homepage only ever showcases the curated "featured" subset — with
  // 90+ landmarks now in Firestore (most bulk-imported and still missing
  // photos/coordinates), showing everything here would flood the homepage
  // with unverified placeholder cards. A live search still searches
  // everything, since that's what a search box implies.
  const featuredLandmarks = useMemo(() => landmarks.filter((l) => l.featured), [landmarks]);
  const destinationsToShow = featuredLandmarks.slice(0, FEATURED_ON_HOME);

  // Each type's tile shows one of its featured landmarks (else any with a
  // photo), and how many landmarks it has.
  const typeCovers = useMemo(
    () =>
      Object.fromEntries(
        TYPE_TILES.map((category) => {
          const items = landmarks.filter((l) => l.category === category);
          return [category, { cover: items.find((l) => l.featured && l.image) ?? items.find((l) => l.image), count: items.length }];
        })
      ) as Record<FilterCategory, { cover?: Landmark; count: number }>,
    [landmarks]
  );

  const stats = [
    { label: t("معلم سياحي", "Landmarks"), value: landmarks.length },
    { label: t("مدينة", "Cities"), value: new Set(landmarks.map((l) => l.city)).size },
    { label: t("منطقة", "Regions"), value: new Set(landmarks.map((l) => l.region)).size },
    { label: t("ألعاب تفاعلية", "Interactive games"), value: GAME_TILES.length },
  ];

  return (
    <>
      <HomeHero landmarks={landmarks} stats={stats} />

      <main className="flex-1" style={{ background: "var(--background)" }}>
        {/* فعاليات قادمة */}
        {upcomingEvents.length > 0 && (
          <Reveal className="mx-auto max-w-7xl px-6 pt-14 md:px-10">
            <h2 className="text-2xl font-extrabold md:text-3xl">{t("فعاليات قادمة", "Upcoming events")}</h2>
            <p className="mb-6 mt-1 text-sm" style={{ color: "var(--text-muted)" }}>
              {t("لا تفوّتها — مواسم وفعاليات في مدن المملكة", "Don't miss them — seasons and events across the Kingdom")}
            </p>
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
              {upcomingEvents.map((ev) => (
                <EventCard key={ev.id} event={ev} landmarkName={ev.landmarkId ? landmarkNames.get(ev.landmarkId) : undefined} />
              ))}
            </div>
          </Reveal>
        )}

        {/* وش مزاجك اليوم؟ */}
        <Reveal className="mx-auto max-w-7xl px-6 pt-14 md:px-10">
          <div className="mb-7 text-center">
            <span className="float-bob mb-2 inline-block text-4xl">🧭</span>
            <h2 className="text-3xl font-black md:text-4xl">{t("وش مزاجك اليوم؟", "What's your mood today?")}</h2>
            <p className="mt-2 text-sm" style={{ color: "var(--text-muted)" }}>
              {t("اختر مزاجك ونقترح لك وجهات تناسبه", "Pick a mood and we'll suggest places that fit it")}
            </p>
          </div>
          <MoodPicker landmarks={landmarks} />
        </Reveal>

        {/* جواز السفر الرقمي */}
        <Reveal className="mx-auto max-w-7xl px-6 pt-14 md:px-10">
          <PassportTeaser landmarks={landmarks} />
        </Reveal>

        {/* استكشف حسب النوع */}
        <Reveal className="mx-auto max-w-7xl px-6 pt-12 md:px-10">
          <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
            <h2 className="text-2xl font-extrabold md:text-3xl">{t("استكشف حسب النوع", "Explore by type")}</h2>
            <Link href="/explore" className="flex items-center gap-1 text-sm font-semibold" style={{ color: "var(--brand-gold-light)" }}>
              {t("عرض جميع الوجهات", "View all destinations")}
              <ArrowLeft size={14} />
            </Link>
          </div>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
            {TYPE_TILES.map((category) => {
              const Icon = CATEGORY_ICON[category];
              const { cover, count } = typeCovers[category];
              return (
                <Link
                  key={category}
                  href={`/explore?category=${category}`}
                  className="group relative h-44 overflow-hidden rounded-3xl"
                  style={{ background: CATEGORY_GRADIENT[category], boxShadow: "var(--shadow-card)" }}
                >
                  {cover?.image && (
                    <Image
                      src={cover.image}
                      alt=""
                      fill
                      sizes="(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 16vw"
                      className="object-cover transition duration-700 ease-out group-hover:scale-110"
                    />
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/25 to-transparent" />
                  <div className="absolute inset-x-0 bottom-0 p-4 text-white">
                    <span
                      className="mb-2 flex h-9 w-9 items-center justify-center rounded-full backdrop-blur transition duration-300 group-hover:scale-110"
                      style={{ background: "rgba(255,255,255,0.9)" }}
                    >
                      <Icon size={17} color={CATEGORY_PIN_COLOR[category]} />
                    </span>
                    <span className="block text-base font-extrabold">{filterLabel(category, lang)}</span>
                    <span className="text-xs font-semibold text-white/75">{t(`${count} معلم`, `${count} landmarks`)}</span>
                  </div>
                </Link>
              );
            })}
          </div>
        </Reveal>

        {/* استكشف المناطق */}
        <Reveal className="mx-auto max-w-7xl px-6 pt-14 md:px-10">
          <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
            <div>
              <h2 className="text-2xl font-extrabold md:text-3xl">{t("استكشف مناطق المملكة", "Explore the Kingdom's regions")}</h2>
              <p className="mt-1 text-sm" style={{ color: "var(--text-muted)" }}>
                {t("13 منطقة، لكل واحدة حكايتها", "13 regions, each with its own story")}
              </p>
            </div>
          </div>
          <RegionExplorer landmarks={landmarks} />
        </Reveal>

        {/* DESTINATIONS */}
        <div className="mx-auto max-w-7xl px-6 py-12 md:px-10">
          <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
            <h2 className="text-2xl font-extrabold md:text-3xl">{t("أشهر الوجهات في السعودية", "Top destinations in Saudi Arabia")}</h2>
            <Link href="/explore" className="flex items-center gap-1 text-sm font-semibold" style={{ color: "var(--brand-gold-light)" }}>
              {t("عرض جميع الوجهات", "View all destinations")}
              <ArrowLeft size={14} />
            </Link>
          </div>

          {loading && (
            <div className="grid animate-pulse grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4" aria-label={t("جارٍ تحميل الوجهات", "Loading destinations")}>
              {[0, 1, 2, 3].map((i) => (
                <div key={i} className="h-64 rounded-2xl" style={{ background: "var(--surface)" }} />
              ))}
            </div>
          )}
          {error && <p className="text-sm text-red-400">{t("تعذّر تحميل الوجهات. تحقق من اتصالك ثم أعد تحميل الصفحة.", "Couldn't load destinations. Check your connection and reload the page.")}</p>}
          {!loading && !error && destinationsToShow.length === 0 && (
            <p className="text-sm" style={{ color: "var(--text-muted)" }}>{t("لا توجد نتائج مطابقة.", "No matching results.")}</p>
          )}

          <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {destinationsToShow.map((landmark, index) => (
              <Reveal key={landmark.id} delayMs={(index % 4) * 90} className="flex flex-col [&>a]:flex-1">
                <DestinationCard
                  landmark={landmark}
                  temp={temps[landmark.city]}
                  favorited={favoriteIds.has(landmark.id)}
                  signedIn={signedIn}
                  onToggleFavorite={toggleFavorite}
                />
              </Reveal>
            ))}
          </div>

          {!loading && !error && landmarks.length > destinationsToShow.length && (
            <div className="mt-10 flex justify-center">
              <Link
                href="/explore"
                className="flex items-center gap-2 rounded-full border px-7 py-3 text-sm font-bold transition hover:scale-105 hover:border-[var(--brand-gold)]"
                style={{ borderColor: "var(--brand-line)", background: "var(--surface)" }}
              >
                {t("استكشف كل الوجهات", "Explore all destinations")}
                <ArrowLeft size={14} />
              </Link>
            </div>
          )}
        </div>

        {/* العب واكتشف */}
        <Reveal className="mx-auto max-w-7xl px-6 py-12 md:px-10">
          <div
            className="grid gap-8 rounded-2xl border p-8 md:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)] md:items-center md:p-10"
            style={{
              borderColor: "var(--brand-line)",
              background: "linear-gradient(135deg, var(--surface) 0%, #E4EFE8 100%)",
              boxShadow: "var(--shadow-card)",
            }}
          >
            <div>
              <span
                className="mb-4 flex h-12 w-12 items-center justify-center rounded-full"
                style={{ background: "var(--brand-green)" }}
              >
                <Gamepad2 size={22} color="var(--brand-gold-light)" />
              </span>
              <h2 className="text-2xl font-extrabold md:text-3xl">{t("العب واكتشف", "Play & Discover")}</h2>
              <p className="mt-2 max-w-md text-sm" style={{ color: "var(--text-muted)" }}>
                {t(
                  "اختبر معلوماتك عن معالم المملكة بأربع ألعاب تفاعلية، واجمع النقاط لترتفع في المستويات.",
                  "Test what you know about the Kingdom's landmarks in four interactive games, and collect points to level up."
                )}
              </p>
              <Link
                href="/games"
                className="mt-6 inline-flex items-center gap-2 rounded-full px-7 py-3 text-sm font-bold transition hover:scale-105"
                style={{ background: "var(--brand-gold)", color: "var(--brand-green-dark)" }}
              >
                {t("ابدأ اللعب", "Start playing")}
                <ArrowLeft size={14} />
              </Link>
            </div>
            <div className="grid grid-cols-2 gap-3">
              {GAME_TILES.map((game) => (
                <Link
                  key={game.title[0]}
                  href="/games"
                  className="glow-tile flex flex-col gap-2 rounded-2xl border p-4"
                  style={{ borderColor: "var(--brand-line)", background: "var(--surface)" }}
                >
                  <game.icon size={22} color="var(--brand-gold-light)" />
                  <span className="text-sm font-extrabold">{t(...game.title)}</span>
                  <span className="text-xs" style={{ color: "var(--text-muted)" }}>{t(...game.subtitle)}</span>
                </Link>
              ))}
            </div>
          </div>
        </Reveal>

        {/* استكشف السعودية على الخريطة */}
        <Reveal className="mx-auto max-w-7xl px-6 py-12 md:px-10">
          {/* The map gets the wider column and no filter list here — with
              both side panels in half the page width it was left a sliver. */}
          <div className="grid gap-8 md:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)] md:items-center">
            <div className="order-2 min-w-0 md:order-1">
              <MapExplorer landmarks={landmarks} height={380} showFilters={false} scrollZoom={false} />
            </div>
            <div className="order-1 text-center md:order-2 md:text-start">
              <h2 className="text-2xl font-extrabold md:text-3xl">{t("استكشف السعودية على الخريطة", "Explore Saudi Arabia on the map")}</h2>
              <p className="mt-2 mb-6 text-sm" style={{ color: "var(--text-muted)" }}>
                {t("اكتشف مواقع المعالم السياحية في مختلف مناطق المملكة.", "Find tourist landmarks across the regions of the Kingdom.")}
              </p>
              <Link
                href="/map"
                className="inline-flex items-center gap-2 rounded-full px-6 py-2.5 text-sm font-bold transition hover:scale-105"
                style={{ background: "var(--brand-gold)", color: "var(--brand-green-dark)" }}
              >
                {t("استكشف الخريطة", "Open the map")}
              </Link>
            </div>
          </div>
        </Reveal>

        {/* AI teaser */}
        <Reveal className="mx-auto max-w-7xl px-6 py-12 md:px-10">
          <div className="relative overflow-hidden rounded-2xl">
            <Image src="/landmarks/madain-saleh.png" alt="" fill sizes="(max-width: 1280px) 100vw, 1280px" className="object-cover" />
            <div
              className="absolute inset-0"
              style={{ background: "linear-gradient(120deg, rgba(5,16,12,0.95) 30%, rgba(5,16,12,0.55) 100%)" }}
            />
            <div className="relative grid gap-8 p-8 md:grid-cols-2 md:p-12">
              <div>
                <span
                  className="mb-4 flex h-12 w-12 items-center justify-center rounded-full"
                  style={{ background: "rgba(241,237,225,0.15)" }}
                >
                  <Sparkles size={22} color="var(--gold-on-dark)" />
                </span>
                <h2 className="text-2xl font-extrabold text-white md:text-3xl">{t("لست متأكدًا إلى أين تذهب؟", "Not sure where to go?")}</h2>
                <p className="mt-2 max-w-md text-white/75">
                  {t("دع المساعد الذكي يساعدك في اكتشاف وجهتك القادمة.", "Let the AI assistant help you find your next destination.")}
                </p>
                <Link
                  href="/assistant"
                  className="mt-6 inline-flex rounded-full px-7 py-3 text-sm font-bold transition hover:scale-105"
                  style={{ background: "var(--brand-gold)", color: "var(--brand-green-dark)" }}
                >
                  {t("اسأل المساعد الذكي", "Ask the AI assistant")}
                </Link>
              </div>
              <div className="flex flex-col justify-center gap-2">
                <span className="mb-1 text-xs font-semibold text-white/60">{t("بعض الأسئلة المقترحة:", "Some suggested questions:")}</span>
                {AI_SUGGESTIONS.map((pair) => t(...pair)).map((prompt) => (
                  <Link
                    key={prompt}
                    href={`/assistant?q=${encodeURIComponent(prompt)}`}
                    className="flex items-center justify-between gap-2 rounded-xl px-4 py-3 text-sm text-white/90 transition hover:-translate-x-1 hover:brightness-150"
                    style={{ background: "rgba(241,237,225,0.08)", border: "1px solid rgba(241,237,225,0.15)" }}
                  >
                    {prompt}
                    <ArrowLeft size={14} />
                  </Link>
                ))}
              </div>
            </div>
          </div>
        </Reveal>

        {/* وجهاتي المحفوظة — للمستخدمين المسجّلين فقط */}
        {signedIn && favoriteLandmarks.length > 0 && (
          <div className="mx-auto max-w-7xl px-6 pb-12 md:px-10">
            <h2 className="mb-6 text-2xl font-extrabold md:text-3xl">{t("وجهاتي المحفوظة", "My saved destinations")}</h2>
            <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
              {favoriteLandmarks.map((landmark) => (
                <DestinationCard
                  key={landmark.id}
                  landmark={landmark}
                  temp={temps[landmark.city]}
                  favorited
                  signedIn={signedIn}
                  onToggleFavorite={toggleFavorite}
                />
              ))}
            </div>
          </div>
        )}
      </main>
    </>
  );
}
