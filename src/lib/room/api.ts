import type { Language } from "@/lib/i18n";
import { translate } from "@/lib/i18n";
import { languageForLetter } from "@/lib/game/constants";
import { getStartingLetter, normalizeAnswer } from "@/lib/game/normalize";
import { getSupabase, withTimeout } from "@/lib/game/supabase";
import { transliterate } from "@/lib/game/transliterate";
import { learnVerifiedWord } from "@/lib/game/verifiedWords";
import { DEFAULT_ROOM_CATEGORIES, sanitizeCategories } from "./categories";
import { REMATCH_USED_LETTERS, pickRoomLetter } from "./letters";
import type {
  MpPlayer,
  MpRoom,
  MpSubmission,
  RoomCategory,
  RoomStatus,
  StoredAnswer,
} from "./types";

const ROOMS = "mp_rooms";
const PLAYERS = "mp_players";
const SUBMISSIONS = "mp_submissions";

/** No 0/O/1/I, so a code read aloud or from a screenshot stays unambiguous. */
const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export const ROOM_CODE_LENGTH = 5;

type Row = Record<string, unknown>;

export type ApiResult =
  | { ok: true; code?: string }
  /** `error` is a known code; `detail` is the raw Supabase code + message. */
  | { ok: false; error: string; detail?: string };

export type RoomData = {
  room: MpRoom;
  players: MpPlayer[];
  submissions: MpSubmission[];
  me: MpPlayer | null;
};

export function isMultiplayerEnabled(): boolean {
  return getSupabase() !== null;
}

/**
 * True when the multiplayer tables have not been created yet, so the UI can
 * point at supabase/schema.sql instead of blaming the network.
 */
function isSchemaError(error: unknown): boolean {
  const value = error as { code?: string; message?: string } | null;
  if (!value) return false;
  if (value.code === "42P01" || value.code === "42703" || value.code === "PGRST205") return true;
  const message = value.message ?? "";
  return /does not exist|schema cache/i.test(message);
}

/**
 * A failed database call. The raw code and message are kept, so a missing
 * GRANT or RLS rule is visible in the UI instead of a generic apology.
 */
function dbFailure(error: unknown): { ok: false; error: string; detail: string } {
  const value = error as { code?: string; message?: string } | null;
  const code = value?.code ? `${value.code}: ` : "";
  return {
    ok: false,
    error: isSchemaError(error) ? "schema" : "db",
    detail: `${code}${value?.message ?? "непозната грешка од базата"}`,
  };
}

/** Friendly text for a failure, with the real Supabase message appended. */
export function apiErrorMessage(
  result: { error: string; detail?: string },
  known: Record<string, string>,
  language: Language = "mk",
): string {
  const base = known[result.error];
  if (result.detail) return base ? `${base} (${result.detail})` : result.detail;
  return base ?? translate(language, "errorGeneric");
}

export function normalizeRoomCode(value: string): string {
  return value
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .slice(0, ROOM_CODE_LENGTH);
}

function textValue(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value : fallback;
}

function toStatus(value: unknown): RoomStatus {
  return value === "playing" || value === "review" || value === "finished" ? value : "lobby";
}

function toNumber(value: unknown, fallback = 0): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function stringMap(value: unknown): Record<string, string> {
  if (!value || typeof value !== "object") return {};
  const result: Record<string, string> = {};
  for (const [key, item] of Object.entries(value as Row)) {
    if (typeof item === "string") result[key] = item;
  }
  return result;
}

function storedAnswers(value: unknown): Record<string, StoredAnswer> {
  if (!value || typeof value !== "object") return {};
  const result: Record<string, StoredAnswer> = {};
  for (const [slot, item] of Object.entries(value as Row)) {
    if (!item || typeof item !== "object") continue;
    const entry = item as Row;
    const text = textValue(entry.text);
    if (!text) continue;
    result[slot] = {
      text,
      normalized: textValue(entry.normalized) || normalizeAnswer(text),
      valid: typeof entry.valid === "boolean" ? entry.valid : null,
    };
  }
  return result;
}

function toRoom(row: Row): MpRoom {
  return {
    id: textValue(row.id),
    hostClientId: textValue(row.host_client_id),
    status: toStatus(row.status),
    categories: sanitizeCategories(row.categories),
    totalRounds: toNumber(row.total_rounds, 5),
    round: toNumber(row.round, 0),
    letter: textValue(row.letter) || null,
    usedLetters: Array.isArray(row.used_letters)
      ? row.used_letters.filter((value): value is string => typeof value === "string")
      : [],
    roundStartedAt: textValue(row.round_started_at) || null,
    stopTriggeredBy: textValue(row.stop_triggered_by) || null,
    stopDeadline: textValue(row.stop_deadline) || null,
  };
}

