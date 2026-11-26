import { NextResponse } from "next/server";
import { DAILY_LETTERS } from "@/lib/game/constants";
import { transliterate } from "@/lib/game/transliterate";

/**
 * Answer verification that costs nothing to run.
 *
 * 1. Groq free tier (`llama-3.3-70b-versatile`, OpenAI-compatible endpoint),
 *    used when GROQ_API_KEY is set.
 * 2. Macedonian Wikipedia (mk.wikipedia.org) — article search plus the intro
 *    summary, used for whatever the LLM check could not answer: missing key,
 *    HTTP error, timeout or unparsable reply.
 *
 * `unavailable` is returned only when neither check could run at all, so the
 * client falls back to "unverified" instead of penalising a real answer.
 */
const GROQ_ENDPOINT = "https://api.groq.com/openai/v1/chat/completions";
const GROQ_MODEL = "llama-3.3-70b-versatile";
/** Budget for the LLM; the Wikipedia fallback needs room after it. */
const GROQ_TIMEOUT_MS = 3500;

const WIKI_ENDPOINT = "https://mk.wikipedia.org/w/api.php";
const WIKI_TIMEOUT_MS = 3000;
/** Wikimedia expects a descriptive User-Agent. */
const WIKI_USER_AGENT = "BrzaGeografija/1.0 (free daily word game; answer verification)";

/** Hard ceiling for the whole route, so the results screen is never blocked. */
const TOTAL_TIMEOUT_MS = 7000;
const MAX_ENTRIES = 6;

const CATEGORY_NAMES: Record<string, string> = {
  drzava: "Држава",
  grad: "Град",
  reka: "Река",
  planina: "Планина",
  rastenie: "Растение",
  zivotno: "Животно",
};

/**
 * The opening sentence of the summary names what the article is about, and
 * these are the words it uses. Matching is substring-based on purpose:
 * Macedonian inflects the head noun ("река" → "реката", "планина" →
 * "планината"). Confirmation uses the *earliest* keyword in that sentence, so
 * "Битола — град во ... Македонија" never counts as a country just because
 * "државата" appears later in the article.
 */
const CATEGORY_KEYWORDS: Record<string, readonly string[]> = {
  drzava: ["држава", "земја", "република", "кралство", "суверен", "кнежевство"],
  grad: ["град", "општина", "населба", "населено место"],
  reka: ["река", "притока", "извира", "слив", "тече"],
  planina: ["планина", "планинск", "масив", "врв", "висорамнина", "надморска"],
  rastenie: ["растение", "растениј", "билка", "цвет", "дрво", "грмушка", "трева", "папрат", "габа"],
  zivotno: [
    "животно",
    "животин",
    "цицач",
    "птица",
    "риба",
    "влекач",
    "водозем",
    "инсект",
    "мекотел",
    "пајак",
    "ракови",
    "примат",
    "мајмун",
  ],
};

type Entry = { category: string; answer: string };
type Verdict = { category: string; valid: boolean };

/**
 * The category definitions below are deliberately generous and explicit.
 * Players were losing points for real animals (“страчка”, “сом”) and real
 * plants (“слива”, “спанаќ”) because the model read the category too narrowly,
 * so each definition names what counts instead of leaving it to intuition.
 */
