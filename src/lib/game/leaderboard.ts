import { type Language, translate } from "@/lib/i18n";
import { MAX_ELAPSED_SECONDS } from "./constants";
import { getElapsedMs } from "./dailyGame";
import { getPlayerProfile, hasSubmitted, markSubmitted } from "./player";
import { getSupabase, withTimeout } from "./supabase";
import type { DailySession, SubmissionStatus } from "./types";

const TABLE = "daily_submissions";
const TOP_LIMIT = 50;

export type LeaderboardEntry = {
  id: string;
  playerId: string;
  nickname: string;
  score: number;
  elapsedSeconds: number;
  /** category id -> normalized valid word */
  answers: Record<string, string>;
};

export type LeaderboardData = {
  entries: LeaderboardEntry[];
  /** Everyone who submitted today, even beyond the top 50. */
  totalPlayers: number;
  /** The viewer's position in the top list, or null when outside it. */
  playerRank: number | null;
  playerId: string;
};

export type LeaderboardStatus = "off" | "waiting" | "loading" | "ready" | "unavailable";

type SubmissionRow = {
  id: string;
  player_id: string;
  nickname: string | null;
  score: number | null;
  elapsed_seconds: number | null;
  answers: Record<string, string> | null;
};

/**
 * The `answers` payload sent with a result.
 *
 * Scored answers stay keyed by category id (normalized word), so the
 * leaderboard and the rarity count keep working. Every non-empty rejected or
 * malformed answer is added under the category's display name with a
 * "(неточно)" (wrong) marker: display names never collide with the ids, and the rows
 * stay readable in the Supabase Table Editor.
 */
function submissionAnswers(session: DailySession): Record<string, string> {
  const answers: Record<string, string> = {};

  for (const result of session.results ?? []) {
    if (result.tier === "valid" || result.tier === "duplicate") {
      if (result.normalized) answers[result.categoryId] = result.normalized;
      continue;
    }

    const text = result.text.trim();
    if (text) answers[result.categoryName] = `${text} (неточно)`;
  }

  return answers;
}

/**
 * Send the finished, verified result once per day.
 * Returns "done" (stored or already stored), "skipped" (no Supabase project)
 * or "error" (network/DB problem — the game carries on regardless).
 */
export async function submitDailyResult(session: DailySession): Promise<SubmissionStatus> {
  const supabase = getSupabase();
  if (!supabase) return "skipped";
  if (session.results == null) return "skipped";
  // The shared leaderboard holds Macedonian rounds only.
  if (session.language === "en") return "skipped";

  const profile = getPlayerProfile();
  if (hasSubmitted(session.dateKey, profile.id)) return "done";

  // getElapsedMs is already capped, so this stays a clean 0..999 integer.
  const elapsedSeconds = Math.min(
    MAX_ELAPSED_SECONDS,
    Math.max(0, Math.round(getElapsedMs(session) / 1000)),
  );

  const response = await withTimeout(
    supabase.from(TABLE).insert({
      date_key: session.dateKey,
      player_id: profile.id,
      nickname: profile.nickname,
      score: session.totalScore ?? 0,
      elapsed_seconds: elapsedSeconds,
      answers: submissionAnswers(session),
    }),
  );

  if (!response) return "error";

  if (response.error) {
    // 23505 = unique violation: this player already has today's result.
    if (response.error.code === "23505") {
      markSubmitted(session.dateKey, profile.id);
      return "done";
    }
    return "error";
  }

  markSubmitted(session.dateKey, profile.id);
  return "done";
}

/** Today's top results plus a rank for the viewer. Null when unavailable. */
export async function fetchLeaderboard(
  dateKey: string,
  playerId: string,
): Promise<LeaderboardData | null> {
  const supabase = getSupabase();
  if (!supabase) return null;

  const result = await withTimeout(
    Promise.all([
      supabase
        .from(TABLE)
        .select("id, player_id, nickname, score, elapsed_seconds, answers")
        .eq("date_key", dateKey)
        .order("score", { ascending: false })
        .order("elapsed_seconds", { ascending: true })
        .limit(TOP_LIMIT),
      supabase
        .from(TABLE)
        .select("id", { count: "exact", head: true })
        .eq("date_key", dateKey),
    ]),
  );

  if (!result) return null;

  const [list, count] = result;
  if (list.error) return null;

  const rows = (list.data ?? []) as unknown as SubmissionRow[];
  const entries: LeaderboardEntry[] = rows.map((row) => ({
    id: String(row.id),
    playerId: String(row.player_id ?? ""),
    nickname: row.nickname?.trim() || "Играч",
    score: Number(row.score ?? 0),
    elapsedSeconds: Number(row.elapsed_seconds ?? 0),
    answers: (row.answers ?? {}) as Record<string, string>,
  }));

  const index = entries.findIndex((entry) => entry.playerId === playerId);

  return {
    entries,
    totalPlayers: count.count ?? entries.length,
    playerRank: index >= 0 ? index + 1 : null,
    playerId,
  };
}

/** The best result of a finished day: highest score, then fastest time. */
export async function fetchTopSubmission(dateKey: string): Promise<LeaderboardEntry | null> {
  const supabase = getSupabase();
  if (!supabase) return null;

  const result = await withTimeout(
    supabase
      .from(TABLE)
      .select("id, player_id, nickname, score, elapsed_seconds, answers")
      .eq("date_key", dateKey)
      .order("score", { ascending: false })
      .order("elapsed_seconds", { ascending: true })
      .limit(1),
  );

  if (!result || result.error) return null;

  const row = ((result.data ?? []) as unknown as SubmissionRow[])[0];
  if (!row) return null;

  const score = Number(row.score ?? 0);
  if (score <= 0) return null;

  return {
    id: String(row.id),
    playerId: String(row.player_id ?? ""),
    nickname: row.nickname?.trim() || "Играч",
    score,
    elapsedSeconds: Number(row.elapsed_seconds ?? 0),
    answers: (row.answers ?? {}) as Record<string, string>,
  };
}

/** How many of today's listed players wrote this exact word for the category. */
export function countWordUses(
  entries: readonly LeaderboardEntry[],
  categoryId: string,
  normalized: string,
): number {
  if (!normalized) return 0;
  return entries.reduce(
    (total, entry) => (entry.answers?.[categoryId] === normalized ? total + 1 : total),
    0,
  );
}

/** One line for the score card and the rank badge. */
export function buildRankLine(
  status: LeaderboardStatus,
  data: LeaderboardData | null,
  language: Language = "mk",
): string | null {
  if (status === "off") return null;
  if (status === "unavailable") return translate(language, "leaderboardUnavailable");
  if (status !== "ready" || !data) return translate(language, "leaderboardLoading");

  if (data.playerRank == null) return translate(language, "rankOutside");

  return translate(language, "rankLine", {
    rank: data.playerRank,
    total: data.totalPlayers,
  });
}
