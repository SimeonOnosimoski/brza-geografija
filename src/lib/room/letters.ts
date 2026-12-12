import type { Language } from "@/lib/i18n";
import { lettersFor } from "@/lib/game/constants";

/** How many recently played letters this device remembers, across games. */
export const RECENT_LETTER_LIMIT = 18;

/** Once a room has played this many letters, a rematch starts fresh. */
export const REMATCH_USED_LETTERS = 20;

/** Kept in localStorage per language, so sharing a room does not repeat letters. */
function recentKey(language: Language): string {
  return `brza-geografija:recent-letters:${language}:v1`;
}

function isPlayable(letter: string, language: Language): boolean {
  return lettersFor(language).includes(letter);
}

/** Newest last; malformed storage simply means "no memory yet". */
export function readRecentLetters(language: Language = "mk"): string[] {
  if (typeof window === "undefined") return [];

  try {
    const raw = window.localStorage.getItem(recentKey(language));
    if (!raw) return [];

    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];

    const letters = parsed
      .filter((value): value is string => typeof value === "string")
      .map((value) => value.toUpperCase())
      .filter((letter) => isPlayable(letter, language));

    return [...new Set(letters)].slice(-RECENT_LETTER_LIMIT);
  } catch {
    return [];
  }
}

/** Appends one letter to the rolling window, so it is avoided next time. */
export function rememberLetter(letter: string, language: Language = "mk"): void {
  if (typeof window === "undefined" || !isPlayable(letter, language)) return;

  const next = [...readRecentLetters(language).filter((item) => item !== letter), letter].slice(
    -RECENT_LETTER_LIMIT,
  );

  try {
    window.localStorage.setItem(recentKey(language), JSON.stringify(next));
  } catch {
    // Private mode or a full quota: the game still works without memory.
  }
}

/**
 * Picks a letter this room has not used and this device has not played lately,
 * then remembers it. Once almost the whole alphabet is spent, the room's own
 * `used_letters` is the only hard rule and the device memory becomes a hint.
 */
export function pickRoomLetter(usedLetters: readonly string[], language: Language = "mk"): string {
  const pool = lettersFor(language);
  const used = usedLetters.map((letter) => letter.toUpperCase());
  const recent = readRecentLetters(language);

  let available = pool.filter((letter) => !used.includes(letter) && !recent.includes(letter));

  if (available.length === 0) {
    available = pool.filter((letter) => !used.includes(letter));
  }
  if (available.length === 0) available = [...pool];

  const letter = available[Math.floor(Math.random() * available.length)];
  rememberLetter(letter, language);
  return letter;
}
