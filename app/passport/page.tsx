"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Lock, Pencil } from "lucide-react";
import { Navbar } from "@/lib/components/Navbar";
import { PassportStamp } from "@/lib/components/PassportStamp";
import { PassportBook } from "@/lib/components/PassportBook";
import { getLandmarks } from "@/lib/landmarks";
import { Landmark } from "@/lib/types";
import { CATEGORY_PIN_COLOR } from "@/lib/categories";
import { levelFor, useGamePoints } from "@/lib/games";
import { useLang } from "@/lib/i18n";
import { localizeLandmarks } from "@/lib/landmark-i18n";
import { AVATARS, PassportProfile, savePassportProfile, Stamp, usePassport, usePassportProfile } from "@/lib/passport";

interface Badge {
  emoji: string;
  title: [string, string];
  how: [string, string];
  earned: (stamped: Landmark[], stamps: Stamp[]) => boolean;
}

const regionsOf = (stamped: Landmark[]) => new Set(stamped.map((l) => l.region)).size;
const countOf = (stamped: Landmark[], test: (l: Landmark) => boolean) => stamped.filter(test).length;

const BADGES: Badge[] = [
  { emoji: "🎒", title: ["أول ختم", "First stamp"], how: ["اختم أول معلم زرته", "Stamp your first visit"], earned: (s) => s.length >= 1 },
  { emoji: "🧭", title: ["مستكشف", "Explorer"], how: ["اجمع 5 أختام", "Collect 5 stamps"], earned: (s) => s.length >= 5 },
  { emoji: "🐪", title: ["رحّالة", "Wanderer"], how: ["اجمع 15 ختمًا", "Collect 15 stamps"], earned: (s) => s.length >= 15 },
  { emoji: "👑", title: ["سفير السياحة", "Ambassador"], how: ["اجمع 30 ختمًا", "Collect 30 stamps"], earned: (s) => s.length >= 30 },
  { emoji: "🗺️", title: ["جامع المناطق", "Region collector"], how: ["أختام من 5 مناطق", "Stamps from 5 regions"], earned: (s) => regionsOf(s) >= 5 },
  {
    emoji: "🏛️",
    title: ["عاشق التاريخ", "History lover"],
    how: ["5 معالم تاريخية أو أثرية", "5 historical sites"],
    earned: (s) => countOf(s, (l) => l.category === "historical" || l.category === "archaeological") >= 5,
  },
  { emoji: "🏔️", title: ["ابن الطبيعة", "Nature lover"], how: ["3 معالم طبيعية", "3 natural landmarks"], earned: (s) => countOf(s, (l) => l.category === "natural") >= 3 },
  { emoji: "🏖️", title: ["ابن البحر", "Sea lover"], how: ["معلمان بحريان", "2 beach landmarks"], earned: (s) => countOf(s, (l) => l.category === "beaches") >= 2 },
  { emoji: "🕌", title: ["رحلة روحانية", "Spiritual journey"], how: ["3 مواقع دينية", "3 religious sites"], earned: (s) => countOf(s, (l) => Boolean(l.tags?.includes("religious"))) >= 3 },
  { emoji: "📍", title: ["زائر موثّق", "Verified visitor"], how: ["ختم وأنت عند المعلم", "Stamp while at a landmark"], earned: (_, stamps) => stamps.some((s) => s.verified) },
];

// Stamps (and empty slots) on one passport page.
const STAMPS_PER_PAGE = 9;
// Empty slots shown on a region page as places still to visit.
const SUGGESTED_SLOTS = 6;

function formatDate(ms: number, lang: string, month: "short" | "long" = "short") {
  return new Date(ms).toLocaleDateString(lang === "en" ? "en-GB" : "ar-SA-u-nu-latn-ca-gregory", { day: "numeric", month, year: "numeric" });
}