function toPlayer(row: Row): MpPlayer {
  return {
    id: textValue(row.id),
    clientId: textValue(row.client_id),
    nickname: textValue(row.nickname, "Играч"),
    score: toNumber(row.score),
    filledCount: toNumber(row.filled_count),
    answers: stringMap(row.answers),
  };
}

/**
 * Community votes, keyed by answer slot. An older build stored a flat list of
 * client ids on the submission, which approved every rejected answer at once;
 * such a list cannot be mapped back to one answer, so it is dropped.
 */
function approvalVotes(value: unknown): Record<string, string[]> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const result: Record<string, string[]> = {};
  for (const [slot, voters] of Object.entries(value as Row)) {
    if (!Array.isArray(voters)) continue;
    const list = voters.filter((voter): voter is string => typeof voter === "string");
    if (list.length > 0) result[slot] = list;
  }
  return result;
}

function toSubmission(row: Row): MpSubmission {
  return {
    id: textValue(row.id),
    round: toNumber(row.round),
    clientId: textValue(row.client_id),
    nickname: textValue(row.nickname, "Играч"),
    answers: storedAnswers(row.answers),
    approvals: approvalVotes(row.approvals),
  };
}

export async function fetchRoomState(
  rawCode: string,
  clientId: string,
): Promise<RoomData | "off" | "error" | "unconfigured" | null> {
  const supabase = getSupabase();
  if (!supabase) return "off";

  // Shared links arrive in lowercase (Viber, Messenger) and with stray
  // characters; the database only ever stores the uppercase 5-character code.
  const code = normalizeRoomCode(rawCode);
  if (code.length !== ROOM_CODE_LENGTH) return null;

  const bundle = await withTimeout(
    Promise.all([
      supabase.from(ROOMS).select("*").eq("id", code).maybeSingle(),
      supabase.from(PLAYERS).select("*").eq("room_id", code).order("joined_at", { ascending: true }),
      supabase
        .from(SUBMISSIONS)
        .select("*")
        .eq("room_id", code)
        .order("submitted_at", { ascending: true }),
    ]),
  );

  if (!bundle) return "error";

  const [roomResult, playerResult, submissionResult] = bundle;
  if (roomResult.error) return isSchemaError(roomResult.error) ? "unconfigured" : "error";
  if (!roomResult.data) return null;

  const players = ((playerResult?.data ?? []) as Row[])
    .map(toPlayer)
    .filter((player) => player.clientId.length > 0);
  const submissions = ((submissionResult?.data ?? []) as Row[])
    .map(toSubmission)
    .filter((submission) => submission.clientId.length > 0);

  return {
    room: toRoom(roomResult.data as Row),
    players,
    submissions,
    me: players.find((player) => player.clientId === clientId) ?? null,
  };
}

/* -------------------------------------------------------------------------- */
/* Lobby                                                                       */
/* -------------------------------------------------------------------------- */

function createRoomCode(): string {
  let code = "";
  for (let index = 0; index < ROOM_CODE_LENGTH; index += 1) {
    code += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
  }
  return code;
}

function pickLetter(used: readonly string[], language: Language): string {
  return pickRoomLetter(used, language);
}

async function addPlayer(code: string, clientId: string, nickname: string): Promise<ApiResult> {
  const supabase = getSupabase();
  if (!supabase) return { ok: false, error: "off" };

  const result = await withTimeout(
    supabase
      .from(PLAYERS)
      .upsert({ room_id: code, client_id: clientId, nickname }, { onConflict: "room_id,client_id" }),
  );

  if (!result) return { ok: false, error: "network" };
  if (result.error) return dbFailure(result.error);
  return { ok: true };
}

/** Create a room and join it as the host. */
export async function createRoom(nickname: string, clientId: string): Promise<ApiResult> {
  const supabase = getSupabase();
  if (!supabase) return { ok: false, error: "off" };

  for (let attempt = 0; attempt < 4; attempt += 1) {
    const code = createRoomCode();
    const inserted = await withTimeout(
      supabase.from(ROOMS).insert({
        id: code,
        host_client_id: clientId,
        status: "lobby",
        categories: DEFAULT_ROOM_CATEGORIES,
        total_rounds: 5,
        round: 0,
        used_letters: [],
      }),
    );

    if (!inserted) return { ok: false, error: "network" };
    if (inserted.error) {
      // 23505 = the random code is taken; try another one.
      if (inserted.error.code === "23505") continue;
      return dbFailure(inserted.error);
    }

    const joined = await addPlayer(code, clientId, nickname);
    if (!joined.ok) return joined;
    return { ok: true, code };
  }

  return { ok: false, error: "code" };
}

