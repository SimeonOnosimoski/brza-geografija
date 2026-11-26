import { NextResponse } from "next/server";
import { DAILY_LETTERS } from "@/lib/game/constants";
import { isDictionaryWord, isGenericAnswer } from "@/lib/game/dictionary";
import { normalizeAnswer } from "@/lib/game/normalize";
import { transliterate } from "@/lib/game/transliterate";
import type { CategoryId } from "@/lib/game/types";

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
/**
 * `llama-3.3-70b-versatile` was retired; these are the hosted models the free
 * tier still serves. Override with GROQ_MODEL when the account changes.
 */
const GROQ_MODEL = process.env.GROQ_MODEL?.trim() || "openai/gpt-oss-120b";
/** Budget for the LLM; the Wikipedia fallback needs room after it. */
const GROQ_TIMEOUT_MS = 3500;

/**
 * Macedonian Wikipedia is the reference, but Balkan place names are often
 * written there differently than a player writes them („Госпич“ vs
 * „Госпиќ“), so the Serbian and Croatian wikis are consulted too.
 */
const WIKI_HOSTS = [
  "https://mk.wikipedia.org",
  "https://sr.wikipedia.org",
  "https://hr.wikipedia.org",
] as const;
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

/** The ids above; anything else is a room host's custom category name. */
const CLASSIC_CATEGORY_IDS: readonly string[] = Object.keys(CATEGORY_NAMES);

/** A custom category is free Macedonian text, not an essay. */
const MAX_CATEGORY_LENGTH = 40;

function isClassicCategory(category: string): boolean {
  return CLASSIC_CATEGORY_IDS.includes(category);
}

/**
 * Keep a classic id as it is, otherwise take the host's text as written.
 * Returns null for something that cannot be a category at all.
 */
function normalizeCategory(raw: string): string | null {
  const value = raw.normalize("NFC").replace(/\s+/g, " ").trim();
  if (!value) return null;

  const id = value.toLowerCase();
  if (isClassicCategory(id)) return id;

  if (value.length > MAX_CATEGORY_LENGTH) return null;
  return value;
}

/** Case- and spacing-insensitive key, so the model's echo still matches. */
function categoryKey(value: string): string {
  return value.normalize("NFC").replace(/\s+/g, " ").trim().toLowerCase();
}

/**
 * The same name can be written with ч/ќ, џ/ѓ, љ/лј or њ/нј — „Госпиќ“ and
 * „Госпич“, „Ѓаковица“ and „Ђаковица“, „Пеќ“ and „Печ“. A single swapped
 * spelling is generated per rule, plus one with every swap applied.
 */
function spellingVariants(term: string): string[] {
  const swaps: ReadonlyArray<readonly [RegExp, string]> = [
    [/ч/gu, "ќ"],
    [/ќ/gu, "ч"],
    [/џ/gu, "ѓ"],
    [/ѓ/gu, "џ"],
    [/љ/gu, "лј"],
    [/лј/gu, "љ"],
    [/њ/gu, "нј"],
    [/нј/gu, "њ"],
  ];

  const seen = new Set([normalizeTerm(term)]);
  const variants: string[] = [];

  const add = (candidate: string) => {
    if (candidate === term) return;
    const key = normalizeTerm(candidate.trim());
    if (!key || seen.has(key)) return;
    seen.add(key);
    variants.push(candidate.trim());
  };

  for (const [pattern, replacement] of swaps) add(term.replace(pattern, replacement));

  add(
    term
      .replace(/ч/gu, "ќ")
      .replace(/џ/gu, "ѓ")
      .replace(/љ/gu, "лј")
      .replace(/њ/gu, "нј"),
  );

  return variants.slice(0, 3);
}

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

/**
 * What a room's custom category expects, as words a Wikipedia summary uses
 * when the article really is about such a thing. There is no dictionary to
 * check a custom category against, so the summary itself has to prove the fit;
 * a category we cannot describe is never confirmed by Wikipedia.
 */
