import type { CategoryId } from "@/lib/game/types";

/** Where a room is in its life: waiting, playing, checking answers, or done. */
export type RoomStatus = "lobby" | "playing" | "review" | "finished";

/**
 * One of the six slots of a room round. The first four are fixed; the last two
 * are chosen by the host (a preset or any Macedonian text).
 */
export type RoomCategory = {
  slot: number;
  name: string;
  /**
   * Set when the name is one of the classic categories, so the local
   * dictionary can confirm answers instantly before /api/verify is called.
   */
  classicId: CategoryId | null;
};

export type MpRoom = {
  id: string;
  hostClientId: string;
  status: RoomStatus;
  categories: RoomCategory[];
  totalRounds: number;
  /** 0 in the lobby, 1..totalRounds while playing. */
  round: number;
  letter: string | null;
  usedLetters: string[];
  roundStartedAt: string | null;
  /** Nickname of the player who pressed СТОП first. */
  stopTriggeredBy: string | null;
  stopDeadline: string | null;
};

export type MpPlayer = {
  id: string;
  clientId: string;
  nickname: string;
  score: number;
  /** How many of the six fields are filled; never reveals the answers. */
  filledCount: number;
  /** Local draft answers buffered for the freeze, keyed by slot. */
  answers: Record<string, string>;
};

/** One answer as stored in mp_submissions. `valid: null` means "not checked". */
export type StoredAnswer = {
  text: string;
  normalized: string;
  valid: boolean | null;
};

export type MpSubmission = {
  id: string;
  round: number;
  clientId: string;
  nickname: string;
  answers: Record<string, StoredAnswer>;
  /**
   * Community „Одобри“ votes, keyed by answer slot: slot -> client ids.
   * A vote is always for one specific answer, never for the whole submission.
   */
  approvals: Record<string, string[]>;
};
