import { NextRequest, NextResponse } from "next/server";
import { AgeGroup, ChatSource, ChatStreamEvent, Lang, Landmark, LandmarkContext } from "@/lib/types";
import { afterLastCjk, askQwen, askQwenStream, ChatMessage, RETRY_TEMPERATURES, webSourceChars, withoutCjkAside } from "@/lib/services/aiService";
import { getLandmarks } from "@/lib/landmarks";
import { arabicName, findRelevantLandmarks, landmarksMentionedIn, placeAskedAbout } from "@/lib/landmarkSearch";
import { CITY_EN, REGION_EN, localizeLandmarks } from "@/lib/landmark-i18n";
import { articleByTitle, landmarkArticle, searchTitles, WebSource } from "@/lib/wikipedia";
import { getEvents, isUpcoming } from "@/lib/events";

const AGE_STYLE: Record<AgeGroup, string> = {
  child: "Explain things in very simple words suitable for a 6-9 year old child, with short sentences and no complex terms.",
  teen: "Explain things in an engaging way suitable for a 13-17 year old teenager, connecting facts to interesting stories.",
  adult: "Explain things precisely and informatively, suitable for an adult, in a helpful and professional register.",
};

// Earlier turns sent back to the model. Enough to follow a conversation
// without letting a long chat crowd the landmark facts out of the small
// model's context window.
const MAX_HISTORY_TURNS = 6;
const MAX_HISTORY_CHARS = 600;

// A refusal marker the model was once asked for when the record didn't
// answer the question. It now answers from its own knowledge instead (see
// GENERAL_MARKER), but a stray marker, or a refusal in its own words, is
// still turned into NO_DETAILS rather than shown bare.
const NOT_COVERED_PATTERN = /NO[_\s-]?DETAILS\.?/i;
// The model's own wording of "the information doesn't say".
const REFUSAL_PATTERN =
  /(لا|ليس)\s+(يوجد|توجد|تتوفر|يتوفر|تذكر|يذكر|تحتوي|هناك)[^.]{0,40}(معلومات|المعلومات|الحقائق|المصادر|تفاصيل)|not (mentioned|stated|provided|covered)|no (information|details) (about|on)|(information|facts|sources) (do|does) not/i;

// What the model puts first when its answer comes from its own knowledge
// rather than the facts and web sources handed to it. It's removed from the
// text, and the visitor is told instead (see `general` in the done event).
const GENERAL_MARKER = "[GENERAL]";
// At the very start of a reply (the brackets sometimes go missing), and
// anywhere else in it.
const GENERAL_AT_START = /^\s*\[?\s*GENERAL\s*\]?\s*:?\s*/;
const GENERAL_ANYWHERE = /\[GENERAL\]\s*:?\s*/g;

const NO_DETAILS: Record<Lang, string> = {
  ar: "لا تتوفر في المنصة تفاصيل موثّقة عن هذه النقطة حتى الآن.",
  en: "The platform has no confirmed details on that point yet.",
};

const UNAVAILABLE_MESSAGE: Record<Lang, string> = {
  ar: "تعذّر الوصول إلى المساعد الذكي حالياً. حاول مرة أخرى بعد قليل.",
  en: "The AI assistant can't be reached right now. Please try again shortly.",
};

interface ChatTurn {
  role: "user" | "assistant";
  content: string;
}


// The small local model reliably garbles numbers/names pulled from a
// flowing Arabic prose paragraph (e.g. reads "302 meters" as "302
// months"), but gets them right from short labeled facts — so keyFacts
// go in alongside as the reference for figures. The prose stays the source
// of Arabic wording: translating the English labels on its own, the model
// turns "Nabataean" into "نباتية" and leaves "balconies" untranslated.
// City and category are spelled out as labels for the same reason as the
// numbers: left to infer them, the model moves landmarks between cities.
function describeLandmark(landmark: LandmarkContext, lang: Lang): string {
  const labels = [
    `Name: ${lang === "en" ? landmark.name : arabicName(landmark.name)}`,
    landmark.city && `City: ${landmark.city}`,
    landmark.region && `Region: ${landmark.region}`,
    landmark.category && `Category: ${landmark.category}`,
    landmark.tags?.length && `Tags: ${landmark.tags.join(", ")}`,
  ].filter(Boolean);
  const figures = landmark.keyFacts ? `\n  Exact figures: ${landmark.keyFacts}` : "";
  return `- ${labels.join(" | ")}\n  Facts: ${landmark.facts}${figures}`;
}

