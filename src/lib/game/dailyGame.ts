import { DAILY_CATEGORIES, MAX_ELAPSED_SECONDS } from "./constants";
import { getDailyLetter, getDayNumber, getSkopjeDateKey } from "./daily";
import { applyVerification, scoreAnswers, sumPoints } from "./scoring";
import { transliterate } from "./transliterate";
import type { DailySession, VerificationVerdict } from "./types";

/** A fresh challenge for the given Skopje date. */
export function startSession(options: { now?: number; dateKey?: string } = {}): DailySession {
  const now = options.now ?? Date.now();
  const dateKey = options.dateKey ?? getSkopjeDateKey(new Date(now));

  return {
    dateKey,
    dayNumber: getDayNumber(dateKey),
    letter: getDailyLetter(dateKey),
    startedAt: now,
    finishedAt: null,
    finishedBy: null,
    answers: {},
    results: null,
    totalScore: null,
  };
}

/** Freeze the score sheet; the round ends only when the player taps „Завршив“. */
export function finishSession(session: DailySession, finishedAt: number): DailySession {
  // Anything still half-typed in Latin resolves here, so the score sheet, the
  // leaderboard row and the share card all hold clean Cyrillic answers.
  const answers = Object.fromEntries(
    Object.entries(session.answers).map(([categoryId, value]) => [categoryId, transliterate(value)]),
  );
  const results = scoreAnswers(answers, session.letter, DAILY_CATEGORIES);
  return {
    ...session,
    answers,
    finishedAt,
    finishedBy: "manual",
    results,
    totalScore: sumPoints(results),
  };
}

/** Store the final, API-checked score sheet on the session. */
export function applyVerificationToSession(
  session: DailySession,
  verdicts: ReadonlyMap<string, VerificationVerdict> | null,
): DailySession {
  const results = applyVerification(session.results ?? [], verdicts);
  return { ...session, results, totalScore: sumPoints(results) };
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
