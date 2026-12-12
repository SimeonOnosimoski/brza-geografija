import { NextResponse } from "next/server";
import type { Language } from "@/lib/i18n";
import { lettersFor } from "@/lib/game/constants";
import { isDictionaryWord, isGenericAnswer } from "@/lib/game/dictionary";
import { isEnglishDictionaryWord } from "@/lib/game/dictionaryEn";
import { normalizeAnswer } from "@/lib/game/normalize";
import { clientKey, rateLimited } from "@/lib/rateLimit";
import { transliterate } from "@/lib/game/transliterate";
import { findVerifiedWords, isLearned } from "@/lib/game/verifiedWords";
import type { CategoryId } from "@/lib/game/types";

/**
 * Answer verification that costs nothing to run.
 *
 * 1. Groq free tier (OpenAI-compatible endpoint), used when GROQ_API_KEY is
 *    set. Every answer of a round travels in ONE request: a room with eight
 *    players spends a single call instead of forty, which is what kept the
 *    free tier's per-minute limit from dropping answers.
 * 2. Macedonian/Serbian/Croatian Wikipedia search, plus an English search for
 *    Latin-transliterated place names, used for whatever the LLM check could
 *    not answer: missing key, HTTP error, timeout or unparsable reply.
 *
 * Verdicts are cached per (category, letter, answer) and concurrent requests for
 * the same word share one in-flight lookup, so a repeated word resolves
 * instantly and never triggers a second network call.
 *
 * `unavailable` is returned only when neither check could run at all, so the
 * client falls back to "unverified" instead of penalising a real answer.
 */
const GROQ_ENDPOINT = "https://api.groq.com/openai/v1/chat/completions";
/**
 * `llama-3.3-70b-versatile` was retired from some accounts and the scout model
 * has a smaller context. The first model that answers wins; the next is tried
 * when one errors, returns an empty reply or an unparsable one.
 */
const GROQ_MODELS: readonly string[] = Array.from(
  new Set(
    [
      process.env.GROQ_MODEL?.trim() || "openai/gpt-oss-120b",
      "llama-3.3-70b-versatile",
      "meta-llama/llama-4-scout-17b-16e-instruct",
    ].filter(Boolean),
  ),
);
/** Budget for one model attempt; the Wikipedia fallback needs room after it. */
const GROQ_TIMEOUT_MS = 7000;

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
const WIKI_ENGLISH_HOST = "https://en.wikipedia.org";
const WIKI_TIMEOUT_MS = 4000;
/** Wikimedia expects a descriptive User-Agent. */
const WIKI_USER_AGENT = "BrzaGeografija/1.0 (free daily word game; answer verification)";

/** Hard ceiling for the whole route, so the results screen is never blocked. */
const TOTAL_TIMEOUT_MS = 14000;
/** A full pair of players' answers still fits in one batch. */
const MAX_ENTRIES = 60;

const CATEGORY_NAMES: Record<string, string> = {
  drzava: "Држава",
  grad: "Град",
  reka: "Река",
  planina: "Планина",
  rastenie: "Растение",
  zivotno: "Животно",
};

