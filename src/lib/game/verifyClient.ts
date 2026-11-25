import type { CategoryId, VerificationVerdict } from "./types";

/**
 * Client-side ceiling: the route gives up after 4s, but the free Wikipedia
 * fallback can add a few seconds when the LLM check fails.
 */
const VERIFY_TIMEOUT_MS = 8000;

export type VerificationEntry = {
  category: CategoryId;
  answer: string;
};

type VerifyResponse = {
  status?: string;
  results?: Array<{ category?: string; valid?: boolean; rare?: boolean }>;
};

/**
 * Ask the server to verify answers that are not in the local dictionary.
 * Returns a categoryId -> { valid, rare } map, or null when the check is
 * unavailable (no API key, timeout, network or malformed response). Never
 * throws: the results screen must always render.
 */
export async function requestVerification(
  letter: string,
  entries: readonly VerificationEntry[],
): Promise<Map<string, VerificationVerdict> | null> {
  if (entries.length === 0) return new Map();

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), VERIFY_TIMEOUT_MS);

  try {
    const response = await fetch("/api/verify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ letter, entries }),
      signal: controller.signal,
    });

    if (!response.ok) return null;

    const data = (await response.json()) as VerifyResponse;
    if (data.status !== "verified" || !Array.isArray(data.results)) return null;

    const verdicts = new Map<string, VerificationVerdict>();
    for (const result of data.results) {
      if (typeof result?.category !== "string" || typeof result.valid !== "boolean") continue;
      // No rarity unless the server explicitly says so: standard words earn 10.
      verdicts.set(result.category, { valid: result.valid, rare: result.rare === true });
    }

    return verdicts.size > 0 ? verdicts : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
