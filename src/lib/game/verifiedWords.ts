import type { Language } from "@/lib/i18n";
import { isGenericAnswer } from "./dictionary";
import { normalizeAnswer } from "./normalize";
import { getSupabase, withTimeout } from "./supabase";

/**
 * Self-learning word list (`public.verified_words`).
 *
 * A word the room confirmed with its approval vote is stored here and accepted straight
 * away from then on — in multiplayer and in the daily challenge, because both
 * paths go through the same canonical category key. The list is what a purely
 * static dictionary cannot do: it grows with the players.
 *
 * Reads are best-effort: without Supabase, or before the table has been created
 * by `supabase/schema.sql`, every lookup simply misses and verification falls
 * back to the dictionary and `/api/verify`.
 */
const TABLE = "verified_words";
const LOOKUP_TIMEOUT_MS = 2500;

/** The table stores one canonical key per playable category. */
const CLASSIC_KEYS: Readonly<Record<string, string>> = {
  drzava: "drzava",
  држава: "drzava",
  држави: "drzava",
  grad: "grad",
  град: "grad",
  градови: "grad",
  reka: "reka",
  река: "reka",
  реки: "reka",
  planina: "planina",
  планина: "planina",
  планини: "planina",
  rastenie: "rastenie",
  растение: "rastenie",
  растенија: "rastenie",
  zivotno: "zivotno",
  животно: "zivotno",
  животни: "zivotno",
};

/**
 * The Macedonian name, its Latin form "drzava" and a host's uppercase spelling all
 * mean the same bucket; any other
 * category (a room's custom name) keeps its trimmed lowercase text, so the same
 * host wording finds the same learned words.
 */
export function canonicalCategoryKey(raw: string, language: Language = "mk"): string {
  const value = raw
    .normalize("NFC")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
  if (!value) return "";
  const key = CLASSIC_KEYS[value] ?? value;
  // English words are stored apart from Macedonian ones in the same table.
  return language === "en" ? `en:${key}` : key;
}

/** Spacing-free form: a two-word answer is joined into one string. */
function collapse(word: string): string {
  return word.replace(/[\s-]+/g, "");
}

/** Key under which a `(category, word)` pair is remembered. */
export function verifiedWordKey(category: string, word: string, language: Language = "mk"): string {
  return `${canonicalCategoryKey(category, language)}\u0000${normalizeAnswer(word, language)}`;
}

function remember(
  set: Set<string>,
  category: string,
  word: string,
  language: Language = "mk",
): void {
  const key = canonicalCategoryKey(category, language);
  const normalized = normalizeAnswer(word, language);
  if (!key || !normalized) return;
  set.add(`${key}\u0000${normalized}`);
  const collapsed = collapse(normalized);
  if (collapsed !== normalized) set.add(`${key}\u0000${collapsed}`);
}

/** True when the pair was learned and verified, spacing ignored. */
export function isLearned(
  learned: ReadonlySet<string>,
  category: string,
  word: string,
  language: Language = "mk",
): boolean {
  const key = canonicalCategoryKey(category, language);
  const normalized = normalizeAnswer(word, language);
  if (!key || !normalized) return false;
  if (learned.has(`${key}\u0000${normalized}`)) return true;
  const collapsed = collapse(normalized);
  return collapsed !== normalized && learned.has(`${key}\u0000${collapsed}`);
}

/**
 * One batch read for a whole round: `verified = true` rows for the categories
 * and words in play. A missing table, an offline client or a slow request all
 * resolve to an empty set, never to an error.
 */
export async function findVerifiedWords(
  items: ReadonlyArray<{ category: string; word: string }>,
  language: Language = "mk",
  timeoutMs = LOOKUP_TIMEOUT_MS,
): Promise<Set<string>> {
  const found = new Set<string>();
  const supabase = getSupabase();
  if (!supabase || items.length === 0) return found;

  const categories = new Set<string>();
  const words = new Set<string>();

  for (const item of items) {
    const category = canonicalCategoryKey(item.category, language);
    const word = normalizeAnswer(item.word, language);
    if (!category || !word) continue;
    categories.add(category);
    words.add(word);
    const collapsed = collapse(word);
    if (collapsed !== word) words.add(collapsed);
  }

  if (categories.size === 0 || words.size === 0) return found;

  const result = await withTimeout(
    supabase
      .from(TABLE)
      .select("category, normalized_word")
      .eq("verified", true)
      .in("category", Array.from(categories).slice(0, 12))
      .in("normalized_word", Array.from(words).slice(0, 150)),
    timeoutMs,
  );

  const rows = (result?.data ?? []) as Array<{ category?: unknown; normalized_word?: unknown }>;
  for (const row of rows) {
    if (typeof row.category !== "string" || typeof row.normalized_word !== "string") continue;
    remember(found, row.category, row.normalized_word, language);
  }

  return found;
}

/**
 * Store a word the room just approved.
 *
 * Anti-troll rule: a room of three or more players vouches for the word with
 * two approvals at once, so one prank cannot poison the list. In a two-player
 * room the first approval is only a candidate (`verified = false`); a second
 * approval of the same word, in this or a later round, makes it permanent.
 */
export async function learnVerifiedWord(input: {
  category: string;
  word: string;
  display: string;
  letter: string;
  /** 2 for a room of 3+ players, 1 for a two-player room. */
  weight: number;
  /** The word's language; English words are stored apart. */
  language?: Language;
}): Promise<void> {
  const supabase = getSupabase();
  if (!supabase) return;

  const language = input.language ?? "mk";
  const category = canonicalCategoryKey(input.category, language);
  const word = normalizeAnswer(input.word, language);
  if (!category || !word) return;
  if (language === "mk" && isGenericAnswer(word)) return;
  if (word.length < 2 || word.length > 60) return;

  const existing = await withTimeout(
    supabase
      .from(TABLE)
      .select("approvals_count, verified, display_word, letter")
      .eq("category", category)
      .eq("normalized_word", word)
      .maybeSingle(),
  );
  // A failed read must not overwrite an existing, better row.
  if (!existing) return;

  const row = (existing.data ?? null) as
    | { approvals_count?: unknown; verified?: unknown; display_word?: unknown; letter?: unknown }
    | null;

  if (row?.verified === true && Number(row.approvals_count ?? 0) >= 2) return;

  const previous = Number(row?.approvals_count ?? 0);
  const count = Math.min(100, Number.isFinite(previous) ? previous : 0) + Math.max(1, input.weight);
  const verified = row?.verified === true || count >= 2;

  const display =
    input.display.normalize("NFC").replace(/\s+/g, " ").trim().slice(0, 60) || input.word.trim();
  const letter = (input.letter || display.charAt(0)).toUpperCase().slice(0, 1);

  await withTimeout(
    supabase.from(TABLE).upsert(
      {
        category,
        normalized_word: word,
        display_word: display,
        letter,
        approvals_count: count,
        verified,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "category,normalized_word" },
    ),
  );
}