/** Join by code. Rejoining an existing membership only refreshes the nickname. */
export async function joinRoom(
  rawCode: string,
  clientId: string,
  nickname: string,
): Promise<ApiResult> {
  const supabase = getSupabase();
  if (!supabase) return { ok: false, error: "off" };

  const code = normalizeRoomCode(rawCode);
  if (code.length !== ROOM_CODE_LENGTH) return { ok: false, error: "not-found" };

  const room = await withTimeout(
    supabase.from(ROOMS).select("id, status").eq("id", code).maybeSingle(),
  );
  if (!room) return { ok: false, error: "network" };
  if (room.error) return dbFailure(room.error);
  if (!room.data) return { ok: false, error: "not-found" };

  const member = await withTimeout(
    supabase.from(PLAYERS).select("id").eq("room_id", code).eq("client_id", clientId).maybeSingle(),
  );
  if (member?.data) return addPlayer(code, clientId, nickname);

  const status = (room.data as Row).status;
  if (status !== "lobby" && status !== "finished") {
    return { ok: false, error: "in-progress" };
  }

  return addPlayer(code, clientId, nickname);
}

async function updateRoom(id: string, patch: Row): Promise<ApiResult> {
  const supabase = getSupabase();
  if (!supabase) return { ok: false, error: "off" };

  const result = await withTimeout(supabase.from(ROOMS).update(patch).eq("id", id));
  if (!result) return { ok: false, error: "network" };
  if (result.error) return dbFailure(result.error);
  return { ok: true };
}

export function updateRoomCategories(id: string, categories: RoomCategory[]): Promise<ApiResult> {
  return updateRoom(id, { categories });
}

export function updateRoomRounds(id: string, totalRounds: number): Promise<ApiResult> {
  return updateRoom(id, { total_rounds: totalRounds });
}

/** Pick a fresh letter, start round 1 and clear every player's draft. */
export async function startRoom(room: MpRoom, language: Language = "mk"): Promise<ApiResult> {
  const supabase = getSupabase();
  if (!supabase) return { ok: false, error: "off" };

  const letter = pickRoomLetter(room.usedLetters, language);
  const started = await updateRoom(room.id, {
    status: "playing",
    round: 1,
    letter,
    used_letters: [...room.usedLetters, letter],
    round_started_at: new Date().toISOString(),
    stop_triggered_by: null,
    stop_deadline: null,
  });
  if (!started.ok) return started;

  await supabase.from(PLAYERS).update({ filled_count: 0, answers: {} }).eq("room_id", room.id);
  return { ok: true };
}

/**
 * Host: swap the letter during the first seconds of a round. The old letter
 * stays in `used_letters`, so it does not come back inside this room.
 */
export async function rerollLetter(room: MpRoom, language: Language = "mk"): Promise<ApiResult> {
  const supabase = getSupabase();
  if (!supabase) return { ok: false, error: "off" };

  const letter = pickRoomLetter(room.usedLetters, language);
  const updated = await updateRoom(room.id, {
    letter,
    used_letters: [...room.usedLetters, letter],
    // The 10 s re-roll window and the stopwatch both start over.
    round_started_at: new Date().toISOString(),
    stop_triggered_by: null,
    stop_deadline: null,
  });
  if (!updated.ok) return updated;

  // Everyone starts the new letter with empty fields.
  await supabase.from(PLAYERS).update({ filled_count: 0, answers: {} }).eq("room_id", room.id);
  return { ok: true };
}

/** First STOP wins: the conditional update keeps a second tap from extending it. */
export async function triggerStop(
  roomId: string,
  nickname: string,
  seconds: number,
): Promise<ApiResult> {
  const supabase = getSupabase();
  if (!supabase) return { ok: false, error: "off" };

  const deadline = new Date(Date.now() + seconds * 1000).toISOString();
  const result = await withTimeout(
    supabase
      .from(ROOMS)
      .update({ stop_triggered_by: nickname, stop_deadline: deadline })
      .eq("id", roomId)
      .is("stop_deadline", null),
  );

  if (!result) return { ok: false, error: "network" };
  if (result.error) return dbFailure(result.error);
  return { ok: true };
}

