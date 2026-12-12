import { languageForLetter } from "@/lib/game/constants";
import { getStartingLetter, normalizeAnswer } from "@/lib/game/normalize";
import { MIN_ANSWER_LENGTH } from "@/lib/game/scoring";
import type { MpPlayer, MpRoom, MpSubmission, RoomCategory, StoredAnswer } from "./types";

/**
 * Classic Scattergories scoring for a room round.
 *
 * 20 - the only valid answer for that category in the whole room
 * 10 - valid, others answered the category too, but nobody wrote the same word
 *  5 - someone else wrote the same word, or this player already used the word
 *  0 - empty, too short, wrong letter, or rejected
 */
export const ROOM_POINTS = { unique: 20, valid: 10, shared: 5, miss: 0 } as const;

export type AnswerBadge = "unique" | "valid" | "shared" | "repeat" | "rejected" | "empty";

export type RoundAnswer = {
  playerId: string;
  clientId: string;
  nickname: string;
  isMe: boolean;
  slot: number;
  text: string;
  normalized: string;
  badge: AnswerBadge;
  points: number;
  valid: boolean;
  /** Marked valid by the room, not by the checker. */
  approved: boolean;
  /** The viewer may still vote on this answer. */
  canApprove: boolean;
  approvals: string[];
  approvalCount: number;
  approvalsNeeded: number;
  submissionId: string | null;
};

export type RoundCategoryResult = {
  category: RoomCategory;
  answers: RoundAnswer[];
};

export type RoundPlayerResult = {
  playerId: string;
  clientId: string;
  nickname: string;
  isMe: boolean;
  roundPoints: number;
};

export type ScoredRound = {
  byCategory: RoundCategoryResult[];
  byPlayer: RoundPlayerResult[];
  /** At least one answer is still waiting for the checker. */
  pending: boolean;
};

/**
 * Strict majority of the *other* players: a 2-player room needs the one
 * opponent, a 3-player room needs one, a 5-player room needs two.
 */
export function approvalsNeeded(playerCount: number): number {
  if (playerCount <= 1) return 0;
  return Math.floor((playerCount - 1) / 2) + 1;
}

function isChecked(answer: StoredAnswer | null): boolean {
  return answer?.valid === true || answer?.valid === false;
}

/**
 * The approval votes for one exact answer: `(player, category)` decides the
 * cell, so a vote in one category never lifts the same player's other category.
 */
export function votesFor(submission: MpSubmission | null, slot: number): string[] {
  return submission?.approvals?.[String(slot)] ?? [];
}

/** Only a real word that starts with the round letter can be voted in. */
export function isApprovable(answer: StoredAnswer | null, letter: string): boolean {
  if (!answer) return false;
  const text = answer.text.trim();
  if (text.length < MIN_ANSWER_LENGTH) return false;
  if (!letter) return true;
  return getStartingLetter(text, languageForLetter(letter)) === letter;
}

export function countFilled(
  answers: Record<string, string>,
  categories: readonly RoomCategory[],
): number {
  return categories.reduce(
    (total, category) => ((answers[String(category.slot)] ?? "").trim().length > 0 ? total + 1 : total),
    0,
  );
}

type Cell = {
  player: MpPlayer;
  category: RoomCategory;
  answer: StoredAnswer | null;
  normalized: string;
  valid: boolean;
  approved: boolean;
  submission: MpSubmission | null;
};

/**
 * Pure function of what is stored in Supabase, so every client computes the
 * same table — including after a community approval vote flips an answer.
 */
export function scoreRound(options: {
  room: MpRoom;
  players: readonly MpPlayer[];
  submissions: readonly MpSubmission[];
  meClientId: string;
}): ScoredRound {
  const { room, players, submissions, meClientId } = options;
  const letter = room.letter ?? "";
  const needed = approvalsNeeded(players.length);
  const byClient = new Map(
    submissions.filter((submission) => submission.round === room.round).map((s) => [s.clientId, s]),
  );

  const rows: Cell[][] = players.map((player) => {
    const submission = byClient.get(player.clientId) ?? null;

    return room.categories.map((category) => {
      const answer = submission?.answers[String(category.slot)] ?? null;
      const approvals = votesFor(submission, category.slot);
      const approved =
        needed > 0 && approvals.length >= needed && isApprovable(answer, letter) && answer?.valid !== true;
      const normalized =
        answer?.normalized || normalizeAnswer(answer?.text ?? "", languageForLetter(letter));

      return {
        player,
        category,
        answer,
        normalized,
        valid: answer?.valid === true || approved,
        approved,
        submission,
      };
    });
  });

  // How many valid words each category collected, to spot shared answers.
  const wordsBySlot = new Map<number, string[]>();
  for (const row of rows) {
    for (const cell of row) {
      if (!cell.valid || !cell.normalized) continue;
      const words = wordsBySlot.get(cell.category.slot) ?? [];
      words.push(cell.normalized);
      wordsBySlot.set(cell.category.slot, words);
    }
  }

  const answersBySlot = new Map<number, RoundAnswer[]>(
    room.categories.map((category) => [category.slot, []]),
  );
  const byPlayer: RoundPlayerResult[] = [];
  let pending = false;

  for (const row of rows) {
    const player = row[0]?.player;
    if (!player) continue;

    const usedWords = new Set<string>();
    let roundPoints = 0;

    for (const cell of row) {
      const { category, answer } = cell;
      const approvals = votesFor(cell.submission, category.slot);

      if (answer && !isChecked(answer)) pending = true;

      let badge: AnswerBadge = "empty";
      let points: number = ROOM_POINTS.miss;

      if (!answer || !answer.text.trim()) {
        badge = "empty";
      } else if (!cell.valid) {
        badge = "rejected";
      } else if (usedWords.has(cell.normalized)) {
        badge = "repeat";
        points = ROOM_POINTS.shared;
      } else {
        const words = wordsBySlot.get(category.slot) ?? [];
        const sameWord = words.filter((word) => word === cell.normalized).length;

        if (sameWord > 1) {
          badge = "shared";
          points = ROOM_POINTS.shared;
        } else if (words.length === 1) {
          badge = "unique";
          points = ROOM_POINTS.unique;
        } else {
          badge = "valid";
          points = ROOM_POINTS.valid;
        }
      }

      if (cell.valid) usedWords.add(cell.normalized);
      roundPoints += points;

      answersBySlot.get(category.slot)?.push({
        playerId: player.id,
        clientId: player.clientId,
        nickname: player.nickname,
        isMe: player.clientId === meClientId,
        slot: category.slot,
        text: answer?.text ?? "",
        normalized: cell.normalized,
        badge,
        points,
        valid: cell.valid,
        approved: cell.approved,
        canApprove:
          player.clientId !== meClientId &&
          isApprovable(answer, letter) &&
          !cell.valid &&
          !approvals.includes(meClientId),
        approvals,
        approvalCount: approvals.length,
        approvalsNeeded: needed,
        submissionId: cell.submission?.id ?? null,
      });
    }

    byPlayer.push({
      playerId: player.id,
      clientId: player.clientId,
      nickname: player.nickname,
      isMe: player.clientId === meClientId,
      roundPoints,
    });
  }

  return {
    byCategory: room.categories.map((category) => ({
      category,
      answers: answersBySlot.get(category.slot) ?? [],
    })),
    byPlayer,
    pending,
  };
}
