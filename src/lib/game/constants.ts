import type { Language } from "@/lib/i18n";
import type { Category } from "./types";

export const TIME_ZONE = "Europe/Skopje";

/** Day #1 of the daily challenge. */
export const FIRST_CHALLENGE_DATE = "2026-11-24";

/**
 * The round has no time limit: the stopwatch counts up instead. Stored time is
 * capped here so a tab left open for hours cannot poison the leaderboard.
 */
export const MAX_ELAPSED_SECONDS = 999;

export const STORAGE_KEY = "brza-geografija:daily:v1";

/** The 31 letters of the Macedonian Cyrillic alphabet. */
export const MACEDONIAN_ALPHABET: readonly string[] = [
  "А", "Б", "В", "Г", "Д", "Ѓ", "Е", "Ж", "З", "Ѕ", "И", "Ј", "К", "Л", "Љ",
  "М", "Н", "Њ", "О", "П", "Р", "С", "Т", "Ќ", "У", "Ф", "Х", "Ц", "Ч", "Џ", "Ш",
];

/** Hard letters are never drawn for the daily challenge. */
export const HARD_LETTERS: readonly string[] = ["Ѓ", "Ѕ", "Љ", "Њ", "Ќ", "Џ"];

export const DAILY_LETTERS: readonly string[] = MACEDONIAN_ALPHABET.filter(
  (letter) => !HARD_LETTERS.includes(letter),
);

/** The 26 letters of the English alphabet. */
export const ENGLISH_ALPHABET: readonly string[] = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("");

/** Letters that rarely start a common English answer are never drawn. */
export const ENGLISH_EXCLUDED_LETTERS: readonly string[] = ["Q", "W", "X", "Y"];

export const ENGLISH_DAILY_LETTERS: readonly string[] = ENGLISH_ALPHABET.filter(
  (letter) => !ENGLISH_EXCLUDED_LETTERS.includes(letter),
);

/** The letters a round may draw in the chosen language. */
export function lettersFor(language: Language): readonly string[] {
  return language === "en" ? ENGLISH_DAILY_LETTERS : DAILY_LETTERS;
}

/** A Latin letter means an English room; Cyrillic means a Macedonian one. */
export function languageForLetter(letter: string): Language {
  return /^[A-Z]$/.test(letter) ? "en" : "mk";
}

/** The six fixed categories of every daily challenge. */
export const DAILY_CATEGORIES: readonly Category[] = [
  { id: "drzava", name: "Држава" },
  { id: "grad", name: "Град" },
  { id: "reka", name: "Река" },
  { id: "planina", name: "Планина" },
  { id: "rastenie", name: "Растение" },
  { id: "zivotno", name: "Животно" },
];

export const POINTS = {
  valid: 10,
  duplicate: 5,
  miss: 0,
} as const;

/**
 * 6/6 speed bonus: +10 for a perfect round under a minute, +5 under 90 s.
 * Milliseconds, so the stopwatch reading and the bonus always agree.
 */
export const SPEED_BONUS = {
  fast: 10,
  medium: 5,
  fastMs: 60_000,
  mediumMs: 90_000,
} as const;
