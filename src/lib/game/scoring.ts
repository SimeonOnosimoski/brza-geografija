import { DAILY_CATEGORIES, POINTS } from "./constants";
import { formatStopwatch } from "./daily";
import { isDictionaryWord } from "./dictionary";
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
  gold: { label: "Златен", points: POINTS.gold, emoji: "🟨" },
  silver: { label: "Сребрен", points: POINTS.silver, emoji: "⬜" },
  bronze: { label: "Бронзен", points: POINTS.bronze, emoji: "🟫" },
  miss: { label: "Неточно", points: POINTS.miss, emoji: "⬛" },
  invalid: { label: "Невалидно", points: POINTS.miss, emoji: "⬛" },
};

export const REASON_LABELS: Record<ScoreReason, string> = {
  match: "Најдено во речникот",
  verified: "Потврдено од проверката — редок збор",
  confirmed: "Потврдено од проверката — стандарден збор",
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
 * 10 silver - starts with the daily letter and is a common dictionary word
 *  5 bronze - a *valid* repeat of a word already used in another category
 *  0 miss   - empty, wrong starting letter, or unknown and awaiting the
 *             server-side check (reason "unverified", needsVerification)
 *  0 invalid - fewer than two letters, so it can never score
 *
 * Gold (15) is reserved for rare words that the API confirms, so players are
 * never rewarded for typing something the dictionary does not know.
 * A duplicate is only downgraded to bronze once the word is confirmed valid.
 */
export function scoreAnswers(
  answers: Record<string, string>,
  letter: string,
  categories: readonly Category[] = DAILY_CATEGORIES,
): ScoredAnswer[] {
  const normalizedByCategory = new Map<string, string>();
  const occurrences = new Map<string, number>();

  for (const category of categories) {
    const normalized = normalizeAnswer(answers[category.id] ?? "");
    normalizedByCategory.set(category.id, normalized);

    if (normalized.length >= MIN_ANSWER_LENGTH) {
      occurrences.set(normalized, (occurrences.get(normalized) ?? 0) + 1);
    }
  }

  return categories.map((category) => {
    // Display and scoring both use the Cyrillic form, so "Skopje" and
    // "Скопје" read and score the same.
    const text = transliterate(answers[category.id] ?? "").trim();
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

    if (getStartingLetter(text) !== letter) {
      return {
        ...base,
        tier: "miss" as const,
        points: POINTS.miss,
        reason: "wrong-letter" as const,
      };
    }

    // A dictionary hit is a validated word; a repeat is only then downgraded.
    if (isDictionaryWord(category.id, normalized)) {
      return isDuplicate
        ? {
            ...base,
            tier: "bronze" as const,
            points: POINTS.bronze,
            reason: "duplicate" as const,
          }
        : { ...base, tier: "silver" as const, points: POINTS.silver, reason: "match" as const };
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
 * Second pass: fold in the server verdicts.
 *
 * A word the API confirms is only as good as one the dictionary knows, unless
 * it is genuinely uncommon:
 *
 * valid && rare      - an original, uncommon word: gold, 15
 * valid && !rare     - an everyday word: silver, 10 (same as a dictionary hit)
 * valid + duplicate  - bronze, 5, however rare the word is
 * !valid             - gibberish or wrong category: 0, "rejected"
 * missing            - the check failed or timed out: 0, "unverified", so the
 *                      results screen still renders cleanly
 */
export function applyVerification(
  answers: readonly ScoredAnswer[],
  verdicts: ReadonlyMap<string, VerificationVerdict> | null,
): ScoredAnswer[] {
  return answers.map((answer) => {
    if (!answer.needsVerification) return answer;

    const verdict = verdicts?.get(answer.categoryId);

    if (!verdict || !verdict.valid) {
      return {
        ...answer,
        tier: "miss" as const,
        points: POINTS.miss,
        reason: verdict ? ("rejected" as const) : ("unverified" as const),
        needsVerification: false,
      };
    }

    // Confirmed valid, so a repeat only earns the duplicate score.
    if (answer.isDuplicate) {
      return {
        ...answer,
        tier: "bronze" as const,
        points: POINTS.bronze,
        reason: "duplicate" as const,
        needsVerification: false,
      };
    }

    if (verdict.rare) {
      return {
        ...answer,
        tier: "gold" as const,
        points: POINTS.gold,
        reason: "verified" as const,
        needsVerification: false,
      };
    }

    // Standard, everyday word: the same 10 a dictionary hit earns.
    return {
      ...answer,
      tier: "silver" as const,
      points: POINTS.silver,
      reason: "confirmed" as const,
      needsVerification: false,
    };
  });
}

export function sumPoints(answers: readonly ScoredAnswer[]): number {
  return answers.reduce((total, answer) => total + answer.points, 0);
}

/** Spoiler-free summary for the clipboard, with the daily rank when known. */
export function buildShareText(options: {
  dayNumber: number;
  totalScore: number;
  elapsedMs: number;
  answers: readonly ScoredAnswer[];
  rank?: number | null;
}): string {
  const squares = options.answers.map((answer) => TIER_META[answer.tier].emoji).join("");
  const rank = options.rank != null ? ` | #${options.rank} денес` : "";
  return [
    `Брза географија #${options.dayNumber} — ${options.totalScore} поени (${formatStopwatch(options.elapsedMs)})${rank}`,
    squares,
  ].join("\n");
}