/* -------------------------------------------------------------------------- */
/* Round                                                                       */
/* -------------------------------------------------------------------------- */

/** Player draft -> stored answers, transliterated and normalized once. */
function collectAnswers(
  categories: readonly RoomCategory[],
  answers: Record<string, string>,
  language: Language,
): Record<string, StoredAnswer> {
  const stored: Record<string, StoredAnswer> = {};

  for (const category of categories) {
    const raw = answers[String(category.slot)] ?? "";
    const text = (language === "en" ? raw : transliterate(raw)).trim();
    if (!text) continue;
    stored[String(category.slot)] = {
      text,
      normalized: normalizeAnswer(text, language),
      valid: null,
    };
  }

  return stored;
}

/** Debounced from the round screen: how many fields are filled, and the draft. */
export async function pushProgress(
  roomId: string,
  clientId: string,
  filledCount: number,
  answers: Record<string, string>,
): Promise<void> {
  const supabase = getSupabase();
  if (!supabase) return;

  await supabase
    .from(PLAYERS)
    .update({ filled_count: filledCount, answers })
    .eq("room_id", roomId)
    .eq("client_id", clientId);
}

/**
 * Write this player's frozen answers into mp_submissions. A new row starts
 * with an empty votes object (never the old flat array), and sending the same
 * round again only replaces the answers — the room's "Approve" votes survive.
 */
export async function submitRound(
  room: MpRoom,
  player: MpPlayer,
  answers: Record<string, string>,
): Promise<ApiResult> {
  const supabase = getSupabase();
  if (!supabase) return { ok: false, error: "off" };

  const existing = await withTimeout(
    supabase
      .from(SUBMISSIONS)
      .select("id")
      .eq("room_id", room.id)
      .eq("round", room.round)
      .eq("client_id", player.clientId)
      .maybeSingle(),
  );

  if (!existing) return { ok: false, error: "network" };
  if (existing.error) return dbFailure(existing.error);

  const payload = {
    nickname: player.nickname,
    answers: collectAnswers(room.categories, answers, languageForLetter(room.letter ?? "")),
  };

  const result = await withTimeout(
    existing.data
      ? supabase.from(SUBMISSIONS).update(payload).eq("id", (existing.data as Row).id as string)
      : supabase.from(SUBMISSIONS).insert({
          room_id: room.id,
          round: room.round,
          client_id: player.clientId,
          approvals: {},
          ...payload,
        }),
  );

  if (!result) return { ok: false, error: "network" };
  if (result.error) return dbFailure(result.error);
  return { ok: true };
}

/**
 * The host fills in the rows of players who closed the tab, using the draft
 * answers they already synced, so the round can always be reviewed.
 */
export async function ensureMissingSubmissions(
  room: MpRoom,
  players: readonly MpPlayer[],
  submissions: readonly MpSubmission[],
): Promise<void> {
  const supabase = getSupabase();
  if (!supabase) return;

  const existing = new Set(
    submissions.filter((submission) => submission.round === room.round).map((s) => s.clientId),
  );

  for (const player of players) {
    if (existing.has(player.clientId)) continue;
    await supabase.from(SUBMISSIONS).upsert(
      {
        room_id: room.id,
        round: room.round,
        client_id: player.clientId,
        nickname: player.nickname,
        answers: collectAnswers(room.categories, player.answers, languageForLetter(room.letter ?? "")),
        // Only used when the row is new: a submission is born with no votes,
        // never with the legacy flat array the old build wrote.
        approvals: {},
      },
      { onConflict: "room_id,round,client_id", ignoreDuplicates: true },
    );
  }
}

export async function updateSubmissionValidity(
  submissionId: string,
  answers: Record<string, StoredAnswer>,
): Promise<void> {
  const supabase = getSupabase();
  if (!supabase) return;
  await supabase.from(SUBMISSIONS).update({ answers }).eq("id", submissionId);
}

/**
 * Community vote: one more "Approve" on exactly one answer of a submission.
 * The stored votes are read first, so the other categories are never touched.
 *
 * Once the vote actually approves the answer, the word is stored in
 * public.verified_words: from then on the same word is accepted everywhere
 * without asking the checker again. Two-player rooms need a second approval
 * (in this or a later round) before the word becomes permanent, so one prank
 * vote cannot poison the list.
 */