const SYSTEM_PROMPT = [
  "Ти си проверувач на одговори за македонската игра „Брза географија“.",
  "Прифаќаш секој вистински македонски збор или воспоставен назив што точно припаѓа на дадената категорија и започнува со дадената буква.",
  "Општи правила:",
  "1. Прифаќаш именки во ЕДНИНА или сопствени имиња. Множината е невалидна: „Мечка“ е валидна, „Мечки“ не е; „Река“ е валидна, „Реки“ не е.",
  "2. Одговорот треба да биде еден збор или едно сопствено име. Одбиваш придавки, глаголи, изрази од повеќе зборови и случајни фрази.",
  "3. Одбиваш збор што припаѓа на друга категорија, дури и кога е вистински македонски збор.",
  "4. Одбиваш само бесмислени зборови, печатни грешки и зборови што не започнуваат со буквата.",
  "5. Ако одговорот е вистински збор за категоријата, сметај го за валиден дури и кога е редок, странски или необичен. Не го казнувај играчот за оригиналност.",
  "ЖИВОТНО: прифаќаш СЕКОЈ член на животинското царство — цицачи, птици (на пример „страчка“, „славеј“, „штрк“, „орел“, „врапче“, „гулаб“), риби („сом“, „пастрмка“, „шаран“, „штука“, „крап“), инсекти („скакулец“, „стршлен“, „пчела“, „мравка“, „мува“, „пеперутка“), влекачи, водоземци („смок“, „жаба“, „гуштер“, „желка“), мекотели, ракови, пајаци и црви. Ако суштеството е животно, одговорот е валиден.",
  "РАСТЕНИЕ: прифаќаш дрвја, цвеќиња, билки, зачини, овошје, зеленчук и житарици (на пример „слива“, „спанаќ“, „сончоглед“, „смрека“, „шафран“, „јаболко“, „кромид“, „домат“, „пиперка“). Ако е растение, дел од растение или растителен производ што се нарекува растение, одговорот е валиден.",
  "ДРЖАВА: прифаќаш и стандардно/кратко и официјално име — „Македонија“ и „Северна Македонија“, „Британија“ и „Велика Британија“, „Америка“ и „Соединети Американски Држави“, „Холандија“ и „Нидерландија“. Прифаќаш и држави што не се членки на ОН кога се вистински територии со име.",
  "ГРАД: прифаќаш секое населено место, и македонско и странско, со краткото или целото име („Скопје“, „Њу Јорк“, „Мексико Сити“).",
  "РЕКА: прифаќаш реки, притоки и канали со краткото или целото име („Вардар“, „Голема Морава“, „Рио Гранде“).",
  "ПЛАНИНА: прифаќаш планини, планински масиви и нивни врвови, и со краткото и со целото име — „Шара“ и „Шар Планина“, „Пелистер“ и „Баба“, „Кораб“ и „Кораб Планина“. Прифаќаш и познат врв кога е очигледно дел од планината.",
  "Одговараш ИСКЛУЧИВО со валиден JSON, без објаснување и без Markdown.",
].join(" ");

function unavailable(): NextResponse {
  return NextResponse.json({ status: "unavailable", results: [] }, { status: 200 });
}

function parseEntries(body: unknown, letter: string): Entry[] | null {
  if (!body || typeof body !== "object") return null;
  const entries = (body as { entries?: unknown }).entries;
  if (!Array.isArray(entries) || entries.length === 0) return null;

  const parsed: Entry[] = [];

  for (const value of entries.slice(0, MAX_ENTRIES)) {
    if (!value || typeof value !== "object") continue;
    const { category, answer } = value as { category?: unknown; answer?: unknown };
    if (typeof category !== "string" || typeof answer !== "string") continue;
    if (!(category in CATEGORY_NAMES)) continue;

    const text = transliterate(answer.trim());
    if (text.length === 0 || text.length > 60) continue;
    if (text.charAt(0).toUpperCase() !== letter) continue;

    parsed.push({ category, answer: text });
  }

  return parsed.length > 0 ? parsed : null;
}

function readVerdicts(content: string): Verdict[] | null {
  const start = content.indexOf("{");
  const end = content.lastIndexOf("}");
  if (start === -1 || end <= start) return null;

  try {
    const parsed = JSON.parse(content.slice(start, end + 1)) as { results?: unknown };
    if (!Array.isArray(parsed.results)) return null;

    const verdicts: Verdict[] = [];
    for (const value of parsed.results) {
      if (!value || typeof value !== "object") continue;
      const { category, valid } = value as { category?: unknown; valid?: unknown };
      if (typeof category !== "string" || typeof valid !== "boolean") continue;
      if (!(category in CATEGORY_NAMES)) continue;
      verdicts.push({ category, valid });
    }

    return verdicts.length > 0 ? verdicts : null;
  } catch {
    return null;
  }
}

/* -------------------------------------------------------------------------- */
/* Primary: Groq free tier                                                     */
/* -------------------------------------------------------------------------- */