const CONTEXT_KEYWORDS: Record<string, readonly string[]> = {
  person: [
    "политичар",
    "глумец",
    "глумица",
    "пејач",
    "пејачка",
    "музичар",
    "композитор",
    "спортист",
    "фудбалер",
    "кошаркар",
    "ракометар",
    "тенисер",
    "атлетичар",
    "писател",
    "поет",
    "научник",
    "филозоф",
    "уметник",
    "сликар",
    "режисер",
    "историчар",
    "император",
    "крал",
    "кралица",
    "претседател",
    "револуционер",
    "општественик",
    "роден",
    "родена",
    "починал",
    "починала",
    "личност",
  ],
  film: [
    "филм",
    "серија",
    "телевизиска",
    "режиран",
    "режисер",
    "емитувана",
    "емитуван",
    "сезона",
    "епизода",
  ],
  food: [
    "јадење",
    "храна",
    "специјалитет",
    "десерт",
    "пијалак",
    "напиток",
    "се служи",
    "се подготвува",
    "се консумира",
    "овошје",
    "зеленчук",
    "зачин",
    "млеко",
    "млечен",
    "месо",
    "сирење",
    "леб",
    "колач",
    "торта",
    "сладолед",
    "сок",
    "смути",
    "чоколадо",
    "кафе",
    "чај",
    "вино",
    "пиво",
    "ракија",
    "производ",
  ],
  sport: [
    "спорт",
    "клуб",
    "тим",
    "екипа",
    "фудбалски",
    "кошаркарски",
    "ракометен",
    "одбојкарски",
    "натпревар",
    "лига",
    "дисциплина",
    "играчи",
    "основан",
  ],
  object: [
    "предмет",
    "алат",
    "уред",
    "направа",
    "инструмент",
    "се користи",
    "опрема",
    "машина",
    "садови",
  ],
  brand: [
    "бренд",
    "компанија",
    "претпријатие",
    "производител",
    "трговска марка",
    "марка",
    "производ",
    "корпорација",
  ],
};