export async function approveAnswer(
  submissionId: string,
  slot: string,
  clientId: string,
): Promise<void> {
  const supabase = getSupabase();
  if (!supabase) return;

  const current = await withTimeout(
    supabase
      .from(SUBMISSIONS)
      .select("approvals, answers, room_id")
      .eq("id", submissionId)
      .maybeSingle(),
  );

  if (!current?.data) return;

  const votes = approvalVotes(current.data.approvals);
  const voters = votes[slot] ?? [];
  if (voters.includes(clientId)) return;

  const nextVotes = { ...votes, [slot]: [...voters, clientId] };

  await supabase
    .from(SUBMISSIONS)
    .update({ approvals: nextVotes })
    .eq("id", submissionId);

  await learnFromApproval({
    roomId: textValue(current.data.room_id),
    answers: current.data.answers,
    slot,
    votes: nextVotes[slot] ?? [],
  });
}

/** Learn a word once the room's votes actually approve it. */
async function learnFromApproval(options: {
  roomId: string;
  answers: unknown;
  slot: string;
  votes: readonly string[];
}): Promise<void> {
  const { roomId, answers, slot, votes } = options;
  const supabase = getSupabase();
  if (!supabase || !roomId) return;

  const answer = storedAnswers(answers)[slot];
  if (!answer) return;

  const roster = await withTimeout(
    supabase.from(PLAYERS).select("client_id").eq("room_id", roomId),
  );
  const playerCount = Array.isArray(roster?.data) ? roster.data.length : 0;
  if (playerCount < 2) return;

  // Strict majority of the other players, the same rule the review table uses.
  const needed = Math.floor((playerCount - 1) / 2) + 1;
  if (votes.length < needed) return;

  const roomResult = await withTimeout(
    supabase.from(ROOMS).select("letter, categories").eq("id", roomId).maybeSingle(),
  );
  if (!roomResult?.data) return;

  const letter = textValue(roomResult.data.letter);
  const language = languageForLetter(letter);
  if (letter && getStartingLetter(answer.text, language) !== letter) return;

  const category = sanitizeCategories(roomResult.data.categories).find(
    (item) => String(item.slot) === slot,
  );
  if (!category) return;

  await learnVerifiedWord({
    // The canonical id for a classic category, the host's own name otherwise.
    category: category.classicId ?? category.name,
    word: answer.normalized || normalizeAnswer(answer.text, language),
    display: answer.text,
    letter,
    language,
    // A room of 3+ players vouches with two approvals at once; a two-player
    // room needs the word approved again before it becomes permanent.
    weight: playerCount >= 3 ? 2 : 1,
  });
}

/** Host: bank the round, then move to the next round or the podium. */
export async function advanceRoom(options: {
  room: MpRoom;
  players: readonly MpPlayer[];
  scores: Map<string, number>;
}): Promise<ApiResult> {
  const { room, players, scores } = options;
  const supabase = getSupabase();
  if (!supabase) return { ok: false, error: "off" };

  for (const player of players) {
    await supabase
      .from(PLAYERS)
      .update({
        score: player.score + (scores.get(player.id) ?? 0),
        filled_count: 0,
        answers: {},
      })
      .eq("id", player.id);
  }

  if (room.round >= room.totalRounds) {
    return updateRoom(room.id, {
      status: "finished",
      round_started_at: null,
      stop_triggered_by: null,
      stop_deadline: null,
    });
  }

  const letter = pickLetter(room.usedLetters, languageForLetter(room.letter ?? ""));
  return updateRoom(room.id, {
    status: "playing",
    round: room.round + 1,
    letter,
    used_letters: [...room.usedLetters, letter],
    round_started_at: new Date().toISOString(),
    stop_triggered_by: null,
    stop_deadline: null,
  });
}

/** Host: back to the lobby with the same players and a clean score board. */
export async function restartRoom(room: MpRoom): Promise<ApiResult> {
  const supabase = getSupabase();
  if (!supabase) return { ok: false, error: "off" };

  await supabase.from(SUBMISSIONS).delete().eq("room_id", room.id);
  await supabase.from(PLAYERS).update({ score: 0, filled_count: 0, answers: {} }).eq("room_id", room.id);

  return updateRoom(room.id, {
    status: "lobby",
    round: 0,
    letter: null,
    // A rematch keeps avoiding the letters of the games just played, until the
    // alphabet is basically spent — then the room starts clean.
    used_letters: room.usedLetters.length >= REMATCH_USED_LETTERS ? [] : room.usedLetters,
    round_started_at: null,
    stop_triggered_by: null,
    stop_deadline: null,
  });
}

export function setRoomStatus(id: string, status: RoomStatus): Promise<ApiResult> {
  return updateRoom(id, { status });
}
