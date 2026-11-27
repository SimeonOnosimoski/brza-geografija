import { DAILY_LETTERS } from "@/lib/game/constants";

/** How many recently played letters this device remembers, across games. */
export const RECENT_LETTER_LIMIT = 18;

/** Once a room has played this many letters, a rematch starts fresh. */
export const REMATCH_USED_LETTERS = 20;

/** Kept in localStorage, so sharing a room does not only repeat this week's letters. */
const RECENT_KEY = "brza-geografija:recent-letters:v1";

function isPlayable(letter: string): boolean {
  return DAILY_LETTERS.includes(letter);
}

/** Newest last; malformed storage simply means "no memory yet". */
export function readRecentLetters(): string[] {
  if (typeof window === "undefined") return [];

  try {
    const raw = window.localStorage.getItem(RECENT_KEY);
    if (!raw) return [];

    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];

    const letters = parsed
      .filter((value): value is string => typeof value === "string")
      .map((value) => value.toUpperCase())
      .filter(isPlayable);

    return [...new Set(letters)].slice(-RECENT_LETTER_LIMIT);
  } catch {
    return [];
  }
}

/** Appends one letter to the rolling window, so it is avoided next time. */
export function rememberLetter(letter: string): void {
  if (typeof window === "undefined" || !isPlayable(letter)) return;

  const next = [...readRecentLetters().filter((item) => item !== letter), letter].slice(
    -RECENT_LETTER_LIMIT,
  );

  try {
    window.localStorage.setItem(RECENT_KEY, JSON.stringify(next));
  } catch {
    // Private mode or a full quota: the game still works without memory.
  }
}

/**
 * Picks a letter this room has not used and this device has not played lately,
 * then remembers it. Once almost the whole alphabet is spent, the room's own
 * `used_letters` is the only hard rule and the device memory becomes a hint.
 */
export function pickRoomLetter(usedLetters: readonly string[]): string {
  const used = usedLetters.map((letter) => letter.toUpperCase());
  const recent = readRecentLetters();

  let pool = DAILY_LETTERS.filter(
    (letter) => !used.includes(letter) && !recent.includes(letter),
  );

  if (pool.length === 0) {
    pool = DAILY_LETTERS.filter((letter) => !used.includes(letter));
  }
  if (pool.length === 0) pool = [...DAILY_LETTERS];

  const letter = pool[Math.floor(Math.random() * pool.length)];
  rememberLetter(letter);
  return letter;
}
