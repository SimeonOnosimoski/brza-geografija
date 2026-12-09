/**
 * Minimal in-memory sliding-window rate limiter.
 *
 * State is per server instance (a serverless cold start resets it), so this is
 * a cheap guard against a single client hammering the paid/rate-limited LLM
 * and Wikipedia lookups, not a hard security boundary.
 */
const hits = new Map<string, number[]>();
const MAX_KEYS = 5000;

export function rateLimited(key: string, limit: number, windowMs: number, now = Date.now()): boolean {
  const recent = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
  if (recent.length >= limit) {
    hits.set(key, recent);
    return true;
  }
  recent.push(now);
  hits.set(key, recent);
  if (hits.size > MAX_KEYS) {
    for (const [k, times] of hits) {
      if (times.every((t) => now - t >= windowMs)) hits.delete(k);
    }
  }
  return false;
}

export function clientKey(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  return forwarded?.split(",")[0]?.trim() || request.headers.get("x-real-ip") || "unknown";
}