/** The keyword group a custom category name promises, if we recognise it. */
function contextKeywords(category: string): readonly string[] | null {
  const key = normalizeTerm(category);
  if (!key) return null;

  if (/личност|познат|славн/.test(key)) return CONTEXT_KEYWORDS.person;
  if (/филм|сериј/.test(key)) return CONTEXT_KEYWORDS.film;
  if (/храна|пијалак|јадење|десерт/.test(key)) return CONTEXT_KEYWORDS.food;
  if (/спорт|клуб|тим/.test(key)) return CONTEXT_KEYWORDS.sport;
  if (/предмет|алат|уред/.test(key)) return CONTEXT_KEYWORDS.object;
  if (/бренд|марка|компаниј/.test(key)) return CONTEXT_KEYWORDS.brand;

  // Free text such as „Град во Италија“ or „Македонска река“ names a known
  // class itself, so the classic keyword lists still apply.
  for (const keywords of Object.values(CATEGORY_KEYWORDS)) {
    if (keywords.some((keyword) => keywordIndex(key, keyword) !== -1)) return keywords;
  }

  return null;
}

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
  "ОСНОВНО ПРАВИЛО: секој одговор МОРА да биде вистински, конкретен и проверлив поим на македонски (или меѓународно познато сопствено име напишано со кирилица) што строго припаѓа на точно наведената категорија и започнува со дадената буква. Не нагаѓај и не прифаќај „за секој случај“ — сомнежот се решава со false.",
  "СЕКОГАШ ОДБИВАШ (valid: false):",
  "1. Самиот назив на категоријата или негова форма: за „Храна / Пијалак“ — „храна“, „пијалак“; за „Држава“ — „држава“; за „Град“ — „град“; за „Река“ — „река“; за „Животно“ — „животно“; за „Планина“ — „планина“; за „Растение“ — „растение“; за „Позната личност“ — „личност“, „позната личност“; за „Филм / Серија“ — „филм“, „серија“; за „Спорт / Клуб“ — „спорт“, „клуб“; за „Предмет“ — „предмет“; за „Бренд“ — „бренд“. Категоријата никогаш не е свој валиден одговор.",
  "2. Општи класни именки кога се бара конкретен пример: „птица“, „риба“, „инсект“, „цицач“, „влекач“, „водоземец“, „дрво“, „цвеќе“, „билка“, „овошје“, „зеленчук“, „јадење“, „состојка“, „актер“, „пејач“, „спортист“, „фудбалер“. Само конкретен претставник е валиден.",
  "3. Придавки, глаголи, прилози, изрази од повеќе зборови, случајни фрази, бесмислени зборови, печатни грешки и сè што не започнува со буквата.",
  "4. Вистински македонски збор сместен во погрешна категорија („Вардар“ за „Држава“ е невалиден).",
  "5. Множина: прифаќаш именка во ЕДНИНА или сопствено име. „Мечка“ е валидна, „Мечки“ не е; „Река“ е валидна, „Реки“ не е.",
  "6. Ако поимот е измислен, бесмислен или очигледно не постои, врати false. Но ако поимот е вистински и само не си сосема сигурен во точниот правопис, прифати го (види точка 7).",
  "7. ВИСТИНСКИ ПОИМИ И ВАРИЈАНТИ НА ПИШУВАЊЕ: секој вистински град, село, река, планина, држава, остров, животно или растение — и македонски и странски, и голем и мал — е валиден одговор. Никогаш не го одбивај затоа што местото е мало, малку познато или не си слушнал за него; ако тоа е вистинско населено место или вистински вид, одговорот е valid: true.",
  "7а. Истиот поим смее да биде напишан со ч или ќ, со џ или ѓ, со љ или лј, со њ или нј: „Госпиќ“ и „Госпич“ (Gospić), „Пеќ“ и „Печ“ (Peć), „Ѓаковица“ и „Ђаковица“ (Đakovica), „Љубљана“ и „Лјубљана“, „Његотин“ и „Неготин“. Разликата во овие букви НИКОГАШ не е причина за false кога поимот е вистинско место, личност или вид. Прифаќаш и македонски, и српски, и хрватски, и босански облик на истото име („Ниш“, „Чачак“, „Книн“, „Шибеник“, „Карловац“, „Загреб“, „Сараево“, „Подгорица“, „Тирана“, „Солун“).",
  "ЖИВОТНО: прифаќаш СЕКОЈ член на животинското царство — цицачи, птици (на пример „страчка“, „славеј“, „штрк“, „орел“, „врапче“, „гулаб“), риби („сом“, „пастрмка“, „шаран“, „штука“, „крап“), инсекти („скакулец“, „стршлен“, „пчела“, „мравка“, „мува“, „пеперутка“), влекачи, водоземци („смок“, „жаба“, „гуштер“, „желка“), мекотели, ракови, пајаци и црви. Ако суштеството е животно, одговорот е валиден.",
  "РАСТЕНИЕ: прифаќаш дрвја, цвеќиња, билки, зачини, овошје, зеленчук и житарици (на пример „слива“, „спанаќ“, „сончоглед“, „смрека“, „шафран“, „јаболко“, „кромид“, „домат“, „пиперка“). Ако е растение, дел од растение или растителен производ што се нарекува растение, одговорот е валиден.",
  "ДРЖАВА: прифаќаш и стандардно/кратко и официјално име — „Македонија“ и „Северна Македонија“, „Британија“ и „Велика Британија“, „Америка“ и „Соединети Американски Држави“, „Холандија“ и „Нидерландија“. Прифаќаш и држави што не се членки на ОН кога се вистински територии со име.",
  "ГРАД: прифаќаш секое населено место, и македонско и странско, со краткото или целото име („Скопје“, „Њу Јорк“, „Мексико Сити“).",
  "РЕКА: прифаќаш реки, притоки и канали со краткото или целото име („Вардар“, „Голема Морава“, „Рио Гранде“).",
  "ПЛАНИНА: прифаќаш планини, планински масиви и нивни врвови, и со краткото и со целото име — „Шара“ и „Шар Планина“, „Пелистер“ и „Баба“, „Кораб“ и „Кораб Планина“. Прифаќаш и познат врв кога е очигледно дел од планината.",
  "СОБА ВО ЖИВО: категоријата може да биде и слободен македонски назив што домаќин го избрал за собата. За него важат истите строги правила: прифаќаш само конкретен, вистински поим што очигледно и припаѓа на таа категорија и започнува со буквата; називот на категоријата и општите класни именки се невалидни и тука.",
  "ПОЗНАТА ЛИЧНОСТ: вистинска историска личност, славна личност, спортист, уметник, научник или јавна личност — име, презиме или препознатливо уметничко име („Тесла“, „Кирил“, „Моцарт“). „Личност“, „човек“ и „позната личност“ се невалидни.",
  "ФИЛМ / СЕРИЈА: наслов на вистински објавен филм или телевизиска серија („Титаник“, „Фауда“). „Филм“ и „Серија“ се невалидни.",
  "ХРАНА / ПИЈАЛАК: конкретно јадење, прехранбен производ, овошје, зеленчук, зачин или пијалак („сарма“, „сирење“, „сок“, „смути“). „Храна“ и „Пијалак“ се СЕКОГАШ невалидни.",
  "СПОРТ / КЛУБ: вистинска спортска дисциплина или вистински спортски клуб („кошарка“, „Реал Мадрид“). „Спорт“ и „Клуб“ се невалидни.",
  "ПРЕДМЕТ: конкретен физички предмет или алат („чекан“, „чадор“). „Предмет“ е невалиден.",
  "БРЕНД: вистински комерцијален бренд, заштитена марка или име на компанија („Кока-Кола“, „Најк“). „Бренд“ и „компанија“ се невалидни.",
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

    const categoryKeyValue = normalizeCategory(category);
    if (!categoryKeyValue) continue;

    const text = transliterate(answer.trim());
    if (text.length === 0 || text.length > 60) continue;
    if (text.charAt(0).toUpperCase() !== letter) continue;

    parsed.push({ category: categoryKeyValue, answer: text });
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

      const categoryKeyValue = normalizeCategory(category);
      if (!categoryKeyValue) continue;
      verdicts.push({ category: categoryKeyValue, valid });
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
    "Строго: прифати именка во еднина или конкретно сопствено име. Одбиј: множина („Мечки“), придавки, глаголи, изрази од повеќе зборови, самиот назив на категоријата и општи класни именки („храна“, „пијалак“, „птица“, „риба“, „дрво“, „овошје“, „актер“).",
    "ВАЖНО: не одбивај вистински поим само затоа што е мал или помалку познат. Секој вистински град, село, река, планина, држава, животно и растение е валиден, вклучително мали балкански места („Госпич“, „Книн“, „Чачак“, „Ниш“, „Печ“, „Бихаќ“, „Требиње“).",
    "Прифати варијанти на пишување со ч/ќ, џ/ѓ, љ/лј, њ/нј: „Госпиќ“ = „Госпич“, „Пеќ“ = „Печ“, „Ѓаковица“ = „Ђаковица“. Разликата во буквата не е причина за false кога поимот е вистински. Само измислен или бесмислен збор е false.",
    "Прифати ги сите членови на животинското царство (птици, риби, инсекти, влекачи, водоземци, мекотели, ракови) и сите растенија (дрвја, цвеќиња, билки, зачини, овошје, зеленчук, житарици).",
    "За географија прифати и кратко/разговорно и официјално име: „Шара“ и „Шар Планина“, „Пелистер“ и „Баба“, „Македонија“ и „Северна Македонија“.",
    "Ако категоријата не е еден од горенаведените идентификатори туку слободен македонски назив (на пример „Позната личност“, „Филм / Серија“, „Спорт / Клуб“, „Бренд“), процени дали одговорот очигледно припаѓа на таа категорија.",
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
        // Strictly factual and repeatable: no sampling, no creative leniency.
        temperature: 0,
        // The hosted models are reasoning models: the budget must cover their
        // thinking plus the JSON, otherwise the reply arrives empty.
        reasoning_effort: "low",
        max_tokens: 2048,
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
type WikiSummary = {
  type?: string;
  title?: string;
  description?: string;
  extract?: string;
};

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

