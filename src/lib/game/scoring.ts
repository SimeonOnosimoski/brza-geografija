import { type Language, translate } from "@/lib/i18n";
import { DAILY_CATEGORIES, POINTS, SPEED_BONUS } from "./constants";
import { formatStopwatch } from "./daily";
import { isDictionaryWord } from "./dictionary";
import { isEnglishDictionaryWord } from "./dictionaryEn";
import { verdictFor } from "./verifyClient";
import { getStartingLetter, normalizeAnswer } from "./normalize";
import { transliterate } from "./transliterate";
import type {
  Category,
  ScoredAnswer,
  ScoreReason,
  ScoreTier,
  VerificationVerdict,
} from "./types";

/** A one-letter "answer" is never a word, so it cannot score at all. */
export const MIN_ANSWER_LENGTH = 2;

export const TIER_META: Record<
  ScoreTier,
  { label: string; points: number; emoji: string }
> = {
  valid: { label: "Точен", points: POINTS.valid, emoji: "🟩" },
  duplicate: { label: "Повторен", points: POINTS.duplicate, emoji: "🟫" },
  miss: { label: "Неточно", points: POINTS.miss, emoji: "⬛" },
  invalid: { label: "Невалидно", points: POINTS.miss, emoji: "⬛" },
};

export const REASON_LABELS: Record<ScoreReason, string> = {
  match: "Најдено во речникот",
  verified: "Потврдено од проверката",
  rejected: "Не е потврдено како валиден збор за категоријата",
  unverified: "Не е во речникот и проверката не беше достапна",
  duplicate: "Истиот збор е употребен во друга категорија",
  empty: "Нема одговор",
  "wrong-letter": "Не започнува со бараната буква",
  "too-short": "Прекраток одговор — потребни се барем 2 букви",
};

/**
 * First pass, fully local.
 *
 * Validation always comes first: empty, too-short and wrong-letter answers are
 * rejected before any point can be awarded, and only a word the dictionary
 * knows (or the server later confirms) is eligible for points.
 *
 * 10 valid   - starts with the daily letter and is a valid word
 *  0 miss    - empty, wrong starting letter, or unknown and awaiting the
 *              server-side check (reason "unverified", needsVerification)
 *  0 invalid - fewer than two letters, so it can never score
 *
 * Duplicates are only annotated here (`isDuplicate`); their points are settled
 * by `applyDuplicates` once every answer has a verdict, so a rejected twin
 * never costs a valid answer its 10.
 */
export function scoreAnswers(
  answers: Record<string, string>,
  letter: string,
  categories: readonly Category[] = DAILY_CATEGORIES,
  language: Language = "mk",
): ScoredAnswer[] {
  const normalizedByCategory = new Map<string, string>();
  const occurrences = new Map<string, number>();

  for (const category of categories) {
    const normalized = normalizeAnswer(answers[category.id] ?? "", language);
    normalizedByCategory.set(category.id, normalized);

    if (normalized.length >= MIN_ANSWER_LENGTH) {
      occurrences.set(normalized, (occurrences.get(normalized) ?? 0) + 1);
    }
  }

  return categories.map((category) => {
    // Macedonian display and scoring both use the Cyrillic form, so "Skopje"
    // and "Скопје" read and score the same. English keeps the typed Latin text.
    const raw = answers[category.id] ?? "";
    const text = (language === "en" ? raw : transliterate(raw)).trim();
    const normalized = normalizedByCategory.get(category.id) ?? "";
    const isDuplicate =
      normalized.length >= MIN_ANSWER_LENGTH && (occurrences.get(normalized) ?? 0) > 1;
    const base = {
      categoryId: category.id,
      categoryName: category.name,
      text,
      normalized,
      needsVerification: false,
      isDuplicate,
    };

    if (!normalized) {
      return { ...base, tier: "miss" as const, points: POINTS.miss, reason: "empty" as const };
    }

    // Reject before anything else can award points.
    if (normalized.length < MIN_ANSWER_LENGTH) {
      return {
        ...base,
        tier: "invalid" as const,
        points: POINTS.miss,
        reason: "too-short" as const,
      };
    }

    if (getStartingLetter(text, language) !== letter) {
      return {
        ...base,
        tier: "miss" as const,
        points: POINTS.miss,
        reason: "wrong-letter" as const,
      };
    }

    // Each language has its own static dictionary; everything else is checked.
    const known =
      language === "en"
        ? isEnglishDictionaryWord(category.id, normalized)
        : isDictionaryWord(category.id, normalized);
    if (known) {
      return { ...base, tier: "valid" as const, points: POINTS.valid, reason: "match" as const, isDuplicate: false };
    }

    // Not known locally: it stays at zero until the server confirms it.
    return {
      ...base,
      tier: "miss" as const,
      points: POINTS.miss,
      reason: "unverified" as const,
      needsVerification: true,
    };
  });
}