async function groqVerdicts(letter: string, entries: Entry[]): Promise<Verdict[] | null> {
  const apiKey = process.env.GROQ_API_KEY;
  if (!apiKey) return null;

  const userPrompt = [
    `Буква: ${letter}`,
    "Провери ги следниве одговори (JSON):",
    JSON.stringify(entries),
    "За секој одговор одлучи дали е вистински македонски збор или назив што припаѓа на наведената категорија и започнува со буквата.",
    "Строго: прифати именка во еднина или сопствено име; одбиј множина („Мечки“), придавки и изрази од повеќе зборови.",
    "Прифати ги сите членови на животинското царство (птици, риби, инсекти, влекачи, водоземци, мекотели, ракови) и сите растенија (дрвја, цвеќиња, билки, зачини, овошје, зеленчук, житарици).",
    "За географија прифати и кратко/разговорно и официјално име: „Шара“ и „Шар Планина“, „Пелистер“ и „Баба“, „Македонија“ и „Северна Македонија“.",
    `Категории: ${Object.entries(CATEGORY_NAMES)
      .map(([id, name]) => `${id} = ${name}`)
      .join(", ")}.`,
    'Одговори со JSON во формат: {"results":[{"category":"drzava","valid":true}]}',
  ].join("\n");

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), GROQ_TIMEOUT_MS);

  try {
    const response = await fetch(GROQ_ENDPOINT, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: GROQ_MODEL,
        temperature: 0,
        max_tokens: 500,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: SYSTEM_PROMPT },
          { role: "user", content: userPrompt },
        ],
      }),
      signal: controller.signal,
    });

    if (!response.ok) return null;

    const data = (await response.json()) as {
      choices?: Array<{ message?: { content?: unknown } }>;
    };
    const content = data.choices?.[0]?.message?.content;

    if (typeof content !== "string") return null;

    return readVerdicts(content);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/* -------------------------------------------------------------------------- */
/* Fallback: Macedonian Wikipedia                                             */
/* -------------------------------------------------------------------------- */

type WikiPage = { title?: string; extract?: string };

