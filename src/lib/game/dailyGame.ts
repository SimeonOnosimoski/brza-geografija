import type { Language } from "@/lib/i18n";
import { DAILY_CATEGORIES, MAX_ELAPSED_SECONDS } from "./constants";
import { getDailyLetter, getDayNumber, getSkopjeDateKey } from "./daily";
import {
  applyDuplicates,
  applyVerification,
  computeSpeedBonus,
  scoreAnswers,
  totalWithBonus,
} from "./scoring";
import { transliterate } from "./transliterate";
import type { DailySession, VerificationVerdict } from "./types";

/** A fresh challenge for the given Skopje date and language. */
export function startSession(
  options: { now?: number; dateKey?: string; language?: Language } = {},
): DailySession {
  const now = options.now ?? Date.now();
  const language = options.language ?? "mk";
  const dateKey = options.dateKey ?? getSkopjeDateKey(new Date(now));

  return {
    language,
    dateKey,
    dayNumber: getDayNumber(dateKey),
    letter: getDailyLetter(dateKey, language),
    startedAt: now,
    finishedAt: null,
    finishedBy: null,
    answers: {},
    results: null,
    speedBonus: null,
    totalScore: null,
  };
}

/** Freeze the score sheet; the round ends only when the player taps the finish button. */
export function finishSession(session: DailySession, finishedAt: number): DailySession {
  // Macedonian: anything still half-typed in Latin resolves here, so the score
  // sheet, the leaderboard row and the share card hold clean Cyrillic answers.
  const language = session.language ?? "mk";
  const answers = Object.fromEntries(
    Object.entries(session.answers).map(([categoryId, value]) => [
      categoryId,
      language === "en" ? value : transliterate(value),
    ]),
  );
  const results = applyDuplicates(scoreAnswers(answers, session.letter, DAILY_CATEGORIES, language));
  // Answers still waiting for the API score 0 here, so the bonus is provisional
  // and is recomputed by applyVerificationToSession once every verdict is in.
  const speedBonus = computeSpeedBonus(results, Math.max(0, finishedAt - session.startedAt));
  return {
    ...session,
    answers,
    finishedAt,
    finishedBy: "manual",
    results,
    speedBonus,
    totalScore: totalWithBonus(results, speedBonus),
  };
}

/** Store the final, API-checked score sheet on the session. */
export function applyVerificationToSession(
  session: DailySession,
  verdicts: ReadonlyMap<string, VerificationVerdict> | null,
): DailySession {
  const results = applyVerification(session.results ?? [], verdicts, session.language ?? "mk");
  const speedBonus = computeSpeedBonus(results, getElapsedMs(session));
  return {
    ...session,
    results,
    speedBonus,
    totalScore: totalWithBonus(results, speedBonus),
  };
}

/**
 * Time on the clock, capped at 999 seconds so a tab left open overnight cannot
 * write an absurd time into the leaderboard.
 */
export function getElapsedMs(session: DailySession): number {
  if (session.finishedAt == null) return 0;
  const elapsed = Math.max(0, session.finishedAt - session.startedAt);
  return Math.min(MAX_ELAPSED_SECONDS * 1000, elapsed);
}
