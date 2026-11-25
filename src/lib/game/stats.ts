import { shiftDateKey } from "./daily";

/**
 * Personal, device-local progress. Kept out of Supabase on purpose: it is a
 * private streak, not a shared ranking, and it must work offline.
 */
export type PlayerStats = {
  gamesPlayed: number;
  currentStreak: number;
  bestScore: number;
  /** Europe/Skopje date of the last scored round, YYYY-MM-DD. */
  lastPlayedDate: string | null;
};

const STATS_KEY = "brza-geografija:stats:v1";

export const EMPTY_STATS: PlayerStats = {
  gamesPlayed: 0,
  currentStreak: 0,
  bestScore: 0,
  lastPlayedDate: null,
};

function count(value: unknown): number {
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : 0;
}

function loadStats(): PlayerStats {
  if (typeof window === "undefined") return EMPTY_STATS;

  try {
    const raw = window.localStorage.getItem(STATS_KEY);
    if (!raw) return EMPTY_STATS;

    const parsed = JSON.parse(raw) as Partial<PlayerStats> | null;
    if (!parsed || typeof parsed !== "object") return EMPTY_STATS;

    return {
      gamesPlayed: count(parsed.gamesPlayed),
      currentStreak: count(parsed.currentStreak),
      bestScore: count(parsed.bestScore),
      lastPlayedDate: typeof parsed.lastPlayedDate === "string" ? parsed.lastPlayedDate : null,
    };
  } catch {
    return EMPTY_STATS;
  }
}

function persist(stats: PlayerStats): void {
  try {
    window.localStorage.setItem(STATS_KEY, JSON.stringify(stats));
  } catch {
    // Storage can be full or blocked; the streak simply stays in memory.
  }
}

const listeners = new Set<() => void>();
let snapshot: PlayerStats | null = null;
let memoryFallback: PlayerStats = EMPTY_STATS;

export function subscribeStats(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Client snapshot: loaded lazily, then updated in place by recordDailyPlay. */
export function getStatsSnapshot(): PlayerStats {
  if (snapshot === null) snapshot = loadStats();
  if (typeof window === "undefined") return memoryFallback;
  return snapshot;
}

/** The server snapshot must be a stable reference for hydration. */
export function getStatsServerSnapshot(): PlayerStats {
  return EMPTY_STATS;
}

/**
 * Called once per finished daily round. Safe to call again for the same day
 * (a refresh of the results screen), because the date guard prevents double
 * counting and only lifts the best score.
 */
export function recordDailyPlay(dateKey: string, score: number): void {
  const current = snapshot ?? (typeof window === "undefined" ? memoryFallback : loadStats());
  const points = Math.max(0, Math.round(score));

  if (current.lastPlayedDate === dateKey) {
    if (points <= current.bestScore) return;
    snapshot = { ...current, bestScore: points };
  } else {
    snapshot = {
      gamesPlayed: current.gamesPlayed + 1,
      currentStreak:
        current.lastPlayedDate === shiftDateKey(dateKey, -1) ? current.currentStreak + 1 : 1,
      bestScore: Math.max(points, current.bestScore),
      lastPlayedDate: dateKey,
    };
  }

  memoryFallback = snapshot;
  if (typeof window !== "undefined") persist(snapshot);
  for (const listener of listeners) listener();
}

/**
 * A streak only counts while it is still alive: it is shown on the intro
 * screen, so it must read 0 after a missed day instead of the stale value.
 */
export function streakForDisplay(stats: PlayerStats, todayKey: string): number {
  if (stats.lastPlayedDate === todayKey) return stats.currentStreak;
  if (stats.lastPlayedDate === shiftDateKey(todayKey, -1)) return stats.currentStreak;
  return 0;
}
