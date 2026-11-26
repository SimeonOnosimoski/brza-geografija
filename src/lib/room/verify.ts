import { isDictionaryWord, isGenericAnswer } from "@/lib/game/dictionary";
import { getStartingLetter, normalizeAnswer } from "@/lib/game/normalize";
import { MIN_ANSWER_LENGTH } from "@/lib/game/scoring";
import { requestVerification } from "@/lib/game/verifyClient";
import type { MpRoom, MpSubmission, StoredAnswer } from "./types";

/** True while at least one stored answer has no verdict yet. */
export function hasPendingAnswers(submission: MpSubmission): boolean {
  return Object.values(submission.answers).some(
    (answer) => answer.valid !== true && answer.valid !== false,
  );
}

type Pending = { slot: string; normalized: string; category: string };

/**
 * Fill in the verdicts of one submission: local rules first, then the shared
 * dictionary, and only then /api/verify for what is left. The result is
 * written back to mp_submissions so every player sees the same table.
 *
 * When the checker is unavailable the answer keeps `valid: null`, which the
 * room can still override with the „Одобри“ vote.
 */
export async function resolveSubmission(
  room: MpRoom,
  submission: MpSubmission,
): Promise<Record<string, StoredAnswer> | null> {
  const letter = room.letter ?? "";
  const next: Record<string, StoredAnswer> = { ...submission.answers };
  const pending: Pending[] = [];
  let changed = false;

  for (const [slot, answer] of Object.entries(submission.answers)) {
    if (answer.valid === true || answer.valid === false) continue;

    const category = room.categories.find((item) => String(item.slot) === slot);
    const normalized = answer.normalized || normalizeAnswer(answer.text);

    if (
      !category ||
      normalized.length < MIN_ANSWER_LENGTH ||
      getStartingLetter(answer.text) !== letter
    ) {
      next[slot] = { ...answer, normalized, valid: false };
      changed = true;
      continue;
    }

    // Category names and generic class nouns never count, even when the
    // dictionary or the model would happily accept them.
    if (isGenericAnswer(normalized)) {
      next[slot] = { ...answer, normalized, valid: false };
      changed = true;
      continue;
    }

    if (category.classicId && isDictionaryWord(category.classicId, normalized)) {
      next[slot] = { ...answer, normalized, valid: true };
      changed = true;
      continue;
    }

    pending.push({ slot, normalized, category: category.classicId ?? category.name });
  }

  if (pending.length === 0) return changed ? next : null;

  const verdicts = await requestVerification(
    letter,
    pending.map((item) => ({ category: item.category, answer: item.normalized })),
  );

  for (const item of pending) {
    const verdict = verdicts?.get(item.category);
    next[item.slot] = { ...next[item.slot], valid: verdict ? verdict.valid : null };
  }

  return next;
}