// Left to notice it from the "City" labels alone, the 7B model goes along
// with the visitor: asked whether Kingdom Tower is in Jeddah it answered
// "yes", and asked about beaches after a conversation about Jeddah it wrote
// "in Jeddah you can visit the Red Sea beach in Umluj". So when landmarks
// handed over are not in the place being asked about, that is stated outright.
function placeNote(relevant: Landmark[], outside: Set<string>, place: string | null, lang: Lang): string {
  if (!place || !outside.size) return "";
  const nameOf = (l: Landmark) => (lang === "en" ? l.name : arabicName(l.name));
  if (outside.size === relevant.length) {
    return (
      `Note: the visitor is asking about ${place}, and none of these landmarks is in ${place}. ` +
      `Your first sentence must say that the app has no place of that kind in ${place} yet. ` +
      `Only then offer the listed landmarks as alternatives elsewhere, naming the city each one is really in. Never write that they are in ${place}.\n\n`
    );
  }
  // A landmark filed under a neighbouring city but named after the place
  // (الدرعية, under الرياض) is what the visitor means, not a mistake.
  const elsewhere = relevant.filter((l) => outside.has(l.id) && !l.name.includes(place));
  if (!elsewhere.length) return "";
  return (
    `Note: ${elsewhere.map((l) => `${nameOf(l)} is in ${l.city}, not in ${place}`).join("; ")}. ` +
    `If the visitor's question assumes otherwise, tell them plainly that this is not correct and give the real city.\n\n`
  );
}

