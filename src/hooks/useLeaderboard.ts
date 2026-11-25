"use client";

import { useEffect, useState } from "react";
import {
  fetchLeaderboard,
  type LeaderboardData,
  type LeaderboardStatus,
} from "@/lib/game/leaderboard";
import { getPlayerProfile } from "@/lib/game/player";
import { isLeaderboardEnabled } from "@/lib/game/supabase";
import type { SubmissionStatus } from "@/lib/game/types";

type Fetched = { request: string; data: LeaderboardData | null };

/**
 * Loads today's board once the player's own result has been sent, so the row
 * and the rank are always part of the list that is rendered.
 */
export function useLeaderboard(
  dateKey: string | null,
  submission: SubmissionStatus,
): { status: LeaderboardStatus; data: LeaderboardData | null } {
  const enabled = isLeaderboardEnabled();
  const requestKey = `${dateKey ?? ""}:${submission}`;
  const [fetched, setFetched] = useState<Fetched | null>(null);

  const waiting = submission === "idle" || submission === "pending";

  useEffect(() => {
    if (!enabled || !dateKey || waiting) return;

    let active = true;
    void fetchLeaderboard(dateKey, getPlayerProfile().id).then((data) => {
      if (active) setFetched({ request: `${dateKey}:${submission}`, data });
    });

    return () => {
      active = false;
    };
  }, [enabled, dateKey, submission, waiting]);

  if (!enabled || !dateKey) return { status: "off", data: null };
  if (waiting) return { status: "waiting", data: null };
  if (!fetched || fetched.request !== requestKey) return { status: "loading", data: null };

  return fetched.data
    ? { status: "ready", data: fetched.data }
    : { status: "unavailable", data: null };
}
