import type { Language } from "@/lib/i18n";

export type CategoryId = "drzava" | "grad" | "reka" | "planina" | "rastenie" | "zivotno";

export type Category = {
  id: CategoryId;
  name: string;
};

/** valid = 10, duplicate = 5, miss = 0, invalid = 0. */
export type ScoreTier = "valid" | "duplicate" | "miss" | "invalid";

/**
 * match      - found in the local dictionary
 * verified   - confirmed by the server check
 * rejected   - checked by the API and not a valid word for the category
 * unverified - not in the dictionary and the check was unavailable
 * too-short  - fewer than two letters, so it can never be a word
 */
export type ScoreReason =
  | "match"
  | "verified"
  | "rejected"
  | "unverified"
  | "duplicate"
  | "empty"
  | "wrong-letter"
  | "too-short";

/** A server verdict for an answer the local dictionary does not know. */
export type VerificationVerdict = {
  valid: boolean;
};

export type ScoredAnswer = {
  categoryId: CategoryId;
  categoryName: string;
  text: string;
  normalized: string;
  tier: ScoreTier;
  points: number;
  reason: ScoreReason;
  /** True until the server-side verification has given its verdict. */
  needsVerification: boolean;
  /** This word also appears in another category of the same round. */
  isDuplicate: boolean;
};

/** One day's challenge, persisted in localStorage. */
export type DailySession = {
  /** The language of this attempt: separate letters, words and storage. */
  language: Language;
  /** Europe/Skopje date of the challenge, YYYY-MM-DD. */
  dateKey: string;
  dayNumber: number;
  letter: string;
  /** Epoch ms when the round started; the stopwatch counts up from here. */
  startedAt: number;
  finishedAt: number | null;
  /** The round only ever ends when the player taps the finish button. */
  finishedBy: "manual" | null;
  answers: Record<string, string>;
  /** Frozen at finish time so later dictionary edits cannot change a score. */
  results: ScoredAnswer[] | null;
  /** 0, 5 or 10 — the 6/6 speed bonus. */
  speedBonus: number | null;
  totalScore: number | null;
};

export type DailyPhase = "loading" | "intro" | "playing" | "verifying" | "results";

/** "skipped" means no Supabase project is configured, so the game is offline. */
export type SubmissionStatus = "idle" | "pending" | "done" | "skipped" | "error";

export type DailyState = {
  phase: DailyPhase;
  session: DailySession | null;
  submission: { status: SubmissionStatus };
};
