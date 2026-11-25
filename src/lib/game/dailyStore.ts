import {
  applyVerificationToSession,
  finishSession,
  startSession,
} from "./dailyGame";
import { submitDailyResult } from "./leaderboard";
import { hasPendingVerification } from "./scoring";
import { loadSession, saveSession } from "./storage";
import { recordDailyPlay } from "./stats";
import type { DailySession, DailyState, SubmissionStatus } from "./types";
import { requestVerification } from "./verifyClient";

/**
 * Small external store for the single daily attempt.
 *
 * The UI subscribes through useSyncExternalStore, so persistence and
 * hydration stay outside React (and the server snapshot is a stable
 * "loading" state). Swapping localStorage for Supabase Realtime later means
 * changing only this module.
 */
const SERVER_SNAPSHOT: DailyState = {
  phase: "loading",
  session: null,
  submission: { status: "idle" },
};

let snapshot: DailyState = SERVER_SNAPSHOT;
let hydrated = false;
let saveTimer: ReturnType<typeof setTimeout> | null = null;
/** Bumped to discard verification responses that belong to an older session. */
let verificationToken = 0;
/** Bumped to discard leaderboard submissions that belong to an older session. */
let submissionToken = 0;
const listeners = new Set<() => void>();

function emit(next: DailyState): void {
  snapshot = next;
  for (const listener of listeners) listener();
}

export function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getSnapshot(): DailyState {
  return snapshot;
}

export function getServerSnapshot(): DailyState {
  return SERVER_SNAPSHOT;
}

function persistNow(session: DailySession): void {
  if (saveTimer !== null) {
    clearTimeout(saveTimer);
    saveTimer = null;
  }
  saveSession(session);
}

/**
 * Send the finished result to the daily leaderboard. A repeat submission for
 * the same day is short-circuited by a localStorage marker, so refreshing the
 * results screen never creates a second row.
 */
async function submitResult(session: DailySession): Promise<void> {
  const token = ++submissionToken;

  let status: SubmissionStatus;
  try {
    status = await submitDailyResult(session);
  } catch {
    status = "error";
  }

  if (token !== submissionToken) return;
  if (snapshot.phase !== "results" || snapshot.session?.dateKey !== session.dateKey) return;

  emit({ ...snapshot, submission: { status } });
}

/** Results are shown at once; the leaderboard row is written in the background. */
function showResults(session: DailySession): void {
  recordDailyPlay(session.dateKey, session.totalScore ?? 0);
  emit({ phase: "results", session, submission: { status: "pending" } });
  void submitResult(session);
}

/**
 * The score sheet is already persisted, so a refresh during the check shows
 * the saved results and never calls the API twice for the same day.
 */
async function verifyPending(session: DailySession): Promise<void> {
  const token = ++verificationToken;
  const pending = (session.results ?? []).filter((answer) => answer.needsVerification);
  if (pending.length === 0) return;

  const verdicts = await requestVerification(
    session.letter,
    pending.map((answer) => ({ category: answer.categoryId, answer: answer.normalized })),
  );

  if (token !== verificationToken) return;

  const verified = applyVerificationToSession(session, verdicts);
  persistNow(verified);
  showResults(verified);
}

/** Show the checking state only when there is actually something to check. */
function beginVerification(session: DailySession): void {
  const pending =
    session.results != null && hasPendingVerification(session.results);

  if (!pending) {
    showResults(session);
    return;
  }

  emit({ phase: "verifying", session, submission: { status: "idle" } });
  void verifyPending(session);
}

/** Read today's stored session once. An unfinished round keeps counting. */
export function hydrate(): void {
  if (hydrated || typeof window === "undefined") return;
  hydrated = true;

  const stored = loadSession();

  if (!stored) {
    emit({ phase: "intro", session: null, submission: { status: "idle" } });
    return;
  }

  if (stored.finishedAt == null) {
    emit({ phase: "playing", session: stored, submission: { status: "idle" } });
    return;
  }

  // Finished earlier, or finished while the verification was still running.
  const finished =
    stored.results != null ? stored : finishSession(stored, stored.finishedAt);

  beginVerification(finished);
}

/** Answers are saved with a short debounce so typing stays smooth. */
function schedulePersist(session: DailySession): void {
  if (saveTimer !== null) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    saveTimer = null;
    saveSession(session);
  }, 200);
}

export function startChallenge(): void {
  verificationToken += 1;
  submissionToken += 1;
  const session = startSession();
  saveSession(session);
  emit({ phase: "playing", session, submission: { status: "idle" } });
}

export function setAnswer(categoryId: string, text: string): void {
  const session = snapshot.session;
  if (snapshot.phase !== "playing" || !session) return;

  const next: DailySession = {
    ...session,
    answers: { ...session.answers, [categoryId]: text },
  };

  emit({ phase: "playing", session: next, submission: { status: "idle" } });
  schedulePersist(next);
}

export function finishChallenge(): void {
  const session = snapshot.session;
  if (snapshot.phase !== "playing" || !session) return;

  // The stopwatch has no deadline: the player decides when the round ends.
  const finished = finishSession(session, Date.now());

  persistNow(finished);
  beginVerification(finished);
}

/** Test/development helper: forget the in-memory session. */
export function resetStoreForTests(): void {
  verificationToken += 1;
  submissionToken += 1;
  snapshot = SERVER_SNAPSHOT;
  hydrated = false;
  listeners.clear();
}