// The two machine-readable lines at the foot of a passport's data page.
function mrz(profile: PassportProfile, stamps: number): [string, string] {
  const latin = profile.name.toUpperCase().replace(/[^A-Z ]/g, "").trim().replace(/\s+/g, "<") || "SMART<EXPLORER";
  const line1 = `P<SAU${latin}<<`.padEnd(44, "<").slice(0, 44);
  const issued = new Date(profile.issuedAt);
  const yymmdd = `${String(issued.getFullYear()).slice(2)}${String(issued.getMonth() + 1).padStart(2, "0")}${String(issued.getDate()).padStart(2, "0")}`;
  const line2 = `${profile.number}<SAU${yymmdd}<${String(stamps).padStart(3, "0")}STAMPS`.padEnd(44, "<").slice(0, 44);
  return [line1, line2];
}

// The look shared by every inside page: cream security paper with a fine
// pattern, a running head, and a page number.
function Paper({ children, number, title }: { children: React.ReactNode; number?: number; title?: string }) {
  return (
    <div
      className="relative flex h-full flex-col px-6 pb-4 pt-5"
      style={{
        background:
          "radial-gradient(circle at 50% 45%, rgba(11,93,72,0.06) 0 22%, transparent 23%), repeating-radial-gradient(circle at 50% 45%, transparent 0 9px, rgba(11,93,72,0.045) 9px 10px), linear-gradient(180deg, #FBF8F1, #F3EDDF)",
        color: "#1B2621",
      }}
    >
      <div className="mb-3 flex items-center justify-between text-[0.6rem] font-bold tracking-widest" style={{ color: "#7A8A80" }}>
        <span>جواز السائح الذكي</span>
        <span dir="ltr">SMART TOURIST PASSPORT</span>
      </div>
      {title && <h3 className="mb-3 text-center text-base font-black" style={{ color: "#0B5D48" }}>{title}</h3>}
      <div className="min-h-0 flex-1">{children}</div>
      {number !== undefined && (
        <div className="mt-2 text-center text-[0.65rem] font-bold" style={{ color: "#9AA79F" }}>
          {number}
        </div>
      )}
    </div>
  );
}

function Cover() {
  return (
    <div
      className="relative flex h-full flex-col items-center justify-between px-8 py-10 text-center"
      style={{
        // Grained green leather.
        background:
          "radial-gradient(circle at 30% 20%, rgba(255,255,255,0.08), transparent 45%), repeating-linear-gradient(45deg, rgba(0,0,0,0.035) 0 2px, transparent 2px 5px), linear-gradient(160deg, #0E5A45 0%, #0A4536 55%, #062D23 100%)",
        color: "#E4C892",
        boxShadow: "inset 0 0 0 2px rgba(228,200,146,0.25), inset 0 0 40px rgba(0,0,0,0.35)",
      }}
    >
      <div>
        <p className="text-lg font-black tracking-wide">المملكة العربية السعودية</p>
        <p className="mt-1 text-[0.7rem] font-bold tracking-[0.3em]" dir="ltr">KINGDOM OF SAUDI ARABIA</p>
      </div>

      {/* the emblem: a palm over crossed swords, in gold */}
      <div className="flex h-36 w-36 items-center justify-center rounded-full" style={{ border: "2px solid rgba(228,200,146,0.6)" }}>
        <svg viewBox="0 0 100 100" width="96" height="96" fill="none" stroke="#E4C892" strokeWidth="2.4" strokeLinecap="round" aria-hidden>
          <path d="M50 70 V30" />
          <path d="M50 32 C40 22 28 22 20 28 M50 32 C60 22 72 22 80 28 M50 34 C42 30 32 32 26 40 M50 34 C58 30 68 32 74 40 M50 30 C46 20 40 14 34 12 M50 30 C54 20 60 14 66 12" />
          <path d="M22 86 L74 58 M78 86 L26 58" strokeWidth="3" />
          <path d="M70 56 l8 -4 M30 56 l-8 -4" />
        </svg>
      </div>

      <div>
        <p className="text-2xl font-black">جواز السائح الذكي</p>
        <p className="mt-1 text-xs font-bold tracking-[0.3em]" dir="ltr">SMART TOURIST PASSPORT</p>
        {/* the e-passport chip symbol */}
        <svg className="mx-auto mt-5" viewBox="0 0 40 26" width="40" height="26" fill="none" stroke="#E4C892" strokeWidth="1.8" aria-hidden>
          <rect x="1" y="1" width="38" height="24" rx="3" />
          <circle cx="20" cy="13" r="6" />
          <path d="M1 13 H14 M26 13 H39" />
        </svg>
      </div>
    </div>
  );
}

