import { transliterate } from "./transliterate";

/**
 * Canonical form used for dictionary lookups, duplicate detection, the
 * starting-letter check, /api/verify and the leaderboard.
 *
 * Latin input is transliterated first, so "Skopje" and "Скопје" produce the
 * same key even if a half-typed word reached the scorer unchanged.
 */
export function normalizeAnswer(text: string): string {
  return transliterate(text)
    .normalize("NFC")
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** First character of the answer, uppercased, for the starting-letter check. */
export function getStartingLetter(text: string): string {
  const normalized = transliterate(text).normalize("NFC").trim();
  return normalized.length > 0 ? normalized.charAt(0).toUpperCase() : "";
}