export function hasPendingVerification(answers: readonly ScoredAnswer[]): boolean {
  return answers.some((answer) => answer.needsVerification);
}

/**
 * Duplicate pass, run once every answer is either confirmed or rejected.
 *
 * Walking the categories in order, the first valid use of a word keeps its 10
 * points and each later valid use drops to 5. Validity is read from the tier,
 * not from the current score, so the pass is idempotent and a rejected twin
 * always gives the points back to the answer that actually earned them.
 */
export function applyDuplicates(answers: readonly ScoredAnswer[]): ScoredAnswer[] {
  const seen = new Set<string>();

  return answers.map((answer) => {
    if (answer.tier !== "valid" && answer.tier !== "duplicate") return answer;

    if (seen.has(answer.normalized)) {
      return {
        ...answer,
        tier: "duplicate" as const,
        points: POINTS.duplicate,
        isDuplicate: true,
      };
    }

    seen.add(answer.normalized);
    return {
      ...answer,
      tier: "valid" as const,
      points: POINTS.valid,
      isDuplicate: false,
    };
  });
}

/**
 * Second pass: fold in the server verdicts.
 *
 * valid   - confirmed by the check: 10, same as a dictionary hit
 * !valid  - gibberish or wrong category: 0, "rejected"
 * missing - the check failed or timed out: 0, "unverified", so the results
 *           screen still renders cleanly
 */
export function applyVerification(
  answers: readonly ScoredAnswer[],
  verdicts: ReadonlyMap<string, VerificationVerdict> | null,
  language: Language = "mk",
): ScoredAnswer[] {
  const verdicted = answers.map((answer) => {
    if (!answer.needsVerification) return answer;

    const verdict = verdictFor(verdicts, answer.categoryId, answer.normalized, language);

    if (!verdict || !verdict.valid) {
      return {
        ...answer,
        tier: "miss" as const,
        points: POINTS.miss,
        reason: verdict ? ("rejected" as const) : ("unverified" as const),
        needsVerification: false,
      };
    }

    return {
      ...answer,
      tier: "valid" as const,
      points: POINTS.valid,
      reason: "verified" as const,
      needsVerification: false,
    };
  });

  return applyDuplicates(verdicted);
}

export function sumPoints(answers: readonly ScoredAnswer[]): number {
  return answers.reduce((total, answer) => total + answer.points, 0);
}

/**
 * The 6/6 speed bonus: every category must have scored, then the clock decides
 * between 10 (under a minute) and 5 (under a minute and a half).
 */
export function computeSpeedBonus(
  answers: readonly ScoredAnswer[],
  elapsedMs: number,
): number {
  const allScored =
    answers.length === DAILY_CATEGORIES.length && answers.every((answer) => answer.points > 0);
  if (!allScored) return 0;

  const elapsed = Math.max(0, elapsedMs);
  if (elapsed < SPEED_BONUS.fastMs) return SPEED_BONUS.fast;
  if (elapsed < SPEED_BONUS.mediumMs) return SPEED_BONUS.medium;
  return 0;
}

/** Category points plus the speed bonus; 70 is the perfect round. */
export function totalWithBonus(answers: readonly ScoredAnswer[], speedBonus: number): number {
  return sumPoints(answers) + Math.max(0, speedBonus);
}

/** Spoiler-free summary for the clipboard, with the daily rank when known. */
export function buildShareText(options: {
  dayNumber: number;
  totalScore: number;
  elapsedMs: number;
  answers: readonly ScoredAnswer[];
  rank?: number | null;
  speedBonus?: number;
  language?: Language;
}): string {
  const language = options.language ?? "mk";
  const squares = options.answers.map((answer) => TIER_META[answer.tier].emoji).join("");
  const bonus = options.speedBonus
    ? translate(language, "shareBonus", { points: options.speedBonus })
    : "";
  const rank =
    options.rank != null ? translate(language, "shareRank", { rank: options.rank }) : "";
  return [
    translate(language, "shareDaily", {
      day: options.dayNumber,
      score: options.totalScore,
      time: formatStopwatch(options.elapsedMs),
      bonus,
      rank,
    }),
    squares,
  ].join("\n");
}
