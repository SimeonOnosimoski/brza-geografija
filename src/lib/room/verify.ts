import { languageForLetter } from "@/lib/game/constants";
import { isDictionaryWord, isGenericAnswer } from "@/lib/game/dictionary";
import { isEnglishDictionaryWord } from "@/lib/game/dictionaryEn";
import { getStartingLetter, normalizeAnswer } from "@/lib/game/normalize";
import { MIN_ANSWER_LENGTH } from "@/lib/game/scoring";
import { findVerifiedWords, isLearned } from "@/lib/game/verifiedWords";
import { requestVerification, verdictFor } from "@/lib/game/verifyClient";
import type { MpRoom, MpSubmission, StoredAnswer } from "./types";

/** True while at least one stored answer has no verdict yet. */
export function hasPendingAnswers(submission: MpSubmission): boolean {
  return Object.values(submission.answers).some(
    (answer) => answer.valid !== true && answer.valid !== false,
  );
}

/** One answer waiting for the shared checker. */
type Pending = { slot: string; normalized: string; category: string };

/** A submission whose verdicts changed and must be written back. */
export type ResolvedSubmission = { id: string; answers: Record<string, StoredAnswer> };

/**
 * Fill in the verdicts of a whole round: local rules first, then the shared
 * dictionary, and only then one batched /api/verify request for every answer
 * of every player that is still unknown. The same word is sent once, however
 * many players wrote it, so a room of eight spends a single request instead of
 * dozens and the free tier's rate limit never drops an answer.
 *
 * When the checker is unavailable the answer keeps `valid: null`, which the
 * room can still override with the approval vote.
 */
export async function resolveSubmissions(
  room: MpRoom,
  submissions: readonly MpSubmission[],
): Promise<ResolvedSubmission[]> {
  const letter = room.letter ?? "";
  // Rooms are Macedonian or English; the stored letter decides which.
  const language = languageForLetter(letter);
  const changed: ResolvedSubmission[] = [];
  /** Placed answers per submission, keyed by the submission id. */
  const pendingBySubmission = new Map<string, Array<Pending & { slot: string }>>();
  const deduped = new Map<string, { category: string; answer: string }>();

  for (const submission of submissions) {
    const next: Record<string, StoredAnswer> = { ...submission.answers };
    const pending: Pending[] = [];
    let touched = false;

    for (const [slot, answer] of Object.entries(submission.answers)) {
      if (answer.valid === true || answer.valid === false) continue;

      const category = room.categories.find((item) => String(item.slot) === slot);
      const normalized = answer.normalized || normalizeAnswer(answer.text, language);

      if (
        !category ||
        normalized.length < MIN_ANSWER_LENGTH ||
        getStartingLetter(answer.text, language) !== letter
      ) {
        next[slot] = { ...answer, normalized, valid: false };
        touched = true;
        continue;
      }

      // Category names and generic class nouns never count, even when the
      // dictionary or the model would happily accept them.
      if (language === "mk" && isGenericAnswer(normalized)) {
        next[slot] = { ...answer, normalized, valid: false };
        touched = true;
        continue;
      }

      const known =
        category.classicId != null &&
        (language === "en"
          ? isEnglishDictionaryWord(category.classicId, normalized)
          : isDictionaryWord(category.classicId, normalized));

      if (known) {
        next[slot] = { ...answer, normalized, valid: true };
        touched = true;
        continue;
      }

      const target = category.classicId ?? category.name;
      pending.push({ slot, normalized, category: target });
      deduped.set(`${target}\u0000${normalized}`, { category: target, answer: normalized });
    }

    if (touched) changed.push({ id: submission.id, answers: next });
    if (pending.length > 0) {
      pendingBySubmission.set(submission.id, pending);
      // The tentative table is kept so the cell renders as "checking".
      if (!touched) changed.push({ id: submission.id, answers: next });
    }
  }

  if (deduped.size === 0) return changed;

  // Words a room already taught the game (public.verified_words) are accepted
  // here, before anything is sent to /api/verify. Only the rest is batched.
  const learnedSlots = new Set<string>();
  const learned = await findVerifiedWords(
    Array.from(deduped.values()).map((item) => ({
      category: item.category,
      word: item.answer,
    })),
    language,
  );

  if (learned.size > 0) {
    for (const [submissionId, pending] of pendingBySubmission) {
      const target = changed.find((item) => item.id === submissionId);
      if (!target) continue;

      for (const item of pending) {
        if (!isLearned(learned, item.category, item.normalized, language)) continue;
        target.answers[item.slot] = { ...target.answers[item.slot], valid: true };
        learnedSlots.add(`${submissionId}\u0000${item.slot}`);
        deduped.delete(`${item.category}\u0000${item.normalized}`);
      }
    }
  }

  if (deduped.size === 0) return changed;

  const verdicts = await requestVerification(letter, Array.from(deduped.values()), language);
  if (!verdicts) return changed;

  const bySubmission = new Map(changed.map((item) => [item.id, item]));

  for (const [submissionId, pending] of pendingBySubmission) {
    const target = bySubmission.get(submissionId);
    if (!target) continue;

    for (const item of pending) {
      // Already accepted from the learned word list; a missing verdict for the
      // others must not undo it.
      if (learnedSlots.has(`${submissionId}\u0000${item.slot}`)) continue;

      const verdict = verdictFor(verdicts, item.category, item.normalized, language);
      target.answers[item.slot] = {
        ...target.answers[item.slot],
        valid: verdict ? verdict.valid : null,
      };
    }
  }

  return changed;
}

