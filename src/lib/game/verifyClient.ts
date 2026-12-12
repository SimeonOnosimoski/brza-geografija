import type { Language } from "@/lib/i18n";
import { normalizeAnswer } from "./normalize";
import type { VerificationVerdict } from "./types";

/**
 * Client-side ceiling: the route gives up after its own budget, but the free
 * Wikipedia fallback can add a few seconds when the LLM check fails.
 */
const VERIFY_TIMEOUT_MS = 20000;

export type VerificationEntry = {
  /** A classic category id or a room host's custom category name. */
  category: string;
  answer: string;
};

type VerifyResponse = {
  status?: string;
  results?: Array<{ category?: string; answer?: string; valid?: boolean }>;
};

/**
 * A verdict belongs to one answer in one category and one language, so the
 * same word can be accepted as a city and rejected as a river.
 */
export function verdictKey(category: string, answer: string, language: Language = "mk"): string {
  return `${language}\\u0000${category.toLowerCase()}\\u0000${normalizeAnswer(answer, language)}`;
}

/** Verdict of one exact (category, answer) pair, or undefined if unknown. */
export function verdictFor(
  verdicts: ReadonlyMap<string, VerificationVerdict> | null,
  category: string,
  answer: string,
  language: Language = "mk",
): VerificationVerdict | undefined {
  return verdicts?.get(verdictKey(category, answer, language));
}

/**
 * Ask the server to verify answers that are not in the local dictionary. One
 * call carries every answer of a round, so a room with eight players still
 * spends a single request instead of dozens.
 *
 * Returns a map keyed by (language, category, answer), or null when the check
 * is unavailable (no API key, timeout, network or malformed response). Never
 * throws: the results screen must always render.
 */
export async function requestVerification(
  letter: string,
  entries: readonly VerificationEntry[],
  language: Language = "mk",
): Promise<Map<string, VerificationVerdict> | null> {
  if (entries.length === 0) return new Map();

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), VERIFY_TIMEOUT_MS);

  try {
    const response = await fetch("/api/verify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ letter, entries, lang: language }),
      signal: controller.signal,
    });

    if (!response.ok) return null;

    const data = (await response.json()) as VerifyResponse;
    if (data.status !== "verified" || !Array.isArray(data.results)) return null;

    const verdicts = new Map<string, VerificationVerdict>();
    for (const result of data.results) {
      if (typeof result?.category !== "string" || typeof result.valid !== "boolean") continue;
      const answer = typeof result.answer === "string" ? result.answer : "";
      if (!answer) continue;
      verdicts.set(verdictKey(result.category, answer, language), { valid: result.valid });
    }

    return verdicts.size > 0 ? verdicts : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