/**
 * Macedonian inflects the head noun, so a keyword has to match its stem plus a
 * short ending: „риб“ covers „риба“, „риби“, „рибот“, while it still cannot
 * match „рибарење“ or turn „сок“ into „сокол“.
 */
const INFLECTION = "(?:ите|ата|ото|ови|еви|та|то|от|а|е|и|о|у)?";

function keywordIndex(haystack: string, keyword: string): number {
  const query = normalizeTerm(keyword);
  if (!query) return -1;

  const stem = query.length >= 4 ? query.replace(/[аеиоу]$/u, "") : query;
  const pattern = new RegExp(`(^| )${escapeRegExp(stem)}${INFLECTION}( |$)`, "u");
  return haystack.search(pattern);
}

/** True when the summary says what kind of thing the keyword names. */
function mentionsKeyword(text: string, keyword: string): boolean {
  return keywordIndex(normalizeTerm(text), keyword) !== -1;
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
  const text = normalizeTerm(summary);
  let best: { category: string; index: number } | null = null;

  for (const [category, keywords] of Object.entries(CATEGORY_KEYWORDS)) {
    for (const keyword of keywords) {
      const index = keywordIndex(text, keyword);
      if (index === -1) continue;
      if (!best || index < best.index) best = { category, index };
    }
  }

  return best?.category ?? null;
}

