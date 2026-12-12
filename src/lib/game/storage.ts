import type { Language } from "@/lib/i18n";
import { STORAGE_KEY } from "./constants";
import { getSkopjeDateKey } from "./daily";
import type { DailySession } from "./types";

/** v3 replaces the gold/silver tiers with flat scoring plus the 6/6 bonus. */
const VERSION = 3;

type StoredSession = {
  version: number;
  session: DailySession;
};

/** Each language has its own saved attempt, so both can be played per day. */
function storageKey(language: Language): string {
  return `${STORAGE_KEY}:${language}`;
}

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
 * The day's session for one language, or null when there is none for today.
 * Yesterday's record is ignored, so a new day starts clean.
 */
export function loadSession(language: Language = "mk", now: Date = new Date()): DailySession | null {
  if (typeof window === "undefined") return null;

  try {
    const raw = window.localStorage.getItem(storageKey(language));
    if (!raw) return null;

    const parsed = JSON.parse(raw) as Partial<StoredSession> | null;
    if (!parsed || parsed.version !== VERSION || !isSession(parsed.session)) return null;

    // A session saved before languages existed is a Macedonian one.
    const session: DailySession = { ...parsed.session, language: parsed.session.language ?? "mk" };
    if (session.language !== language) return null;
    if (session.dateKey !== getSkopjeDateKey(now)) return null;

    return session;
  } catch {
    return null;
  }
}

export function saveSession(session: DailySession): void {
  if (typeof window === "undefined") return;

  try {
    window.localStorage.setItem(
      storageKey(session.language),
      JSON.stringify({ version: VERSION, session }),
    );
  } catch {
    // Storage can be full or blocked (private mode); the game still works.
  }
}

export function clearSession(language: Language = "mk"): void {
  if (typeof window === "undefined") return;

  try {
    window.localStorage.removeItem(storageKey(language));
  } catch {
    // Ignore: nothing to clean up.
  }
}