// Instructions are written in English on purpose: the local quantized Qwen
// model follows English instructions far more reliably and stays on-topic,
// while still producing fluent Arabic output when explicitly told to.
// Deliberately says nothing about how to write digits: an instruction like
// "write numbers as 0-9" made the model stop mid-answer to reason about
// digits in Chinese in over half of test runs, versus about one in eight
// without it.
function buildSystemPrompt(ageGroup: AgeGroup, singleLandmark: boolean, lang: Lang): string {
  // In English the facts handed over are already in English, so there is no
  // Arabic wording to protect — only the numbers.
  const language =
    lang === "en"
      ? `Some landmarks also have an "Exact figures" line: use it to get numbers and dates exactly right. ` +
        `Write ONLY in English — do not include any Chinese, Arabic, or other language words anywhere in your answer.`
      : `Some landmarks also have an "Exact figures" line: use it only to get numbers and dates exactly right, and take all Arabic names and terms from "Facts" rather than translating that line yourself. ` +
        `Write ONLY in Modern Standard Arabic (فصحى) — do not include any Chinese, English, or other language words anywhere in your answer.`;

  const scope = singleLandmark
    ? `The visitor is reading the page of one landmark, given under "Landmarks" in their message. Answer about that landmark only.`
    : `Each visitor message comes with a "Landmarks" list — the app's own records relevant to the question. ` +
      `Mention ONLY landmarks from that list, with their names written exactly as listed, and never place a landmark in a city other than its "City". ` +
      `When recommending, pick at most 4 landmarks that best fit the question and give each one or two sentences drawn from its facts. ` +
      `For a trip plan, arrange only the listed landmarks into days. ` +
      `If none of the listed landmarks fits what was asked (a city or kind of place that isn't there), say the app has no record of that yet, then offer the closest listed ones. ` +
      `If the visitor's question assumes something the records contradict (such as a landmark being in a different city), do not agree: say plainly that it is not correct and give what the record says.`;

  return (
    `You are the assistant of "Smart Tourism", a guide to travel and landmarks in Saudi Arabia. ${scope} ` +
    `A message may also come with "Web sources": Wikipedia articles fetched for the question. ` +
    `The landmark facts and web sources are verified, so use them first, and never contradict them. Do not write links or mention where the information came from — the sources are shown under your answer. ` +
    // A guide that only ever says "no information" is no help; but the
    // visitor should know which answers rest on verified sources.
    `When the facts and web sources don't answer the question, answer it anyway from your own knowledge, like a knowledgeable and helpful guide — and in that case begin your reply with exactly ${GENERAL_MARKER} (it is removed before the visitor sees it, and they are told the answer is from general knowledge). ` +
    `You may answer any question the visitor asks, including ones that aren't about tourism, briefly and helpfully. ` +
    // Told a mosque was "not in the list of landmarks", visitors read it as
    // the app not having it — when the list is only what matched the words.
    `The landmarks handed to you are only a few chosen for this question; the app has hundreds more. Never tell the visitor that something is not listed, not in the app, or not in the records, and never begin with "there is not enough information" — just answer. ` +
    `Speak as a guide talking to the visitor: never mention "the list", "the records", "the facts", "the sources" or "the information provided" in your answer. ` +
    `Read questions the way a visitor means them (for a mountain, "the longest" means the highest). ` +
    // Asked a Sky Bridge ticket price, it answered "free" — wrong, and the
    // kind of thing a visitor acts on.
    `Never state a price, a fee, that something is free, ticket details, opening hours or phone numbers, from any source: they change often. Say you don't have up-to-date prices or times and advise checking the landmark's official website or ticketing page. ` +
    (singleLandmark
      ? `A question about the landmark's importance or what makes it special is answered from what it is known for — when it was built or opened, its role, what makes it stand out — even for a modern landmark. `
      : "") +
    `Do not state a superlative (e.g. "the tallest", "the largest", "the oldest", "the first") unless you are sure of it — superlatives go out of date and are a common way to get facts wrong. ` +
    `${AGE_STYLE[ageGroup]} Keep the answer short and focused. Write plain text with no markdown symbols such as ** or #. ` +
    language
  );
}

