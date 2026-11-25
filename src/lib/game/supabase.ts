import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

let cached: SupabaseClient | null | undefined;

/**
 * The daily leaderboard needs a Supabase project. Without the two public env
 * vars the game still works fully offline: submissions and the board are
 * simply skipped.
 */
export function isLeaderboardEnabled(): boolean {
  return Boolean(url && anonKey);
}

export function getSupabase(): SupabaseClient | null {
  if (cached !== undefined) return cached;

  cached =
    url && anonKey
      ? createClient(url, anonKey, {
          // Anonymous access only: no user session to keep around.
          auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
        })
      : null;

  return cached;
}

/** Insert is transmitted only over this long before it is treated as failed. */
export const NETWORK_TIMEOUT_MS = 8000;

/** Resolve to null instead of hanging (or throwing) when the network stalls. */
export function withTimeout<T>(promise: PromiseLike<T>, ms = NETWORK_TIMEOUT_MS): Promise<T | null> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(null), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      () => {
        clearTimeout(timer);
        resolve(null);
      },
    );
  });
}