const CATEGORY_NAMES_EN: Record<string, string> = {
  drzava: "Country",
  grad: "City",
  reka: "River",
  planina: "Mountain",
  rastenie: "Plant",
  zivotno: "Animal",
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

/** Spacing variants of a name: „Улан Батор“ → „Уланбатор“. */
function spacingVariants(term: string): string[] {
  const collapsed = term.replace(/[\s-]+/g, "");
  return collapsed && normalizeTerm(collapsed) !== normalizeTerm(term) ? [collapsed] : [];
}

/**
 * Cyrillic → Latin, so a Macedonian transcription can be searched on the
 * English Wikipedia ("Уланбатур" → "ulanbatur" → Ulaanbaatar).
 */
const LATIN_MAP: Readonly<Record<string, string>> = {
  а: "a",
  б: "b",
  в: "v",
  г: "g",
  д: "d",
  ѓ: "gj",
  е: "e",
  ж: "zh",
  з: "z",
  ѕ: "dz",
  и: "i",
  ј: "j",
  к: "k",
  л: "l",
  љ: "lj",
  м: "m",
  н: "n",
  њ: "nj",
  о: "o",
  п: "p",
  р: "r",
  с: "s",
  т: "t",
  ќ: "kj",
  у: "u",
  ф: "f",
  х: "h",
  ц: "c",
  ч: "ch",
  џ: "dzh",
  ш: "sh",
};

/**
 * Macedonian Cyrillic → Latin, so the model sees the word in the spelling an
 * international encyclopedia or map uses: „Уланбатур“ → „Ulanbatur“,
 * „Ѓорѓи“ → „Gjorgji“, „Џон“ → „Dzhon“. It is also the search term for the
 * English Wikipedia, so a Macedonian transcription can still find its article.
 */
function cyrillicToLatin(value: string): string {
  let result = "";
  for (const char of value.normalize("NFC")) {
    const lower = char.toLowerCase();
    const mapped = LATIN_MAP[lower];
    if (!mapped) {
      result += char;
      continue;
    }
    // Keep the capitalisation of the original: „Скопје“ → „Skopje“.
    result += char === lower ? mapped : mapped.charAt(0).toUpperCase() + mapped.slice(1);
  }
  return result.replace(/\s+/g, " ").trim();
}

/** Lowercase Latin form, used where a search engine expects a plain term. */
function latinize(value: string): string {
  return cyrillicToLatin(value).toLowerCase();
}

/** The categories where an English search can confirm a Macedonian name. */
const GEOGRAPHY_CATEGORIES: ReadonlySet<string> = new Set(["drzava", "grad", "reka", "planina"]);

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

/** English wordings, for the Latin-transliterated search fallback. */
const ENGLISH_KEYWORDS: Record<string, readonly string[]> = {
  drzava: ["country", "state", "republic", "kingdom", "sovereign"],
  grad: ["city", "town", "municipality", "capital"],
  reka: ["river", "tributary", "stream"],
  planina: ["mountain", "massif", "peak", "range"],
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
    "слатка",
    "слатко",
    "кондиторск",
    "печиво",
    "пита",
    "супа",
    "салата",
    "месно",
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

/** One normalized answer to judge; `id` ties the verdict to the request. */
type Entry = { id: number; category: string; answer: string; normalized: string };
type Verdict = { category: string; answer: string; valid: boolean };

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
  "3. Придавки, глаголи, прилози, случајни фрази („црвената“, „трча“), бесмислени зборови, печатни грешки и сè што не започнува со буквата. ВИСТИНСКИТЕ имиња од повеќе зборови СЕ валидни: „Бела мечка“, „Црн Дрим“, „Шар Планина“, „Нови Сад“, „Голема Морава“.",
  "4. Вистински македонски збор сместен во погрешна категорија („Вардар“ за „Држава“ е невалиден).",
  "5. Множина: прифаќаш именка во ЕДНИНА или сопствено име. „Мечка“ е валидна, „Мечки“ не е; „Река“ е валидна, „Реки“ не е.",
  "6. Ако поимот е измислен, бесмислен или очигледно не постои, врати false. Но ако поимот е вистински и само не си сосема сигурен во точниот правопис, прифати го (види точки 7–9).",
  "7. ВИСТИНСКИ ПОИМИ И ВАРИЈАНТИ НА ПИШУВАЊЕ: секој вистински град, село, река, планина, држава, остров, животно или растение — и македонски и странски, и голем и мал — е валиден одговор. Никогаш не го одбивај затоа што местото е мало, малку познато или не си слушнал за него; ако тоа е вистинско населено место или вистински вид, одговорот е valid: true.",
  "8. СТРАНСКИ ИМИЊА ПРЕПИШАНИ ВО КИРИЛИЦА: странските сопствени имиња македонците ги пишуваат на повеќе начини и разликата НИКОГАШ не е причина за false кога поимот е вистински. Прифаќаш разлики во разделување („Уланбатор“ = „Улан Батор“, „Шриланка“ = „Шри Ланка“, „Новисад“ = „Нови Сад“, „Саопауло“ = „Сао Пауло“), во самогласки при транскрипција („Уланбатур“ = „Улан Батор“, „Аирес“ = „Ајрес“, „Буенос Аирес“ = „Буенос Ајрес“) и во согласки ч/ќ, џ/ѓ, љ/лј, њ/нј („Госпиќ“ = „Госпич“, „Пеќ“ = „Печ“, „Ѓаковица“ = „Ђаковица“, „Љубљана“ = „Лјубљана“). Ако препознаваш вистински град, држава, река или планина во одговорот, тој е valid: true дури и ако е една буква погрешно напишана.",
  "8а. Прифаќаш и македонски, и српски, и хрватски, и босански облик на истото име („Ниш“, „Чачак“, „Книн“, „Шибеник“, „Карловац“, „Загреб“, „Сараево“, „Подгорица“, „Тирана“, „Солун“).",
  "8б. Секој одговор доаѓа и во латиница (полето latin). Латиницата е само помош за препознавање на меѓународното име и НЕ е причина за false: суди според кириличниот облик, а латиницата ти помага да препознаеш град, река, планина, држава, животно, растение, бренд, филм или личност што не си го поврзал веднаш.",
  "9. ПРИФАЌАШ СИТЕ ВИСТИНСКИ ПРЕТСТАВНИЦИ, без разлика на големина или слава: секое село, секоја рекичка, секој врв, секој вид птица, риба, инсект, цицач, влекач, водоземец, мекотел, рак, пајак и црв; секое дрво, цвеќе, билка, зачин, овошје, зеленчук и житарица. Само непостоечки или бесмислен збор е false.",
  "ЖИВОТНО: прифаќаш СЕКОЈ член на животинското царство — цицачи, птици (на пример „ној“, „страчка“, „славеј“, „штрк“, „орел“, „врапче“, „гулаб“), риби („сом“, „пастрмка“, „шаран“, „штука“, „крап“), инсекти („скакулец“, „стршлен“, „пчела“, „мравка“, „мува“, „пеперутка“), влекачи, водоземци („смок“, „жаба“, „гуштер“, „желка“), мекотели, ракови, пајаци и црви. Ако суштеството е животно, одговорот е валиден.",
  "РАСТЕНИЕ: прифаќаш дрвја, цвеќиња, билки, зачини, овошје, зеленчук и житарици (на пример „слива“, „спанаќ“, „сончоглед“, „смрека“, „шафран“, „јаболко“, „кромид“, „домат“, „пиперка“). Ако е растение, дел од растение или растителен производ што се нарекува растение, одговорот е валиден.",
  "ДРЖАВА: прифаќаш и стандардно/кратко и официјално име — „Македонија“ и „Северна Македонија“, „Британија“ и „Велика Британија“, „Америка“ и „Соединети Американски Држави“, „Холандија“ и „Нидерландија“. Прифаќаш и држави што не се членки на ОН кога се вистински територии со име.",
  "ГРАД: прифаќаш секое населено место, и македонско и странско, со краткото или целото име („Скопје“, „Њу Јорк“, „Мексико Сити“, „Улан Батор“).",
  "РЕКА: прифаќаш реки, притоки и канали со краткото или целото име („Вардар“, „Голема Морава“, „Рио Гранде“).",
  "ПЛАНИНА: прифаќаш планини, планински масиви и нивни врвови, и со краткото и со целото име — „Шара“ и „Шар Планина“, „Пелистер“ и „Баба“, „Кораб“ и „Кораб Планина“. Прифаќаш и познат врв кога е очигледно дел од планината.",
  "СОБА ВО ЖИВО: категоријата може да биде и слободен македонски назив што домаќин го избрал за собата. За него важат истите строги правила: прифаќаш само конкретен, вистински поим што очигледно и припаѓа на таа категорија и започнува со буквата; називот на категоријата и општите класни именки се невалидни и тука.",
  "ФЕР СУДИЈА: биди многу знаещ, но и фер. Прифаќаш секој вистински поим — и македонски, и балкански, и светски — без разлика дали е познат, мал, регионален или разговорен. Кога во одговорот препознаваш вистинско место, животно, растение, храна, личност, филм, бренд или клуб, одговорот е valid: true дури и ако правописот, разделувањето или транскрипцијата не се совпаѓаат точно со она што ти го знаеш. Одбиваш само: бесмислен или непостоечки збор, називот на самата категорија, општа класна именка, погрешна буква или очигледно погрешна категорија.",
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

function parseEntries(body: unknown, letter: string, language: Language): Entry[] | null {
  if (!body || typeof body !== "object") return null;
  const entries = (body as { entries?: unknown }).entries;
  if (!Array.isArray(entries) || entries.length === 0) return null;

  const parsed: Entry[] = [];
  const seen = new Set<string>();

  for (const value of entries.slice(0, MAX_ENTRIES)) {
    if (!value || typeof value !== "object") continue;
    const { category, answer } = value as { category?: unknown; answer?: unknown };
    if (typeof category !== "string" || typeof answer !== "string") continue;

    const categoryValue = normalizeCategory(category);
    if (!categoryValue) continue;

    const text = (language === "en" ? answer.trim() : transliterate(answer.trim()));
    if (text.length === 0 || text.length > 60) continue;
    if (text.charAt(0).toUpperCase() !== letter) continue;

    const normalized = normalizeAnswer(text, language);
    if (!normalized) continue;

    const key = `${categoryValue}\u0000${normalized}`;
    if (seen.has(key)) continue;
    seen.add(key);

    parsed.push({ id: parsed.length, category: categoryValue, answer: text, normalized });
  }

  return parsed.length > 0 ? parsed : null;
}

/** Read the model's JSON, matching verdicts back to the entries by id. */
function readVerdicts(content: string, entries: readonly Entry[]): Map<number, boolean> | null {
  const start = content.indexOf("{");
  const end = content.lastIndexOf("}");
  if (start === -1 || end <= start) return null;

  let parsed: { results?: unknown };
  try {
    parsed = JSON.parse(content.slice(start, end + 1)) as { results?: unknown };
  } catch {
    return null;
  }

  if (!Array.isArray(parsed.results)) return null;

  const byId = new Map<number, Entry>(entries.map((entry) => [entry.id, entry]));
  const byAnswer = new Map<string, Entry>();
  for (const entry of entries) {
    byAnswer.set(`${categoryKey(entry.category)}\u0000${normalizeTerm(entry.normalized)}`, entry);
  }

  const verdicts = new Map<number, boolean>();

  for (const value of parsed.results) {
    if (!value || typeof value !== "object") continue;
    const { id, category, answer, valid } = value as {
      id?: unknown;
      category?: unknown;
      answer?: unknown;
      valid?: unknown;
    };
    if (typeof valid !== "boolean") continue;

    let entry = typeof id === "number" ? byId.get(id) : undefined;

    // Older prompts (and some models) echo the category and the answer
    // instead of the id; accept that too.
    if (!entry && typeof category === "string" && typeof answer === "string") {
      entry = byAnswer.get(
        `${categoryKey(normalizeCategory(category) ?? category)}\u0000${normalizeTerm(answer)}`,
      );
    }

    if (!entry) continue;
    verdicts.set(entry.id, valid);
  }

  return verdicts.size > 0 ? verdicts : null;
}

/* -------------------------------------------------------------------------- */
/* Primary: Groq free tier                                                     */
/* -------------------------------------------------------------------------- */

const ENGLISH_SYSTEM_PROMPT = [
  "You check answers for the word game Fast Geography.",
  "CORE RULE: every answer must be a real, specific and checkable English word or proper name that strictly belongs to the given category and starts with the given letter. Do not guess; when in doubt, answer false.",
  "ALWAYS REJECT (valid: false): the category name itself (Country, City, River, Mountain, Plant, Animal), general class nouns when a specific example is asked (bird, fish, animal, tree, flower, fruit, food, actor, city), adjectives, verbs, nonsense words, plurals, and real words that belong to a different category.",
  "ACCEPT: every real country, city, river, mountain, animal and plant - small, regional or world famous. Accept common alternative spellings and multi-word names (New York, Great Bear Lake, Snowy Owl).",
  "A shape or a name that merely resembles the letter is not enough; the answer must start with the letter.",
  "Reply ONLY with valid JSON, no explanation and no Markdown.",
].join(" ");

function englishUserPrompt(letter: string, entries: readonly Entry[]): string {
  return [
    `Letter: ${letter}`,
    "Check these answers (JSON). Each has an id; return a verdict for EVERY id:",
    JSON.stringify(
      entries.map((entry) => ({
        id: entry.id,
        category: entry.category,
        categoryName: CATEGORY_NAMES_EN[entry.category] ?? entry.category,
        answer: entry.normalized,
      })),
    ),
    "Decide for each answer whether it is a real English word or proper name that fits the category and starts with the letter.",
    "Categories: Country, City, River, Mountain, Plant, Animal, or a room host's free text.",
    'Reply with JSON in the format: {"results":[{"id":0,"valid":true},{"id":1,"valid":false}]}',
  ].join("\n");
}

async function groqAttempt(
  model: string,
  letter: string,
  entries: readonly Entry[],
  timeoutMs: number,
  language: Language,
): Promise<Map<number, boolean> | null> {
  const apiKey = process.env.GROQ_API_KEY;
  if (!apiKey) return null;

  const mkPrompt = [
    `Буква: ${letter}`,
    "Провери ги следниве одговори (JSON). Секој има id; врати verdict за СЕКОЈ id:",
    JSON.stringify(
      entries.map((entry) => ({
        id: entry.id,
        category: entry.category,
        categoryName: CATEGORY_NAMES[entry.category] ?? entry.category,
        answer: entry.normalized,
        latin: cyrillicToLatin(entry.normalized),
      })),
    ),
    "Секој одговор има answer (кирилица) и latin (латинична транслитерација). Суди според кирилицата; латиницата само помага да го препознаеш меѓународното име.",
    "За секој одговор одлучи дали е вистински македонски збор или назив што припаѓа на наведената категорија и започнува со буквата.",
    "Строго: прифати именка во еднина или конкретно сопствено име. Одбиј: множина („Мечки“), придавки, глаголи, бесмислени фрази, самиот назив на категоријата и општи класни именки („храна“, „пијалак“, „птица“, „риба“, „дрво“, „овошје“, „актер“). Вистинските имиња од повеќе зборови („Бела мечка“, „Црн Дрим“, „Шар Планина“) СЕ валидни.",
    "ВАЖНО: не одбивај вистински поим само затоа што е мал или помалку познат. Секој вистински град, село, река, планина, држава, животно и растение е валиден, вклучително мали балкански места („Госпич“, „Книн“, „Чачак“, „Ниш“, „Печ“, „Бихаќ“, „Требиње“).",
    "Прифати варијанти на пишување со ч/ќ, џ/ѓ, љ/лј, њ/нј: „Госпиќ“ = „Госпич“, „Пеќ“ = „Печ“, „Ѓаковица“ = „Ђаковица“. Разликата во буквата не е причина за false кога поимот е вистински. Само измислен или бесмислен збор е false.",
    "Прифати странски имиња со различно разделување или транскрипција: „Уланбатор“ = „Улан Батор“, „Уланбатур“ = „Улан Батор“, „Шриланка“ = „Шри Ланка“, „Новисад“ = „Нови Сад“, „Саопауло“ = „Сао Пауло“, „Аирес“ = „Ајрес“. Ако во одговорот препознаваш вистинско место, валиден е дури и со една погрешна буква.",
    "Прифати ги сите членови на животинското царство (птици вклучително „ној“, риби, инсекти, влекачи, водоземци, мекотели, ракови) и сите растенија (дрвја, цвеќиња, билки, зачини, овошје, зеленчук, житарици).",
    "За географија прифати и кратко/разговорно и официјално име: „Шара“ и „Шар Планина“, „Пелистер“ и „Баба“, „Македонија“ и „Северна Македонија“.",
    "Ако категоријата не е еден од горенаведените идентификатори туку слободен македонски назив (на пример „Позната личност“, „Филм / Серија“, „Спорт / Клуб“, „Бренд“, „Храна“), процени дали одговорот очигледно припаѓа на таа категорија.",
    `Категории: ${Object.entries(CATEGORY_NAMES)
      .map(([id, name]) => `${id} = ${name}`)
      .join(", ")}.`,
    'Одговори со JSON во формат: {"results":[{"id":0,"valid":true},{"id":1,"valid":false}]}',
  ].join("\n");

  const userPrompt = language === "en" ? englishUserPrompt(letter, entries) : mkPrompt;
  const systemPrompt = language === "en" ? ENGLISH_SYSTEM_PROMPT : SYSTEM_PROMPT;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(GROQ_ENDPOINT, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        // Strictly factual and repeatable: no sampling, no creative leniency.
        temperature: 0,
        // The hosted models are reasoning models: the budget must cover their
        // thinking plus the JSON, otherwise the reply arrives empty.
        reasoning_effort: "low",
        max_tokens: 2048,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: systemPrompt },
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

    if (typeof content !== "string" || !content.trim()) return null;

    return readVerdicts(content, entries);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * One request for the whole round, with a fallback model when the first one
 * errors or returns nothing usable.
 */
async function groqVerdicts(
  letter: string,
  entries: readonly Entry[],
  deadline: number,
  language: Language,
): Promise<Map<number, boolean> | null> {
  if (entries.length === 0) return null;

  for (const model of GROQ_MODELS) {
    const remaining = deadline - Date.now();
    if (remaining < 800) break;

    const verdicts = await groqAttempt(
      model,
      letter,
      entries,
      Math.min(GROQ_TIMEOUT_MS, remaining),
      language,
    );
    if (verdicts && verdicts.size > 0) return verdicts;
  }

  return null;
}

/* -------------------------------------------------------------------------- */
/* Fallback: Wikipedia search                                                 */
/* -------------------------------------------------------------------------- */

type WikiPage = { title?: string; extract?: string; snippet?: string };
type WikiSearchHit = { title?: string };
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

/** Search with intro extracts in one request (the generator search API). */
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

/** Plain title search, for when the generator finds no article to read. */
function listSearchUrl(host: string, term: string): string {
  const url = new URL(`${host}/w/api.php`);
  url.searchParams.set("action", "query");
  url.searchParams.set("format", "json");
  url.searchParams.set("formatversion", "2");
  url.searchParams.set("list", "search");
  url.searchParams.set("srsearch", term);
  url.searchParams.set("srnamespace", "0");
  url.searchParams.set("srlimit", "3");
  return url.toString();
}

/** One page's description and intro, by exact title. */
function summaryUrl(host: string, term: string): string {
  return `${host}/api/rest_v1/page/summary/${encodeURIComponent(term.replace(/ /g, "_"))}`;
}

function cacheKey(entry: Entry, letter: string, language: Language): string {
  return `${language}\u0000${entry.category}\u0000${letter}\u0000${entry.normalized}`;
}

async function fetchJson<T>(
  url: string,
  timeoutMs: number,
  accept = "application/json",
): Promise<T | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(url, {
      headers: { Accept: accept, "User-Agent": WIKI_USER_AGENT },
      signal: controller.signal,
    });

    if (!response.ok) return null;
    return (await response.json()) as T;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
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
  const data = await fetchJson<{ query?: { pages?: WikiPage[] } }>(
    searchUrl(host, answer),
    timeoutMs,
  );

  if (!data) return null;

  const pages = data.query?.pages;

  // The search itself ran: no article means the answer is not a real term.
  if (!Array.isArray(pages) || pages.length === 0) {
    // The generator found nothing; list=search still may, e.g. for a name
    // written one letter off ("Уланбатур" → "Улан Батор").
    const hits = await fetchJson<{ query?: { search?: WikiSearchHit[] } }>(
      listSearchUrl(host, answer),
      Math.max(700, Math.floor(timeoutMs / 2)),
    );
    if (!hits) return null;

    const titles = (hits.query?.search ?? [])
      .map((hit) => hit.title)
      .filter((title): title is string => typeof title === "string")
      .slice(0, 2);

    if (titles.length === 0) return false;

    for (const title of titles) {
      const lookup = await fetchJson<WikiSummary>(
        summaryUrl(host, title),
        Math.max(700, Math.floor(timeoutMs / 2)),
      );
      if (!lookup) continue;
      const summary = `${lookup.title ?? ""} ${lookup.description ?? ""} ${lookup.extract ?? ""}`;
      if (lookup.type === "disambiguation" || !summary.trim()) continue;
      return confirmsCategory(summary, category);
    }

    return false;
  }

  const page = pickPage(pages, answer);
  if (!page) {
    // Nothing with a matching title: read the first extract, which is the
    // article Wikipedia considers closest to the search.
    const first = pages.find((candidate) => typeof candidate.extract === "string" && candidate.extract.trim());
    if (!first?.extract) return false;
    return confirmsCategory(first.extract, category);
  }

  const extract = typeof page.extract === "string" ? page.extract.trim() : "";
  if (!extract) return null;

  return confirmsCategory(extract, category);
}

/** English search for a Latin-transliterated Balkan/world place name. */
async function englishVerdict(entry: Entry, timeoutMs: number): Promise<boolean | null> {
  const keywords = ENGLISH_KEYWORDS[entry.category];
  if (!keywords) return null;

  const term = latinize(entry.normalized);
  if (!term || term.length < 3) return null;

  const data = await fetchJson<{ query?: { pages?: WikiPage[] } }>(
    searchUrl(WIKI_ENGLISH_HOST, term),
    timeoutMs,
  );
  if (!data) return null;

  const pages = data.query?.pages ?? [];
  const page = pickPage(pages, term) ?? pages[0];
  const extract = typeof page?.extract === "string" ? page.extract.trim() : "";
  if (!extract) return null;

  const text = normalizeTerm(extract);
  return keywords.some((keyword) => new RegExp(`(^| )${escapeRegExp(keyword)}`, "u").test(text));
}

/** Category words that an English Wikipedia intro uses for plant and animal. */
const EN_WIKI_KEYWORDS: Record<string, readonly string[]> = {
  ...ENGLISH_KEYWORDS,
  rastenie: [
    "plant",
    "tree",
    "flower",
    "shrub",
    "herb",
    "fruit",
    "vegetable",
    "cereal",
    "species",
    "genus",
    "cultivar",
    "crop",
    "melon",
    "vine",
    "perennial",
    "annual",
  ],
  zivotno: [
    "animal",
    "bird",
    "fish",
    "insect",
    "mammal",
    "reptile",
    "amphibian",
    "species",
    "taxon",
    "cat",
    "predator",
    "wild",
    "felid",
  ],
};

/** English answer checked on the English Wikipedia against the category words. */
async function englishTermVerdict(entry: Entry, timeoutMs: number): Promise<boolean | null> {
  const keywords = EN_WIKI_KEYWORDS[entry.category];
  // A custom room category has no keyword list, so Wikipedia cannot prove it.
  if (!keywords) return null;

  const term = entry.normalized;
  if (!term || term.length < 3) return null;

  const data = await fetchJson<{ query?: { pages?: WikiPage[] } }>(
    searchUrl(WIKI_ENGLISH_HOST, term),
    timeoutMs,
  );
  if (!data) return null;

  const matches = (text: string) =>
    keywords.some((keyword) =>
      new RegExp(`(^| )${escapeRegExp(keyword)}`, "u").test(normalizeTerm(text)),
    );

  const pages = data.query?.pages ?? [];

  // The generator found nothing: a plain title search still may, and the
  // summary of the best hit decides.
  if (pages.length === 0) {
    const hits = await fetchJson<{ query?: { search?: WikiSearchHit[] } }>(
      listSearchUrl(WIKI_ENGLISH_HOST, term),
      Math.max(700, Math.floor(timeoutMs / 2)),
    );
    if (!hits) return null;

    const title = (hits.query?.search ?? [])
      .map((hit) => hit.title)
      .find((value): value is string => typeof value === "string");
    if (!title) return false;

    const lookup = await fetchJson<WikiSummary>(
      summaryUrl(WIKI_ENGLISH_HOST, title),
      Math.max(700, Math.floor(timeoutMs / 2)),
    );
    if (!lookup) return null;
    if (lookup.type === "disambiguation") return false;

    return matches(`${lookup.title ?? ""} ${lookup.description ?? ""} ${lookup.extract ?? ""}`);
  }

  const page = pickPage(pages, term) ?? pages[0];
  const extract = typeof page?.extract === "string" ? page.extract.trim() : "";
  if (!extract) return null;

  return matches(extract);
}

/**
 * One lookup per answer: the Macedonian wiki first, then the spelling and
 * spacing variants („Госпиќ“ → „Госпич“, „Уланбатур“ → „Улан Батор“), the
 * Serbian wiki, which carries most Balkan place names, and finally an English
 * search of the Latin form. A wrong-looking letter must never turn a real town
 * into a rejection. An English round searches the English Wikipedia directly.
 */
async function wikiVerdict(
  entry: Entry,
  timeoutMs: number,
  language: Language = "mk",
): Promise<boolean | null> {
  if (language === "en") return englishTermVerdict(entry, Math.min(timeoutMs, WIKI_TIMEOUT_MS));

  // A custom category has no keyword list of its own, so the search API cannot
  // prove the fit: the article's own summary has to.
  if (!isClassicCategory(entry.category)) {
    return customCategoryVerdict(entry, Math.min(timeoutMs, 2500));
  }

  const terms = Array.from(
    new Set([
      entry.normalized,
      ...spacingVariants(entry.normalized),
      ...spellingVariants(entry.normalized),
    ]),
  ).slice(0, 4);

  const attempts: Array<{ host: string; term: string }> = [];
  for (const term of terms) attempts.push({ host: WIKI_HOSTS[0], term });
  attempts.push({ host: WIKI_HOSTS[1], term: entry.normalized });
  for (const term of terms.slice(0, 2)) attempts.push({ host: WIKI_HOSTS[1], term });

  const startedAt = Date.now();
  const perRequest = Math.max(700, Math.floor(timeoutMs / 3));
  let failed = false;

  for (const attempt of attempts.slice(0, 6)) {
    if (Date.now() - startedAt > timeoutMs) break;

    const verdict = await searchVerdict(attempt.host, attempt.term, entry.category, perRequest);
    if (verdict === true) return true;
    if (verdict === null) failed = true;
  }

  if (GEOGRAPHY_CATEGORIES.has(entry.category)) {
    const english = await englishVerdict(entry, Math.max(800, perRequest));
    if (english === true) return true;
    if (english === null) failed = true;
  }

  // No article under any spelling is a rejection; a broken request is not.
  return failed ? null : false;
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
  const terms = [entry.normalized, ...spellingVariants(entry.normalized)].slice(0, 2);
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

/* -------------------------------------------------------------------------- */
/* Structured entity lookup: Wikidata                                         */
/* -------------------------------------------------------------------------- */

/**
 * Wikipedia search answers „is there an article about this?“; Wikidata answers
 * „is this a *city* / *river* / *taxon*?“, which is what the category actually
 * asks. It matters for the long tail: a small village with a one-line article,
 * a Macedonian name that differs from the article title, or a taxon whose
 * article is filed under its Latin name.
 *
 * Every check here is best-effort. `true` / `false` are verdicts, `null` means
 * the lookup itself failed and the next stage should decide.
 */
const WIKIDATA_API = "https://www.wikidata.org/w/api.php";
const WIKIDATA_TIMEOUT_MS = 2400;
/** Wikidata's "Wikimedia disambiguation page" class. */
const DISAMBIGUATION_QID = "Q4167410";

type WikidataHit = { id?: string; label?: string; description?: string };
type WikidataSnak = { mainsnak?: { datavalue?: { value?: { id?: string } | string } } };
type WikidataEntity = {
  id?: string;
  claims?: Record<string, WikidataSnak[]>;
  labels?: Record<string, { value?: string }>;
  descriptions?: Record<string, { value?: string }>;
};

/** Wikidata classes (`P31`) and description words that satisfy a category. */
type EntityMatch = { qids: ReadonlySet<string>; keywords: readonly string[] };

const ENTITY_MATCHES: Record<string, EntityMatch> = {
  drzava: {
    qids: new Set(["Q6256", "Q3624078", "Q7275", "Q148837", "Q3024240", "Q133442"]),
    keywords: ["country", "sovereign state", "republic", "kingdom", "principality"],
  },
  grad: {
    // city, town, village, big city, human settlement, municipality, capital
    qids: new Set(["Q515", "Q3957", "Q532", "Q1549591", "Q486972", "Q15284", "Q183342", "Q5119"]),
    keywords: ["city", "town", "village", "municipality", "settlement", "capital"],
  },
  reka: {
    // river, stream, watercourse
    qids: new Set(["Q4022", "Q47521", "Q12280"]),
    keywords: ["river", "stream", "watercourse", "tributary"],
  },
  planina: {
    // mountain, hill, mountain range, peak
    qids: new Set(["Q8502", "Q54050", "Q46831", "Q10966166"]),
    keywords: ["mountain", "hill", "peak", "range", "massif"],
  },
  zivotno: {
    // animal, taxon
    qids: new Set(["Q729", "Q16521"]),
    keywords: ["animal", "taxon", "species", "bird", "fish", "insect", "mammal", "reptile", "amphibian"],
  },
  rastenie: {
    // plant, taxon
    qids: new Set(["Q756", "Q16521"]),
    keywords: ["plant", "taxon", "species", "tree", "flower", "shrub", "herb", "fruit"],
  },
};

/** Free-text room categories that still name a known kind of thing. */
const ENTITY_CONTEXT: ReadonlyArray<{ test: RegExp; match: EntityMatch }> = [
  {
    test: /личност|познат|славн/,
    match: { qids: new Set(["Q5"]), keywords: ["human", "person", "politician", "actor", "singer", "writer"] },
  },
  {
    test: /филм|сериј/,
    match: {
      qids: new Set(["Q11424", "Q5398426", "Q1261214", "Q24856"]),
      keywords: ["film", "television series", "television programme"],
    },
  },
  {
    test: /храна|пијалак|јадење|десерт/,
    match: {
      qids: new Set(["Q2095", "Q746549", "Q40050", "Q26874972", "Q25403900"]),
      keywords: [
        "food",
        "dish",
        "drink",
        "beverage",
        "dessert",
        "confection",
        "pastry",
        "cake",
        "bread",
        "sweet",
        "snack",
        "spice",
        "soup",
        "salad",
        "cheese",
        "fruit",
        "vegetable",
        "cereal",
      ],
    },
  },
  {
    test: /бренд|марка|компаниј/,
    match: {
      qids: new Set(["Q431289", "Q4830453", "Q6881511", "Q891723"]),
      keywords: ["brand", "trademark", "company", "business", "enterprise"],
    },
  },
  {
    test: /спорт|клуб|тим/,
    match: {
      qids: new Set(["Q847017", "Q4438121", "Q12973014"]),
      keywords: ["sports club", "club", "team", "sport"],
    },
  },
  {
    test: /предмет|алат|уред/,
    match: {
      qids: new Set(["Q39546", "Q1183543", "Q210729"]),
      keywords: ["tool", "device", "instrument", "implement", "machine"],
    },
  },
];

function entityMatch(category: string, language: Language = "mk"): EntityMatch | null {
  const classic = ENTITY_MATCHES[category];
  if (classic) return classic;
  if (language === "en") return null;

  const key = normalizeTerm(category);
  if (!key) return null;
  return ENTITY_CONTEXT.find((entry) => entry.test.test(key))?.match ?? null;
}

async function wikidataSearch(
  term: string,
  language: string,
  timeoutMs: number,
): Promise<WikidataHit[] | null> {
  const url = new URL(WIKIDATA_API);
  url.searchParams.set("action", "wbsearchentities");
  url.searchParams.set("format", "json");
  url.searchParams.set("formatversion", "2");
  url.searchParams.set("type", "item");
  url.searchParams.set("language", language);
  url.searchParams.set("uselang", language);
  url.searchParams.set("limit", "3");
  url.searchParams.set("search", term);

  const data = await fetchJson<{ search?: WikidataHit[] }>(url.toString(), timeoutMs);
  if (!data) return null;
  return Array.isArray(data.search) ? data.search : [];
}

async function wikidataEntities(
  ids: readonly string[],
  timeoutMs: number,
): Promise<Record<string, WikidataEntity> | null> {
  const url = new URL(WIKIDATA_API);
  url.searchParams.set("action", "wbgetentities");
  url.searchParams.set("format", "json");
  url.searchParams.set("formatversion", "2");
  url.searchParams.set("props", "claims|labels|descriptions");
  url.searchParams.set("languages", "mk|sr|hr|en");
  url.searchParams.set("ids", ids.join("|"));

  const data = await fetchJson<{ entities?: Record<string, WikidataEntity> }>(
    url.toString(),
    timeoutMs,
  );
  if (!data) return null;
  return data.entities && typeof data.entities === "object" ? data.entities : null;
}

/** Instance-of (`P31`) ids of one entity. */
function instanceOf(entity: WikidataEntity): string[] {
  return (entity.claims?.P31 ?? [])
    .map((snak) => snak.mainsnak?.datavalue?.value)
    .map((value) => (value && typeof value === "object" ? value.id : undefined))
    .filter((id): id is string => typeof id === "string");
}

/**
 * Search Wikidata in Macedonian, then Serbian/Croatian spellings, then the
 * Latin transliteration (English), and check the candidates' classes.
 */
async function wikidataVerdict(
  entry: Entry,
  timeoutMs: number,
  language: Language = "mk",
): Promise<boolean | null> {
  const match = entityMatch(entry.category, language);
  if (!match) return null;

  const terms: Array<{ term: string; language: string }> =
    language === "en"
      ? [{ term: entry.normalized, language: "en" }]
      : [{ term: entry.normalized, language: "mk" }];
  if (language === "mk") {
    for (const variant of spellingVariants(entry.normalized).concat(
      spacingVariants(entry.normalized),
    )) {
      terms.push({ term: variant, language: "mk" });
    }
    const latin = cyrillicToLatin(entry.normalized);
    if (latin && latin !== entry.normalized) terms.push({ term: latin, language: "en" });
  }

  const startedAt = Date.now();
  const perRequest = Math.max(700, Math.min(WIKIDATA_TIMEOUT_MS, Math.floor(timeoutMs / 2)));
  const ids: string[] = [];
  let answered = false;

  for (const item of terms.slice(0, 4)) {
    if (Date.now() - startedAt > timeoutMs) break;

    const hits = await wikidataSearch(item.term, item.language, perRequest);
    if (hits === null) continue;
    answered = true;

    for (const hit of hits) {
      if (typeof hit.id === "string" && !ids.includes(hit.id)) ids.push(hit.id);
    }
    if (ids.length >= 3) break;
  }

  if (!answered) return null;
  if (ids.length === 0) return false;

  const entities = await wikidataEntities(ids.slice(0, 3), perRequest);
  if (!entities) return null;

  let sawEntity = false;
  for (const entity of Object.values(entities)) {
    if (!entity || typeof entity !== "object") continue;
    sawEntity = true;

    const classes = instanceOf(entity);
    // A disambiguation item names no single thing, so it proves nothing.
    if (classes.includes(DISAMBIGUATION_QID)) continue;
    if (classes.some((id) => match.qids.has(id))) return true;

    // Fall back on the entity's own description, which is one short sentence
    // such as "city in northern Serbia" or "species of bird".
    const text = [
      ...Object.values(entity.labels ?? {}).map((label) => label?.value ?? ""),
      ...Object.values(entity.descriptions ?? {}).map((description) => description?.value ?? ""),
    ]
      .join(" ")
      .toLowerCase();

    if (match.keywords.some((keyword) => text.includes(keyword))) return true;
  }

  return sawEntity ? false : null;
}

/* -------------------------------------------------------------------------- */
/* Verdict cache and in-flight deduplication                                  */
/* -------------------------------------------------------------------------- */

const verdictCache = new Map<string, boolean>();
const VERDICT_CACHE_LIMIT = 4000;

/** One lookup per key, shared by every request that asks for it meanwhile. */
const inFlight = new Map<string, Promise<boolean | null>>();

type Deferred = { promise: Promise<boolean | null>; resolve: (value: boolean | null) => void };

function defer(): Deferred {
  let resolve!: (value: boolean | null) => void;
  const promise = new Promise<boolean | null>((next) => {
    resolve = next;
  });
  return { promise, resolve };
}

function remember(key: string, valid: boolean): void {
  if (verdictCache.size >= VERDICT_CACHE_LIMIT) {
    const oldest = verdictCache.keys().next();
    if (!oldest.done) verdictCache.delete(oldest.value);
  }
  verdictCache.set(key, valid);
}

/**
 * English remaining answers: the English Wikipedia first, Wikidata second.
 * A few lookups run at once, so a cold six-answer round stays inside the
 * route budget instead of waiting for one entry at a time.
 */
async function englishRemainingVerdicts(
  entries: readonly Entry[],
  startedAt: number,
): Promise<Map<number, boolean>> {
  const verdicts = new Map<number, boolean>();
  const concurrency = 4;

  for (let index = 0; index < entries.length; index += concurrency) {
    if (Date.now() - startedAt > TOTAL_TIMEOUT_MS - 1500) break;

    const group = entries.slice(index, index + concurrency);
    const results = await Promise.all(
      group.map(async (entry) => {
        const wiki = await englishTermVerdict(entry, WIKI_TIMEOUT_MS);
        if (wiki !== null) return [entry.id, wiki] as const;

        const entity = await wikidataVerdict(entry, WIKIDATA_TIMEOUT_MS, "en");
        return entity === null ? null : ([entry.id, entity] as const);
      }),
    );

    for (const result of results) {
      if (result) verdicts.set(result[0], result[1]);
    }
  }

  return verdicts;
}

/* -------------------------------------------------------------------------- */

export async function POST(request: Request) {
  if (rateLimited(`verify:${clientKey(request)}`, 30, 60_000)) {
    return NextResponse.json({ error: "rate-limited" }, { status: 429, headers: { "Retry-After": "60" } });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "invalid-json" }, { status: 400 });
  }

  const rawLetter = (body as { letter?: unknown } | null)?.letter;
  const letter = typeof rawLetter === "string" ? rawLetter.trim().toUpperCase() : "";
  const language: Language = (body as { lang?: unknown } | null)?.lang === "en" ? "en" : "mk";

  if (letter.length !== 1 || !lettersFor(language).includes(letter)) {
    return NextResponse.json({ error: "invalid-letter" }, { status: 400 });
  }

  const entries = parseEntries(body, letter, language);
  if (!entries) {
    return NextResponse.json({ error: "invalid-entries" }, { status: 400 });
  }

  const startedAt = Date.now();
  const verdicts = new Map<number, boolean>();

  // 1. Local rules and cache: no network for category tautologies, generic
  //    class nouns, dictionary words or a word this process already judged.
  //    Words a room approved with „Одобри“ were stored in verified_words, so
  //    they are accepted for everyone, in the daily challenge too.
  const learned = await findVerifiedWords(
    entries.map((entry) => ({ category: entry.category, word: entry.normalized })),
    language,
    1500,
  );

  const fresh: Entry[] = [];
  const shared: Array<{ entry: Entry; result: Promise<boolean | null> }> = [];
  const deferred = new Map<number, Deferred>();

  for (const entry of entries) {
    // The generic-noun list and the static dictionary are Macedonian only.
    if (language === "mk" && isGenericAnswer(entry.normalized)) {
      verdicts.set(entry.id, false);
      continue;
    }

    const known =
      isClassicCategory(entry.category) &&
      (language === "en"
        ? isEnglishDictionaryWord(entry.category, entry.normalized)
        : isDictionaryWord(entry.category as CategoryId, normalizeAnswer(entry.answer)));

    if (known) {
      verdicts.set(entry.id, true);
      continue;
    }

    if (isLearned(learned, entry.category, entry.normalized, language)) {
      verdicts.set(entry.id, true);
      continue;
    }

    const key = cacheKey(entry, letter, language);
    const cached = verdictCache.get(key);
    if (cached !== undefined) {
      verdicts.set(entry.id, cached);
      continue;
    }

    const pending = inFlight.get(key);
    if (pending) {
      shared.push({ entry, result: pending });
      continue;
    }

    const created = defer();
    inFlight.set(key, created.promise);
    deferred.set(entry.id, created);
    fresh.push(entry);
  }

  // 2. One model request for every uncached answer of the round.
  if (fresh.length > 0) {
    const llmVerdicts = await groqVerdicts(letter, fresh, startedAt + TOTAL_TIMEOUT_MS, language);

    // 2b. The model rejected a real-looking word. Losing a point on a real
    //     village or species is worse than one extra request, so a rejection is
    //     double-checked against Wikidata's entity classes.
    if (llmVerdicts) {
      const contested = fresh.filter(
        (entry) => llmVerdicts.get(entry.id) === false && entry.normalized.length >= 4,
      );

      for (const entry of contested) {
        if (Date.now() - startedAt > TOTAL_TIMEOUT_MS - 1500) break;
        const checked = await wikidataVerdict(entry, 1800, language);
        if (checked === true) llmVerdicts.set(entry.id, true);
      }
    }

    // 3. Whatever the model could not judge goes to Wikidata's entity check and
    //    then to the free Wikipedia search.
    const remaining = fresh.filter((entry) => !llmVerdicts?.has(entry.id));
    const wikiVerdicts = new Map<number, boolean>();

    if (remaining.length > 0 && language === "en") {
      const english = await englishRemainingVerdicts(remaining, startedAt);
      for (const [id, valid] of english) wikiVerdicts.set(id, valid);
    } else if (remaining.length > 0) {
      const budget = Math.max(
        800,
        Math.min(WIKI_TIMEOUT_MS, TOTAL_TIMEOUT_MS - (Date.now() - startedAt)),
      );
      const perEntry = Math.max(900, Math.floor(budget / Math.max(1, remaining.length)));

      // Sequential on purpose: Wikimedia rate-limits bursts.
      for (const entry of remaining) {
        if (Date.now() - startedAt > TOTAL_TIMEOUT_MS - 500) break;

        const entity = await wikidataVerdict(
          entry,
          Math.min(WIKIDATA_TIMEOUT_MS, Math.max(800, Math.floor(perEntry / 2))),
          language,
        );
        if (entity === true) {
          wikiVerdicts.set(entry.id, true);
          continue;
        }

        const valid = await wikiVerdict(entry, Math.min(perEntry, WIKI_TIMEOUT_MS), language);
        if (valid !== null) wikiVerdicts.set(entry.id, valid);
        else if (entity === false) wikiVerdicts.set(entry.id, false);
      }
    }

    for (const entry of fresh) {
      const valid = llmVerdicts?.get(entry.id) ?? wikiVerdicts.get(entry.id) ?? null;
      const key = cacheKey(entry, letter, language);
      const created = deferred.get(entry.id);

      if (valid !== null) {
        verdicts.set(entry.id, valid);
        remember(key, valid);
      }

      created?.resolve(valid);
      inFlight.delete(key);
    }
  }

  // 4. Concurrent requests that asked for a word already being checked reuse it.
  for (const { entry, result } of shared) {
    const valid = await result;
    if (valid !== null) verdicts.set(entry.id, valid);
  }

  if (verdicts.size === 0) {
    // Neither the LLM nor Wikipedia could run: the client marks the answers
    // as unverified rather than rejected.
    return unavailable();
  }

  const results: Verdict[] = [];
  for (const entry of entries) {
    const valid = verdicts.get(entry.id);
    if (valid === undefined) continue;
    results.push({ category: entry.category, answer: entry.normalized, valid });
  }

  return NextResponse.json({ status: "verified", results }, { status: 200 });
}