/** Case-, punctuation- and space-insensitive comparison key. */
function normalizeTerm(value: string): string {
  return value
    .toLowerCase()
    .replace(/\([^)]*\)/g, " ")
    .replace(/[^\p{L}\p{N} ]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** True when `term` appears in `text` as a whole word (diacritics aside). */
function mentions(text: string, term: string): boolean {
  const query = normalizeTerm(term);
  if (!query) return false;

  const haystack = normalizeTerm(text);
  if (haystack === query) return true;
  if (query.length < 3) return false;

  return new RegExp(`(^| )${escapeRegExp(query)}( |$)`).test(haystack);
}

/**
 * Choose the article that is actually about the answer: an exact title first
 * ("Босна (река)" → "Босна"), then a title containing it as a word ("Баба" →
 * "Баба Планина"), then an intro that names it ("Бабун" → "Гривест павијан
 * или гривест бабун"). The category check decides after that.
 */
function pickPage(pages: readonly WikiPage[], term: string): WikiPage | null {
  const titled = pages.filter((page): page is WikiPage & { title: string } => typeof page.title === "string");

  const exact = titled.find((page) => normalizeTerm(page.title) === normalizeTerm(term));
  if (exact) return exact;

  const byTitle = titled.find((page) => mentions(page.title, term));
  if (byTitle) return byTitle;

  return titled.find((page) => page.extract && mentions(page.extract.slice(0, 400), term)) ?? null;
}

/**
 * The definition lives in the opening sentences. Hatnotes such as "За други
 * значења на поимот „Босна“ видете Босна (појаснување)." are dropped first,
 * otherwise they would hide the sentence that names the category.
 */
function definitionText(extract: string): string {
  const sentences = extract.replace(/\s+/g, " ").trim().split(/(?<=\.)\s+/);
  const informative = sentences.filter((sentence) => !/видете|појаснување|пренасочува/i.test(sentence));
  const kept = informative.length > 0 ? informative : sentences;

  return kept.slice(0, 2).join(" ").slice(0, 600);
}

/** The category the article defines itself as, from the earliest keyword. */
function detectCategory(summary: string): string | null {
  const text = summary.toLowerCase();
  let best: { category: string; index: number } | null = null;

  for (const [category, keywords] of Object.entries(CATEGORY_KEYWORDS)) {
    for (const keyword of keywords) {
      const index = text.indexOf(keyword);
      if (index === -1) continue;
      if (!best || index < best.index) best = { category, index };
    }
  }

  return best?.category ?? null;
}

function confirmsCategory(extract: string, category: string): boolean {
  return detectCategory(definitionText(extract)) === category;
}

function buildWikiUrl(term: string): string {
  const url = new URL(WIKI_ENDPOINT);
  url.searchParams.set("action", "query");
  url.searchParams.set("format", "json");
  url.searchParams.set("formatversion", "2");
  url.searchParams.set("generator", "search");
  url.searchParams.set("gsrsearch", term);
  url.searchParams.set("gsrnamespace", "0");
  url.searchParams.set("gsrlimit", "3");
  url.searchParams.set("prop", "extracts");
  url.searchParams.set("exintro", "1");
  url.searchParams.set("explaintext", "1");
  url.searchParams.set("redirects", "1");
  return url.toString();
}

/**
 * Players repeat the same answers all day, so verdicts are kept in memory.
 * Wikimedia rate-limits per IP and every player shares this server's IP.
 */
const wikiCache = new Map<string, boolean>();
const WIKI_CACHE_LIMIT = 500;

function cacheKey(entry: Entry): string {
  return `${entry.category}:${normalizeTerm(entry.answer)}`;
}

function rememberVerdict(key: string, valid: boolean): void {
  if (wikiCache.size >= WIKI_CACHE_LIMIT) {
    const oldest = wikiCache.keys().next();
    if (!oldest.done) wikiCache.delete(oldest.value);
  }
  wikiCache.set(key, valid);
}

/**
 * One lookup per answer: search returns the candidate pages together with
 * their intro summaries, so a single request decides the category.
 *
 * `true`  - an article about the term confirms the category
 * `false` - the search ran but no article backs the answer
 * `null`  - the lookup could not run (network, HTTP error or empty summary),
 *           e.g. Wikimedia's 429 when the anonymous request budget is spent
 */
async function wikiVerdict(entry: Entry, timeoutMs: number): Promise<boolean | null> {
  const key = cacheKey(entry);
  const cached = wikiCache.get(key);
  if (cached !== undefined) return cached;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(buildWikiUrl(entry.answer), {
      headers: {
        Accept: "application/json",
        "User-Agent": WIKI_USER_AGENT,
      },
      signal: controller.signal,
    });

    if (!response.ok) return null;

    const data = (await response.json()) as { query?: { pages?: WikiPage[] } };
    const pages = data.query?.pages;

    // The search itself ran: no article means the answer is not a real term.
    if (!Array.isArray(pages) || pages.length === 0) return false;

    const page = pickPage(pages, entry.answer);
    if (!page) return false;

    const extract = typeof page.extract === "string" ? page.extract.trim() : "";
    if (!extract) return null;

    // An article confirms that a term exists and what it is.
    const valid = confirmsCategory(extract, entry.category);
    rememberVerdict(key, valid);
    return valid;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function wikiVerdicts(entries: Entry[], timeoutMs: number): Promise<Verdict[]> {
  const verdicts: Verdict[] = [];

  // Sequential on purpose: Wikimedia rate-limits bursts, and six lookups in a
  // row still finish well inside the route's budget.
  for (const entry of entries) {
    const valid = await wikiVerdict(entry, timeoutMs);
    if (valid !== null) verdicts.push({ category: entry.category, valid });
  }

  return verdicts;
}

/* -------------------------------------------------------------------------- */

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "invalid-json" }, { status: 400 });
  }

  const rawLetter = (body as { letter?: unknown } | null)?.letter;
  const letter = typeof rawLetter === "string" ? rawLetter.trim().toUpperCase() : "";

  if (letter.length !== 1 || !DAILY_LETTERS.includes(letter)) {
    return NextResponse.json({ error: "invalid-letter" }, { status: 400 });
  }

  const entries = parseEntries(body, letter);
  if (!entries) {
    return NextResponse.json({ error: "invalid-entries" }, { status: 400 });
  }

  const startedAt = Date.now();
  const results = new Map<string, { valid: boolean }>();

  const llmVerdicts = await groqVerdicts(letter, entries);
  if (llmVerdicts) {
    const asked = new Set(entries.map((entry) => entry.category));
    for (const verdict of llmVerdicts) {
      if (asked.has(verdict.category)) {
        results.set(verdict.category, { valid: verdict.valid });
      }
    }
  }

  // Anything the LLM could not judge goes to the free Wikipedia check.
  const remaining = entries.filter((entry) => !results.has(entry.category));
  if (remaining.length > 0) {
    const budget = Math.max(500, Math.min(WIKI_TIMEOUT_MS, TOTAL_TIMEOUT_MS - (Date.now() - startedAt)));
    for (const verdict of await wikiVerdicts(remaining, budget)) {
      if (!results.has(verdict.category)) {
        results.set(verdict.category, { valid: verdict.valid });
      }
    }
  }

  if (results.size === 0) {
    // Neither the LLM nor Wikipedia could run: the client marks the answers
    // as unverified rather than rejected.
    return unavailable();
  }

  return NextResponse.json(
    {
      status: "verified",
      results: Array.from(results, ([category, verdict]) => ({
        category,
        valid: verdict.valid,
      })),
    },
    { status: 200 },
  );
}