function confirmsCategory(extract: string, category: string): boolean {
  return detectCategory(definitionText(extract)) === category;
}

function searchUrl(host: string, term: string): string {
  const url = new URL(`${host}/w/api.php`);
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

/** One page's description and intro, by exact title. */
function summaryUrl(host: string, term: string): string {
  return `${host}/api/rest_v1/page/summary/${encodeURIComponent(term.replace(/ /g, "_"))}`;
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
 * Search one wiki and decide from the intro summary of the best page.
 *
 * `true`  - an article about the term confirms the category
 * `false` - the search ran but no article backs the answer
 * `null`  - the lookup could not run (network, HTTP error or empty summary),
 *           e.g. Wikimedia's 429 when the anonymous request budget is spent
 */
async function searchVerdict(
  host: string,
  answer: string,
  category: string,
  timeoutMs: number,
): Promise<boolean | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(searchUrl(host, answer), {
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

    const page = pickPage(pages, answer);
    if (!page) return false;

    const extract = typeof page.extract === "string" ? page.extract.trim() : "";
    if (!extract) return null;

    return confirmsCategory(extract, category);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * One lookup per answer: the Macedonian wiki first, then the spelling variants
 * („Госпиќ“ → „Госпич“) and the Serbian wiki, which carries most Balkan place
 * names. A wrong-looking ч/ќ must never turn a real town into a rejection.
 */
async function wikiVerdict(entry: Entry, timeoutMs: number): Promise<boolean | null> {
  const key = cacheKey(entry);
  const cached = wikiCache.get(key);
  if (cached !== undefined) return cached;

  // A custom category has no keyword list of its own, so the search API cannot
  // prove the fit: the article's own summary has to.
  if (!isClassicCategory(entry.category)) {
    const custom = await customCategoryVerdict(entry, Math.min(timeoutMs, 2500));
    if (custom !== null) rememberVerdict(key, custom);
    return custom;
  }

  const perRequest = Math.max(700, Math.floor(timeoutMs / 2));
  const attempts = [
    { host: WIKI_HOSTS[0], term: entry.answer },
    ...spellingVariants(entry.answer).map((term) => ({ host: WIKI_HOSTS[0], term })),
    { host: WIKI_HOSTS[1], term: entry.answer },
  ].slice(0, 3);

  let failed = false;

  for (const attempt of attempts) {
    const verdict = await searchVerdict(attempt.host, attempt.term, entry.category, perRequest);
    if (verdict === true) {
      rememberVerdict(key, true);
      return true;
    }
    if (verdict === null) failed = true;
  }

  // No article under any spelling is a rejection; a broken request is not.
  if (failed) return null;
  rememberVerdict(key, false);
  return false;
}

/**
 * Fallback verdict for a room's custom category, from the page summary.
 *
 * Merely finding an article is not proof — „храна“ has an article too. The
 * summary must name the kind of thing the category asks for, a disambiguation
 * page never counts, and a category we cannot describe is rejected rather than
 * guessed (the room's „Одобри“ vote covers genuine edge cases).
 *
 * `true` / `false` are verdicts; `null` means the lookup itself failed.
 */
type SummaryLookup =
  | { status: "found"; data: WikiSummary }
  | { status: "missing" }
  | { status: "error" };

async function fetchSummary(
  host: string,
  term: string,
  timeoutMs: number,
): Promise<SummaryLookup> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(summaryUrl(host, term), {
      headers: { Accept: "application/json", "User-Agent": WIKI_USER_AGENT },
      signal: controller.signal,
    });

    if (response.status === 404) return { status: "missing" };
    if (!response.ok) return { status: "error" };

    return { status: "found", data: (await response.json()) as WikiSummary };
  } catch {
    return { status: "error" };
  } finally {
    clearTimeout(timer);
  }
}

async function customCategoryVerdict(
  entry: Entry,
  timeoutMs: number,
): Promise<boolean | null> {
  const keywords = contextKeywords(entry.category);
  if (!keywords) return false;

  // The exact title first, then the other ч/ќ / џ/ѓ spelling of the same name,
  // each on the Macedonian, Serbian and Croatian wikis.
  const terms = [entry.answer, ...spellingVariants(entry.answer)].slice(0, 2);
  const attempts: Array<{ host: string; term: string }> = [];
  for (const term of terms) {
    for (const host of WIKI_HOSTS) attempts.push({ host, term });
  }

  const startedAt = Date.now();
  const perRequest = Math.max(700, Math.floor(timeoutMs / 3));
  let failed = false;
  let ambiguous = false;

  for (const attempt of attempts.slice(0, 5)) {
    if (Date.now() - startedAt > timeoutMs) break;

    const lookup = await fetchSummary(attempt.host, attempt.term, perRequest);
    if (lookup.status === "error") {
      failed = true;
      continue;
    }
    if (lookup.status === "missing") continue;

    // A disambiguation page names no single thing, so it never confirms the
    // answer — but another wiki may still hold the real article.
    if (lookup.data.type === "disambiguation") {
      ambiguous = true;
      continue;
    }

    const summary = `${lookup.data.title ?? ""} ${lookup.data.description ?? ""} ${
      lookup.data.extract ?? ""
    }`.trim();
    if (!summary) {
      failed = true;
      continue;
    }

    if (keywords.some((keyword) => mentionsKeyword(summary, keyword))) return true;
  }

  if (ambiguous) return false;
  return failed ? null : false;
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
  // Keyed by categoryKey so a model echoing different spacing still matches.
  const results = new Map<string, { valid: boolean }>();
  const display = new Map<string, string>();
  for (const entry of entries) display.set(categoryKey(entry.category), entry.category);

  // Category tautologies and generic class nouns are rejected outright, before
  // the dictionary, the model or Wikipedia get a say.
  for (const entry of entries) {
    if (isGenericAnswer(entry.answer)) {
      results.set(categoryKey(entry.category), { valid: false });
    }
  }

  // Dictionary first: known classic words resolve without a network round trip.
  const needsCheck: Entry[] = [];
  for (const entry of entries) {
    if (results.has(categoryKey(entry.category))) continue;

    const known =
      isClassicCategory(entry.category) &&
      isDictionaryWord(entry.category as CategoryId, normalizeAnswer(entry.answer));

    if (known) results.set(categoryKey(entry.category), { valid: true });
    else needsCheck.push(entry);
  }

  if (needsCheck.length > 0) {
    const llmVerdicts = await groqVerdicts(letter, needsCheck);
    if (llmVerdicts) {
      for (const verdict of llmVerdicts) {
        const key = categoryKey(verdict.category);
        if (display.has(key) && !results.has(key)) {
          results.set(key, { valid: verdict.valid });
        }
      }
    }

    // Anything the LLM could not judge goes to the free Wikipedia check.
    const remaining = needsCheck.filter((entry) => !results.has(categoryKey(entry.category)));
    if (remaining.length > 0) {
      const budget = Math.max(
        500,
        Math.min(WIKI_TIMEOUT_MS, TOTAL_TIMEOUT_MS - (Date.now() - startedAt)),
      );
      for (const verdict of await wikiVerdicts(remaining, budget)) {
        const key = categoryKey(verdict.category);
        if (!results.has(key)) results.set(key, { valid: verdict.valid });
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
      results: Array.from(results, ([key, verdict]) => ({
        category: display.get(key) ?? key,
        valid: verdict.valid,
      })),
    },
    { status: 200 },
  );
}
