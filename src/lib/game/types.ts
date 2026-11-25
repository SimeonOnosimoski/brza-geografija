export type CategoryId = "drzava" | "grad" | "reka" | "planina" | "rastenie" | "zivotno";

export type Category = {
  id: CategoryId;
  name: string;
};

/** Gold = 15, silver = 10, bronze = 5, miss = 0, invalid = 0. */
export type ScoreTier = "gold" | "silver" | "bronze" | "miss" | "invalid";

/**
 * match      - found in the local dictionary
 * verified   - rare, uncommon word confirmed by the server check (gold)
 * confirmed  - everyday word confirmed by the server check (silver)
 * rejected   - checked by the API and not a valid word for the category
 * unverified - not in the dictionary and the check was unavailable
 * too-short  - fewer than two letters, so it can never be a word
 */
export type ScoreReason =
  | "match"
  | "verified"
  | "confirmed"
  | "rejected"
  | "unverified"
  | "duplicate"
  | "empty"
  | "wrong-letter"
  | "too-short";

/** A server verdict for an answer the local dictionary does not know. */
export type VerificationVerdict = {
  valid: boolean;
  /** Only a genuinely uncommon or creative word is rare; those go gold. */
  rare: boolean;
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
  /** Europe/Skopje date of the challenge, YYYY-MM-DD. */
  dateKey: string;
  dayNumber: number;
  letter: string;
  /** Epoch ms when the round started; the stopwatch counts up from here. */
  startedAt: number;
  finishedAt: number | null;
  /** The round only ever ends when the player taps „Завршив“. */
  finishedBy: "manual" | null;
  answers: Record<string, string>;
  /** Frozen at finish time so later dictionary edits cannot change a score. */
  results: ScoredAnswer[] | null;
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
