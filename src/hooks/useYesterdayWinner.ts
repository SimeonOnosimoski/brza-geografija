"use client";

import { useEffect, useState } from "react";
import { fetchTopSubmission, type LeaderboardEntry } from "@/lib/game/leaderboard";
import { isLeaderboardEnabled } from "@/lib/game/supabase";

/**
 * Yesterday's best result, for the intro banner. Null while loading, when the
 * leaderboard is not configured, or when nobody scored yesterday.
 */
export function useYesterdayWinner(dateKey: string | null): LeaderboardEntry | null {
  const [winner, setWinner] = useState<LeaderboardEntry | null>(null);

  useEffect(() => {
    if (!dateKey || !isLeaderboardEnabled()) return;

    let active = true;
    void fetchTopSubmission(dateKey).then((entry) => {
      if (active) setWinner(entry);
    });

    return () => {
      active = false;
    };
  }, [dateKey]);

  return winner;
}