function DataPage({ profile, stamps, level }: { profile: PassportProfile; stamps: Stamp[]; level: number }) {
  const { lang, t } = useLang();
  const [picking, setPicking] = useState(false);
  const [lineA, lineB] = mrz(profile, stamps.length);
  const fields: [string, string][] = [
    [t("رقم الجواز / Passport No.", "Passport No."), profile.number],
    [t("الجنسية / Nationality", "Nationality"), t("مستكشف سعودي", "Saudi explorer")],
    [t("تاريخ الإصدار / Date of issue", "Date of issue"), formatDate(profile.issuedAt, lang)],
    [t("المستوى / Level", "Level"), String(level)],
    [t("الأختام / Stamps", "Stamps"), `${stamps.length}${stamps.some((s) => s.verified) ? ` · 📍 ${stamps.filter((s) => s.verified).length}` : ""}`],
  ];

  return (
    <Paper>
      <p className="mb-3 text-center text-sm font-black" style={{ color: "#0B5D48" }}>
        {t("جواز سفر · PASSPORT", "PASSPORT · جواز سفر")}
      </p>
      <div className="flex gap-4" data-no-turn>
        {/* the photo */}
        <div className="relative shrink-0">
          <button
            onClick={() => setPicking((p) => !p)}
            className="flex h-32 w-24 items-center justify-center rounded-lg text-6xl transition hover:brightness-95"
            style={{ background: "linear-gradient(180deg, #DDE9F2, #C5D7E6)", border: "1px solid #B8C6D2" }}
            aria-label={t("تغيير الصورة", "Change photo")}
          >
            {profile.avatar}
          </button>
          <span className="pointer-events-none absolute inset-x-0 -bottom-2 mx-auto w-fit rounded-full px-2 py-0.5 text-[0.6rem] font-bold text-white" style={{ background: "#0B5D48" }}>
            {t("تغيير", "Change")}
          </span>
          {picking && (
            <div className="pop-in absolute start-0 top-full z-10 mt-3 grid w-56 grid-cols-4 gap-1 rounded-2xl border p-2 shadow-xl" style={{ background: "white", borderColor: "#E6DDCB" }}>
              {AVATARS.map((a) => (
                <button
                  key={a}
                  onClick={() => {
                    savePassportProfile({ avatar: a });
                    setPicking(false);
                  }}
                  className="rounded-xl p-1.5 text-2xl transition hover:scale-125"
                  style={{ background: a === profile.avatar ? "#E4EFE8" : undefined }}
                >
                  {a}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="min-w-0 flex-1 space-y-2">
          <label className="block">
            <span className="flex items-center gap-1 text-[0.6rem] font-bold" style={{ color: "#7A8A80" }}>
              {t("الاسم / Name", "Name")}
              <Pencil size={9} />
            </span>
            <input
              value={profile.name}
              onChange={(e) => savePassportProfile({ name: e.target.value.slice(0, 28) })}
              placeholder={t("اكتب اسمك", "Your name")}
              className="w-full border-b bg-transparent py-0.5 text-sm font-black outline-none placeholder:font-semibold placeholder:text-[#B9B2A2]"
              style={{ borderColor: "#D8CDB6" }}
            />
          </label>
          {fields.map(([label, value]) => (
            <div key={label}>
              <span className="block text-[0.6rem] font-bold" style={{ color: "#7A8A80" }}>{label}</span>
              <span className="text-[0.8rem] font-extrabold">{value}</span>
            </div>
          ))}
        </div>
      </div>

      <div className="absolute inset-x-4 bottom-4 rounded-md px-2 py-1.5 font-mono text-[0.62rem] leading-5 tracking-[0.12em]" dir="ltr" style={{ background: "rgba(255,255,255,0.6)", color: "#3A4741" }}>
        <div className="overflow-hidden whitespace-nowrap">{lineA}</div>
        <div className="overflow-hidden whitespace-nowrap">{lineB}</div>
      </div>
    </Paper>
  );
}

function StampsPage({
  title,
  number,
  items,
  stampById,
}: {
  title: string;
  number: number;
  items: Landmark[];
  stampById: Map<string, Stamp>;
}) {
  const { lang } = useLang();
  return (
    <Paper title={title} number={number}>
      <div className="grid grid-cols-3 place-items-center gap-y-3">
        {items.map((l, index) => {
          const stamp = stampById.get(l.id);
          return (
            <Link
              key={l.id}
              href={`/landmarks/${l.id}`}
              title={l.name}
              data-no-turn
              className="relative transition hover:scale-110"
              style={{ transform: stamp ? `rotate(${((index * 37 + l.id.length * 11) % 30) - 15}deg)` : undefined }}
            >
              <PassportStamp
                name={l.name}
                city={l.city}
                category={l.category}
                date={stamp ? formatDate(stamp.at, lang) : undefined}
                color={CATEGORY_PIN_COLOR[l.category]}
                size={92}
                faded={!stamp}
              />
              {stamp?.verified && (
                <span className="absolute -end-1 -top-1 flex h-6 w-6 items-center justify-center rounded-full bg-white text-xs shadow">📍</span>
              )}
            </Link>
          );
        })}
      </div>
    </Paper>
  );
}

function BadgesPage({ badges, stamped, stamps, number }: { badges: Badge[]; stamped: Landmark[]; stamps: Stamp[]; number: number }) {
  const { t } = useLang();
  return (
    <Paper title={t("الأوسمة", "Badges")} number={number}>
      <div className="grid grid-cols-2 gap-2">
        {badges.map((badge) => {
          const got = badge.earned(stamped, stamps);
          return (
            <div
              key={badge.emoji}
              className="flex items-center gap-2 rounded-xl border px-2 py-1.5"
              style={{ borderColor: got ? "#C79A45" : "#E6DDCB", background: got ? "#FFF6E0" : "rgba(255,255,255,0.5)" }}
            >
              <span className={`relative text-2xl ${got ? "" : "opacity-30 grayscale"}`}>
                {badge.emoji}
                {!got && <Lock size={10} className="absolute -bottom-0.5 -end-1" style={{ color: "#7A8A80" }} />}
              </span>
              <span className="min-w-0">
                <span className="block text-[0.72rem] font-extrabold leading-tight">{t(...badge.title)}</span>
                <span className="block text-[0.6rem] leading-tight" style={{ color: "#7A8A80" }}>{t(...badge.how)}</span>
              </span>
            </div>
          );
        })}
      </div>
    </Paper>
  );
}

function EndPage({ number }: { number: number }) {
  const { t } = useLang();
  return (
    <Paper number={number}>
      <div className="flex h-full flex-col items-center justify-center text-center">
        <span className="text-5xl">🇸🇦</span>
        <p className="mt-4 text-base font-black" style={{ color: "#0B5D48" }}>{t("رحلتك ما خلصت!", "Your journey isn't over!")}</p>
        <p className="mt-2 max-w-[15rem] text-xs leading-6" style={{ color: "#5E6A64" }}>
          {t("كل معلم تزوره يضيف ختمًا جديدًا لجوازك. المملكة تنتظرك.", "Every landmark you visit adds a new stamp. The Kingdom is waiting.")}
        </p>
        <Link href="/explore" data-no-turn className="mt-5 rounded-full px-5 py-2 text-xs font-bold text-white" style={{ background: "#0B5D48" }}>
          {t("اكتشف وجهتك القادمة", "Find your next destination")}
        </Link>
      </div>
    </Paper>
  );
}

export default function PassportPage() {
  const { lang, t } = useLang();
  const [fetched, setLandmarks] = useState<Landmark[]>([]);
  const landmarks = useMemo(() => localizeLandmarks(fetched, lang), [fetched, lang]);
  const [loading, setLoading] = useState(true);
  const stamps = usePassport();
  const profile = usePassportProfile();
  const points = useGamePoints();

  useEffect(() => {
    getLandmarks()
      .then(setLandmarks)
      .finally(() => setLoading(false));
  }, []);

  // Issues the passport (its number and date) on the first visit here.
  useEffect(() => {
    if (!profile) savePassportProfile({});
  }, [profile]);

  const stampById = useMemo(() => new Map(stamps.map((s) => [s.id, s])), [stamps]);
  const stamped = useMemo(() => landmarks.filter((l) => stampById.has(l.id)), [landmarks, stampById]);

  // Each region gets a page (more if it has many stamps): its stamps in the
  // order they were given, then a few empty slots for places still to visit.
  // Regions with stamps come first.
  const regionPages = useMemo(() => {
    const groups = [...Map.groupBy(landmarks, (l) => l.region).entries()].map(([region, items]) => {
      const done = items.filter((l) => stampById.has(l.id)).sort((a, b) => stampById.get(a.id)!.at - stampById.get(b.id)!.at);
      const todo = items.filter((l) => !stampById.has(l.id)).slice(0, SUGGESTED_SLOTS);
      return { region, done, slots: [...done, ...todo] };
    });
    groups.sort((a, b) => b.done.length - a.done.length || a.region.localeCompare(b.region, "ar"));
    return groups.flatMap(({ region, slots }) => {
      const pages = [];
      for (let i = 0; i < Math.max(slots.length, 1); i += STAMPS_PER_PAGE) pages.push({ region, items: slots.slice(i, i + STAMPS_PER_PAGE) });
      return pages;
    });
  }, [landmarks, stampById]);

  const total = landmarks.length;
  const percent = total ? Math.round((stamped.length / total) * 100) : 0;
  const earned = BADGES.filter((b) => b.earned(stamped, stamps)).length;

  const pages: React.ReactNode[] = profile
    ? [
        <DataPage key="data" profile={profile} stamps={stamps} level={levelFor(points)} />,
        <BadgesPage key="badges" badges={BADGES} stamped={stamped} stamps={stamps} number={2} />,
        ...regionPages.map((p, i) => <StampsPage key={`${p.region}-${i}`} title={p.region} items={p.items} stampById={stampById} number={i + 3} />),
      ]
    : [];
  if (pages.length) pages.push(<EndPage key="end" number={pages.length + 1} />);

  return (
    <>
      <Navbar />
      <main className="w-full flex-1 overflow-x-hidden" style={{ background: "var(--background)" }}>
        <div className="mx-auto max-w-6xl px-4 py-10 md:px-10">
          <div className="mb-8 text-center">
            <h1 className="text-3xl font-black md:text-4xl">{t("جوازي الرقمي 🛂", "My digital passport 🛂")}</h1>
            <p className="mx-auto mt-2 max-w-xl text-sm leading-7" style={{ color: "var(--text-muted)" }}>
              {t(
                "كل معلم تزوره يُختم هنا. في صفحة أي معلم اضغط «زرته! اختم جوازي»، وإذا كنت عنده فعلًا يصير الختم موثّقًا 📍. افتح الجواز وقلّب صفحاته.",
                "Every landmark you visit gets stamped here. On a landmark's page press “I visited! Stamp my passport” — if you're really there, it's verified 📍. Open the passport and turn its pages."
              )}
            </p>
            <div className="mx-auto mt-5 flex max-w-md flex-wrap justify-center gap-2 text-xs font-bold">
              {[
                `🛂 ${stamped.length} ${t("ختم", "stamps")}`,
                `🏅 ${earned}/${BADGES.length} ${t("وسام", "badges")}`,
                `⭐ ${t("المستوى", "Level")} ${levelFor(points)}`,
                loading ? "…" : `🗺️ ${percent}% ${t("من المملكة", "of the Kingdom")}`,
              ].map((chip) => (
                <span key={chip} className="rounded-full border px-3 py-1.5" style={{ borderColor: "var(--brand-line)", background: "var(--surface)" }}>
                  {chip}
                </span>
              ))}
            </div>
          </div>

          {loading || !profile ? (
            <p className="text-center text-sm" style={{ color: "var(--text-muted)" }}>{t("جارٍ تجهيز جوازك...", "Preparing your passport...")}</p>
          ) : (
            <div style={{ filter: "drop-shadow(0 30px 40px rgba(27,38,33,0.28))" }}>
              <PassportBook cover={<Cover />} pages={pages} />
            </div>
          )}
        </div>
      </main>
    </>
  );
}
