import type { Language } from "@/lib/i18n";
import { transliterate } from "./transliterate";

/**
 * Canonical form used for dictionary lookups, duplicate detection, the
 * starting-letter check, /api/verify and the leaderboard.
 *
 * Macedonian: Latin input is transliterated first, so "Skopje" and "Скопје"
 * produce the same key even if a half-typed word reached the scorer unchanged.
 *
 * English: no transliteration. Accents are dropped, so "Zürich" and "Zurich"
 * compare as the same word.
 */
export function normalizeAnswer(text: string, language: Language = "mk"): string {
  const source = language === "en" ? text.normalize("NFD").replace(/[\u0300-\u036f]/g, "") : transliterate(text);

  return source
    .normalize("NFC")
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** First character of the answer, uppercased, for the starting-letter check. */
export function getStartingLetter(text: string, language: Language = "mk"): string {
  const source = language === "en" ? text.normalize("NFD").replace(/[\u0300-\u036f]/g, "") : transliterate(text);
  const normalized = source.normalize("NFC").trim();
  return normalized.length > 0 ? normalized.charAt(0).toUpperCase() : "";
}
