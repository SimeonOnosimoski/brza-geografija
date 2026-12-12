import type { Language } from "@/lib/i18n";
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
 * Small external store for the daily attempt, one per language.
 *
 * The UI subscribes through useSyncExternalStore, so persistence and
 * hydration stay outside React (and the server snapshot is a stable
 * "loading" state). Macedonian and English keep separate runtimes, so both
 * challenges can be played on the same day.
 */
type Runtime = {
  state: DailyState;
  hydrated: boolean;
  saveTimer: ReturnType<typeof setTimeout> | null;
  /** Bumped to discard verification responses that belong to an older session. */
  verificationToken: number;
  /** Bumped to discard leaderboard submissions that belong to an older session. */
  submissionToken: number;
};

function loadingState(): DailyState {
  return { phase: "loading", session: null, submission: { status: "idle" } };
}

const runtimes: Record<Language, Runtime> = {
  mk: { state: loadingState(), hydrated: false, saveTimer: null, verificationToken: 0, submissionToken: 0 },
  en: { state: loadingState(), hydrated: false, saveTimer: null, verificationToken: 0, submissionToken: 0 },
};

/** Stable references: useSyncExternalStore needs the same object on the server. */
const SERVER_SNAPSHOTS: Record<Language, DailyState> = {
  mk: loadingState(),
  en: loadingState(),
};

const listeners = new Set<() => void>();

function emit(language: Language, next: DailyState): void {
  runtimes[language].state = next;
  for (const listener of listeners) listener();
}

export function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getSnapshot(language: Language): DailyState {
  return (runtimes[language] ?? runtimes.mk).state;
}

export function getServerSnapshot(language: Language): DailyState {
  return SERVER_SNAPSHOTS[language] ?? SERVER_SNAPSHOTS.mk;
}

function persistNow(language: Language, session: DailySession): void {
  const runtime = runtimes[language];
  if (runtime.saveTimer !== null) {
    clearTimeout(runtime.saveTimer);
    runtime.saveTimer = null;
  }
  saveSession(session);
}

/**
 * Send the finished result to the daily leaderboard. English rounds are not
 * submitted, because the shared table is Macedonian only. A repeat submission
 * for the same day is short-circuited by a localStorage marker.
 */
async function submitResult(language: Language, session: DailySession): Promise<void> {
  const runtime = runtimes[language];
  const token = ++runtime.submissionToken;

  let status: SubmissionStatus;
  try {
    status = session.language === "en" ? "skipped" : await submitDailyResult(session);
  } catch {
    status = "error";
  }

  if (token !== runtime.submissionToken) return;
  if (runtime.state.phase !== "results" || runtime.state.session?.dateKey !== session.dateKey) return;

  emit(language, { ...runtime.state, submission: { status } });
}

/** Results are shown at once; the leaderboard row is written in the background. */
function showResults(language: Language, session: DailySession): void {
  recordDailyPlay(session.dateKey, session.totalScore ?? 0);
  emit(language, { phase: "results", session, submission: { status: "pending" } });
  void submitResult(language, session);
}

/**
 * The score sheet is already persisted, so a refresh during the check shows
 * the saved results and never calls the API twice for the same day.
 */
async function verifyPending(language: Language, session: DailySession): Promise<void> {
  const runtime = runtimes[language];
  const token = ++runtime.verificationToken;
  const pending = (session.results ?? []).filter((answer) => answer.needsVerification);
  if (pending.length === 0) return;

  const verdicts = await requestVerification(
    session.letter,
    pending.map((answer) => ({ category: answer.categoryId, answer: answer.normalized })),
    session.language,
  );

  if (token !== runtime.verificationToken) return;

  const verified = applyVerificationToSession(session, verdicts);
  persistNow(language, verified);
  showResults(language, verified);
}

/** Show the checking state only when there is actually something to check. */
function beginVerification(language: Language, session: DailySession): void {
  const pending = session.results != null && hasPendingVerification(session.results);

  if (!pending) {
    showResults(language, session);
    return;
  }

  emit(language, { phase: "verifying", session, submission: { status: "idle" } });
  void verifyPending(language, session);
}

/** Read one language's stored session once. An unfinished round keeps counting. */
export function hydrate(language: Language = "mk"): void {
  const runtime = runtimes[language];
  if (runtime.hydrated || typeof window === "undefined") return;
  runtime.hydrated = true;

  const stored = loadSession(language);

  if (!stored) {
    emit(language, { phase: "intro", session: null, submission: { status: "idle" } });
    return;
  }

  if (stored.finishedAt == null) {
    emit(language, { phase: "playing", session: stored, submission: { status: "idle" } });
    return;
  }

  // Finished earlier, or finished while the verification was still running.
  const finished =
    stored.results != null ? stored : finishSession(stored, stored.finishedAt);

  beginVerification(language, finished);
}

/** Answers are saved with a short debounce so typing stays smooth. */
function schedulePersist(language: Language, session: DailySession): void {
  const runtime = runtimes[language];
  if (runtime.saveTimer !== null) clearTimeout(runtime.saveTimer);
  runtime.saveTimer = setTimeout(() => {
    runtime.saveTimer = null;
    saveSession(session);
  }, 200);
}

export function startChallenge(language: Language = "mk"): void {
  const runtime = runtimes[language];
  runtime.verificationToken += 1;
  runtime.submissionToken += 1;
  const session = startSession({ language });
  saveSession(session);
  emit(language, { phase: "playing", session, submission: { status: "idle" } });
}

export function setAnswer(language: Language, categoryId: string, text: string): void {
  const runtime = runtimes[language];
  const session = runtime.state.session;
  if (runtime.state.phase !== "playing" || !session) return;

  const next: DailySession = {
    ...session,
    answers: { ...session.answers, [categoryId]: text },
  };

  emit(language, { phase: "playing", session: next, submission: { status: "idle" } });
  schedulePersist(language, next);
}

export function finishChallenge(language: Language = "mk"): void {
  const runtime = runtimes[language];
  const session = runtime.state.session;
  if (runtime.state.phase !== "playing" || !session) return;

  // The stopwatch has no deadline: the player decides when the round ends.
  const finished = finishSession(session, Date.now());

  persistNow(language, finished);
  beginVerification(language, finished);
}
