import { STORAGE_KEY } from "./constants";
import { getSkopjeDateKey } from "./daily";
import type { DailySession } from "./types";

/** v2 adds the server-verified score sheet (gold for rare confirmed words). */
const VERSION = 2;

type StoredSession = {
  version: number;
  session: DailySession;
};

function isSession(value: unknown): value is DailySession {
  if (!value || typeof value !== "object") return false;
  const session = value as Partial<DailySession>;
  return (
    typeof session.dateKey === "string" &&
    typeof session.letter === "string" &&
    typeof session.startedAt === "number" &&
    typeof session.dayNumber === "number" &&
    typeof session.answers === "object"
  );
}

/**
 * The day's session, or null when there is none for today.
 * Yesterday's record is ignored, so a new day starts clean.
 */
export function loadSession(now: Date = new Date()): DailySession | null {
  if (typeof window === "undefined") return null;

  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;

    const parsed = JSON.parse(raw) as Partial<StoredSession> | null;
    if (!parsed || parsed.version !== VERSION || !isSession(parsed.session)) return null;

    const session = parsed.session;
    if (session.dateKey !== getSkopjeDateKey(now)) return null;

    return session;
  } catch {
    return null;
  }
}

export function saveSession(session: DailySession): void {
  if (typeof window === "undefined") return;

  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ version: VERSION, session }));
  } catch {
    // Storage can be full or blocked (private mode); the game still works.
  }
}

export function clearSession(): void {
  if (typeof window === "undefined") return;

  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Ignore: nothing to clean up.
  }
}