// For a general question that names none of the platform's landmarks, Qwen
// decides what to look up: a short Wikipedia search, or nothing when the
// platform's records are all the question needs (recommendations, a trip
// plan). Searching the visitor's whole sentence finds poor matches.
async function webSearchQuery(question: string, previous: string | undefined, lang: Lang, signal: AbortSignal): Promise<string | null> {
  const prompt =
    `A visitor to a Saudi Arabia tourism app asked: "${question}"` +
    (previous ? ` (their previous question was: "${previous}")` : "") +
    `\nIf answering needs general knowledge (history, a place, a person, an event, culture, food, customs), reply with a short Wikipedia search query of 2 to 5 words in ${lang === "en" ? "English" : "Arabic"} and nothing else (not the word "Wikipedia" itself). ` +
    `If the visitor only wants recommendations, places to visit, or a trip plan, reply with exactly NONE.`;
  try {
    const { content } = await askQwen([{ role: "user", content: prompt }], { temperature: 0, maxTokens: 30, signal });
    // Asked for a "Wikipedia search", Qwen still sometimes adds the word
    // (misspelled, too: "ويكيبديا"), and the search then finds articles
    // about anything but the question.
    const query = withoutCjkAside(content)
      ?.split("\n")[0]
      .replace(/["'«»]/g, "")
      .replace(/ويكيب[ي]?ديا|wikipedia/gi, "")
      .trim();
    return query && !/^NONE\b/i.test(query) && query.length <= 60 ? query : null;
  } catch {
    return null;
  }
}

// The Wikipedia text handed to the model alongside the platform's records:
// the article about the landmark whose page the visitor is on, or about the
// landmarks the question names, or otherwise what Qwen chose to search for.
async function findWebSources(
  question: string,
  history: ChatTurn[],
  landmarkContext: LandmarkContext | undefined,
  relevant: Landmark[],
  lang: Lang,
  signal: AbortSignal
): Promise<WebSource[]> {
  const maxChars = webSourceChars();
  if (landmarkContext?.name) {
    const article = await landmarkArticle(landmarkContext, maxChars);
    return article ? [article] : [];
  }
  const named = landmarksMentionedIn(question, relevant).slice(0, 2);
  if (named.length) {
    const articles = await Promise.all(named.map((l) => landmarkArticle(l, Math.floor(maxChars / named.length))));
    return articles.filter((a): a is WebSource => a !== null);
  }
  const previous = history.findLast((m) => m.role === "user")?.content;
  const query = await webSearchQuery(question, previous, lang, signal);
  if (!query) return [];
  // Searched two ways — Qwen's query and the visitor's own words — since
  // either can miss: "أول مسجد في الإسلام" finds "حواء في الإسلام" first,
  // "أول مسجد بني في الإسلام" finds مسجد قباء. Qwen then picks the article
  // that answers the question, if any does, so an unrelated top result is
  // never linked under the answer.
  const ownWords = question.replace(/[؟?!.]/g, "").replace(/^\s*(ما|من|متى|أين|وين|كيف|هل|ماذا|لماذا|وش|ايش|إيش)\s+(هو|هي)?\s*/u, "").trim();
  const titles = [...new Set([...(await searchTitles(query, lang)), ...(ownWords ? await searchTitles(ownWords, lang) : [])])].slice(0, 7);
  const chosen = await pickArticle(question, titles, signal);
  if (!chosen) return [];
  const article = await articleByTitle(chosen, lang, maxChars);
  return article ? [article] : [];
}

// Which of the search results answers the question: one title from the
// list, or null when none does.
async function pickArticle(question: string, titles: string[], signal: AbortSignal): Promise<string | null> {
  if (!titles.length) return null;
  const prompt =
    `A visitor asked: "${question}"\nThese Wikipedia articles were found:\n${titles.map((t) => `- ${t}`).join("\n")}\n` +
    `Which ONE of them would answer the question? Reply with its exact title as listed and nothing else, or NONE if none of them is about what was asked.`;
  try {
    const { content } = await askQwen([{ role: "user", content: prompt }], { temperature: 0, maxTokens: 40, signal });
    const answer = (withoutCjkAside(content) ?? "").split("\n")[0].replace(/^[-\s"«]+|["»\s.]+$/g, "").trim();
    return titles.find((t) => t === answer) ?? titles.find((t) => answer && answer.includes(t)) ?? null;
  } catch {
    return null;
  }
}

// A question about what's on: the upcoming events added from the admin page
// are handed over, so the answer can name them with their dates.
const ASKS_ABOUT_EVENTS = /فعالي|مهرجان|موسم|حفل|معرض|event|festival|season|concert|exhibition/i;
const MAX_EVENTS = 8;

async function eventsBlock(question: string, history: ChatTurn[]): Promise<string> {
  const previous = history.findLast((m) => m.role === "user")?.content ?? "";
  if (!ASKS_ABOUT_EVENTS.test(question) && !ASKS_ABOUT_EVENTS.test(previous)) return "";
  try {
    const events = (await getEvents()).filter(isUpcoming).slice(0, MAX_EVENTS);
    if (!events.length) return "Events: the app has no upcoming events listed right now.\n\n";
    const lines = events.map(
      (e) => `- ${e.title} | City: ${e.city} | Dates: ${e.startDate}${e.endDate !== e.startDate ? ` to ${e.endDate}` : ""}${e.description ? ` | ${e.description}` : ""}`
    );
    return `Events (the app's list of upcoming events; mention only these, with their dates):\n${lines.join("\n")}\n\n`;
  } catch {
    // Events can't be read (e.g. Firestore rules) — answer without them.
    return "";
  }
}

// A sentence telling the visitor something isn't in the app or there isn't
// enough information — dropped if the model writes one anyway.
const NOT_LISTED_OLD = /(غير|ليس|ليست)\s+(مدرج|مدرجة|مدرجًا|مذكور|موجود|موجودة)\s*(ة|ًا)?\s*(في|ضمن)\s*(قائمة|القائمة|المنصة|السجلات|المعالم)|لا\s+(توجد|تتوفر|يوجد)\s+معلومات\s+كافية|not (listed|included) (in|on)|isn'?t (listed|included)/i;
// Also any sentence that talks about "the list / records / information
// provided" in the negative — the visitor never sees those, so to them it
// reads as the app knowing nothing.
const NOT_LISTED = new RegExp(
  `${NOT_LISTED_OLD.source}|(لا|ليس|ليست|لم|غير)[^.؟!]{0,30}(القائمة|السجلات|المعلومات\s+(المقدمة|المتوفرة|المتاحة|المعطاة)|الحقائق\s+المقدمة)|(القائمة|السجلات|المعلومات\s+(المقدمة|المتوفرة|المتاحة))[^.؟!]{0,30}(لا|ليس|لم|غير)`,
  "i"
);

function withoutNotListed(text: string): string {
  const sentences = text.split(/(?<=[.!؟?])\s+/);
  const kept = sentences.filter((s) => !NOT_LISTED.test(s));
  return kept.length && kept.length < sentences.length ? kept.join(" ") : text;
}

// The landmark cards under an answer: the landmarks it names, those handed
// to the model first, then any other on the platform (at most four).
function answerSources(reply: string, relevant: Landmark[], all: Landmark[]): ChatSource[] {
  const named = [...landmarksMentionedIn(reply, relevant), ...landmarksMentionedIn(reply, all)];
  return [...new Map(named.map((l) => [l.id, l])).values()].slice(0, 4).map(toSource);
}

function toSource({ id, name, city, category, image }: Landmark): ChatSource {
  return { id, name, city, category, image };
}

export async function POST(req: NextRequest) {
  const body = await req.json();
  const { messages, ageGroup, landmarkContext } = body as {
    messages: ChatTurn[];
    ageGroup: AgeGroup;
    lang?: Lang;
    landmarkContext?: LandmarkContext;
  };

  if (!messages?.length || !ageGroup || !AGE_STYLE[ageGroup]) {
    return NextResponse.json(
      { error: "messages and a valid ageGroup are required" },
      { status: 400 }
    );
  }

  const lang: Lang = body.lang === "en" ? "en" : "ar";
  const history = messages.slice(0, -1);
  const lastQuestion = messages[messages.length - 1].content;

  // Without a specific landmark in focus, ground the model in our real data
  // instead of letting it improvise from general knowledge — and only in
  // the few landmarks the question is about, chosen here rather than by
  // the model (see findRelevantLandmarks).
  let relevant: Landmark[] = [];
  // Every landmark, to link any the answer names (not only the few handed
  // to the model).
  let allLandmarks: Landmark[] = [];
  // The city or region being asked about, and which of the landmarks handed
  // over are somewhere else: spelled out for the model by placeNote.
  let askedPlace: string | null = null;
  let outsidePlace = new Set<string>();
  if (!landmarkContext?.name) {
    try {
      const landmarks = await getLandmarks();
      allLandmarks = landmarks;
      const previousQuestions = history.filter((m) => m.role === "user").map((m) => m.content);
      relevant = findRelevantLandmarks(landmarks, lastQuestion, {
        previousQuestions,
        previousAnswer: history.findLast((m) => m.role === "assistant")?.content,
      });
      const { city, region } = placeAskedAbout(landmarks, lastQuestion, previousQuestions);
      const place = city || region;
      if (place) {
        askedPlace = lang === "en" ? CITY_EN[place] || REGION_EN[place] || place : place;
        outsidePlace = new Set(relevant.filter((l) => (city ? l.city !== city : l.region !== region)).map((l) => l.id));
      }
    } catch {
      // Firestore unavailable — fall back to the model's general knowledge.
    }
  }
  // Looked up with the Arabic records, before they're localized.
  const web = await findWebSources(lastQuestion, history, landmarkContext, relevant, lang, req.signal);
  const eventsInfo = landmarkContext?.name ? "" : await eventsBlock(lastQuestion, history);
  const webBlock = web.length
    ? `Web sources:\n${web.map((s) => `- Wikipedia, "${s.title}": ${s.text}`).join("\n")}\n\n`
    : "";

  // Matched against the Arabic records (the search understands English
  // questions too); handed to the model, and linked under the answer, in
  // the visitor's language.
  relevant = localizeLandmarks(relevant, lang);

  const grounding: LandmarkContext[] = landmarkContext?.name ? [landmarkContext] : relevant;
  const landmarksBlock = grounding.length
    ? `Landmarks:\n${grounding.map((l) => describeLandmark(l, lang)).join("\n")}\n\n${placeNote(relevant, outsidePlace, askedPlace, lang)}`
    : "";

  const chatMessages: ChatMessage[] = [
    { role: "system", content: buildSystemPrompt(ageGroup, Boolean(landmarkContext?.name), lang) },
    ...history.slice(-MAX_HISTORY_TURNS).map((m) => ({
      role: m.role,
      content: m.content.slice(0, MAX_HISTORY_CHARS),
    })),
    { role: "user", content: `${landmarksBlock}${eventsInfo}${webBlock}Question: ${lastQuestion}` },
  ];

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (event: ChatStreamEvent) => controller.enqueue(encoder.encode(JSON.stringify(event) + "\n"));
      try {
        let reply = "";
        // The opening characters are held back until it's clear whether the
        // answer starts with a marker (GENERAL_MARKER, or a stray NO_DETAILS), so a
        // marker never reaches the page.
        let held = "";
        let holding = true;
        // The answer comes from the model's own knowledge, not the sources.
        let general = false;
        const emit = (piece: string) => {
          // Asked for plain text, the model still sometimes writes markdown
          // bold and headings, which the chat would show as raw symbols.
          const text = piece.replace(/\*\*?/g, "").replace(/(^|\n)#{1,4}\s*/g, "$1");
          reply += text;
          if (!holding) return send({ type: "delta", text });
          held += text;
          if (held.trim().length <= GENERAL_MARKER.length + 3 || NOT_COVERED_PATTERN.test(held)) return;
          holding = false;
          if (GENERAL_AT_START.test(held)) {
            general = true;
            held = held.replace(GENERAL_AT_START, "");
          }
          send({ type: "delta", text: held });
        };
        // In an Arabic answer, a word in Latin letters that the landmarks'
        // own names and descriptions don't contain is the model slipping
        // into transliteration. (Words such as "Sky Bridge" that do appear
        // in a description are fine.)
        const arabicSource = [...grounding.map((l) => `${l.name} ${l.facts}`), ...web.map((s) => s.text)].join(" ");
        const hasStrayLatin = (text: string) =>
          lang === "ar" &&
          (text.replace(NOT_COVERED_PATTERN, "").replace(GENERAL_AT_START, "").replace(GENERAL_ANYWHERE, "").match(/[A-Za-z]{3,}/g) || []).some(
            (word) => !arabicSource.includes(word)
          );
        let spare = "";
        // The same request ending in a short Arabic cue. Raising the
        // temperature alone doesn't stop the transliteration; this does
        // (0 of 6 test answers, against 4 of 6 without it). It is kept for
        // retries so that first answers stay as they were tested.
        let remind = false;
        const reminded: ChatMessage[] = chatMessages.map((message, index) =>
          index === chatMessages.length - 1
            ? { ...message, content: `${message.content}\n\nالإجابة بالعربية الفصحى فقط:` }
            : message
        );
        const startOver = () => {
          reply = "";
          held = "";
          holding = true;
          general = false;
          send({ type: "reset" });
        };

        for (const temperature of RETRY_TEMPERATURES) {
          // Qwen sometimes stops mid-answer, makes an aside in Chinese, then
          // writes the whole answer again (see hasCjk). While `inAside` the
          // pieces are dropped; the restated answer starts on the line after
          // the aside, or straight after its closing colon.
          let inAside = false;
          let asideOver = false;
          // req.signal aborts when the visitor leaves or closes the page, so
          // the model stops generating an answer nobody will read.
          const request = remind ? reminded : chatMessages;
          for await (const delta of askQwenStream(request, { temperature, maxTokens: 700, signal: req.signal })) {
            const aside = afterLastCjk(delta);
            if (aside) {
              if (!inAside) {
                // Throw away what has been shown so far.
                inAside = true;
                startOver();
              }
              asideOver = aside.last === "：" || aside.rest.includes("\n");
              continue;
            }

            let text = delta;
            if (inAside) {
              if (delta.includes("\n")) {
                asideOver = true;
                text = delta.slice(delta.lastIndexOf("\n") + 1);
              }
              if (!asideOver || !text.trim()) continue;
              inAside = false;
              text = text.trimStart();
            }
            emit(text);
          }

          if (!inAside && reply.trim()) {
            if (!hasStrayLatin(reply)) break;
            // Usable, but with a transliterated word in it ("Gaza'a Uhud"
            // for غزوة أحد): keep it in case no later attempt does better,
            // and ask again with the reminder that reliably prevents it.
            spare = reply;
            remind = true;
          }
          // No clean answer yet — ask again, with more room to vary (at the
          // same temperature the model repeats itself).
          startOver();
        }
        if (!reply && spare) {
          // Nothing of it was shown yet (startOver cleared it); it goes out
          // below, like an answer still held back.
          reply = spare;
          held = spare;
          holding = true;
        }
        if (!reply) throw new Error("model output kept drifting out of the requested language");

        // On a landmark's page a bare refusal ("لا يوجد في المعلومات ما يشير
        // إلى...") is replaced by what the record does say, as is a stray
        // NO_DETAILS marker.
        const notCovered =
          NOT_COVERED_PATTERN.test(reply) || (Boolean(landmarkContext?.name) && reply.length < 200 && REFUSAL_PATTERN.test(reply));
        if (notCovered) {
          // Say what the record does hold, then that this point isn't covered.
          const known = landmarkContext?.summary || landmarkContext?.facts || "";
          startOver();
          reply = `${known} ${NO_DETAILS[lang]}`.trim();
          send({ type: "delta", text: reply });
        } else {
          general = general || GENERAL_AT_START.test(reply) || GENERAL_ANYWHERE.test(reply);
          GENERAL_ANYWHERE.lastIndex = 0;
          const cleaned = withoutNotListed(reply.replace(GENERAL_AT_START, "").replace(GENERAL_ANYWHERE, "").trim());
          if (holding) {
            // Never released: a short answer, or the spare one.
            send({ type: "delta", text: cleaned });
          } else if (cleaned !== reply.replace(GENERAL_AT_START, "").trim()) {
            // What was shown needs correcting: the marker turned up
            // mid-answer, or a "not listed" sentence was dropped. startOver
            // clears the flag, so it's kept across it.
            const wasGeneral = general;
            startOver();
            general = wasGeneral;
            send({ type: "delta", text: cleaned });
          }
          reply = cleaned;
        }
        send({
          type: "done",
          sources: answerSources(reply, relevant, localizeLandmarks(allLandmarks, lang)),
          // Sources that didn't answer the question aren't shown as if they had.
          web: notCovered || general ? [] : web.map(({ title, url }) => ({ title, url })),
          general,
        });
      } catch (err) {
        if (!req.signal.aborted) {
          console.error("chat: model request failed", err);
          send({ type: "error", message: UNAVAILABLE_MESSAGE[lang] });
        }
      } finally {
        try {
          controller.close();
        } catch {
          // Already closed by the client disconnecting.
        }
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
    },
  });
}
