/**
 * A small in-process rate limiter: a fixed window per key, held in a Map. Nothing runs at import and there are no
 * timers; old entries are pruned lazily, when a new key would take the Map past its bound. This suits the one
 * long-running server Media Mind runs on; it is not shared between processes.
 */

export type RateLimitResult = { ok: true } | { ok: false; retryAfterSec: number };
export type RateLimiter = { hit(key: string): RateLimitResult; size(): number };

type Window = { start: number; count: number };

export function createRateLimiter(opts: { limit: number; windowMs: number; now?: () => number; maxKeys?: number }): RateLimiter {
  const { limit, windowMs, now = Date.now, maxKeys = 10_000 } = opts;
  const windows = new Map<string, Window>();

  /** Keeps the Map within `maxKeys`: the expired windows go first; if that is not enough, it starts again empty. */
  const makeRoom = (t: number) => {
    if (windows.size < maxKeys) return;
    for (const [k, w] of windows) if (t - w.start >= windowMs) windows.delete(k);
    if (windows.size >= maxKeys) windows.clear();
  };

  return {
    hit(key) {
      const t = now();
      const w = windows.get(key);
      if (!w || t - w.start >= windowMs) {
        if (!w) makeRoom(t);
        windows.set(key, { start: t, count: 1 });
        return { ok: true };
      }
      w.count++;
      if (w.count <= limit) return { ok: true };
      return { ok: false, retryAfterSec: Math.max(1, Math.ceil((w.start + windowMs - t) / 1000)) };
    },
    size: () => windows.size,
  };
}

/**
 * The client's IP, as the key for a rate limit: the first X-Forwarded-For entry, else X-Real-IP, else "unknown".
 * The deployed reverse proxy must set these headers (and overwrite any the client sent); without one in front, a client
 * can name any key it likes. Cut to 64 characters so a long header cannot grow the Map's memory.
 */
export function clientKey(req: Request): string {
  const forwarded = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  const real = req.headers.get("x-real-ip")?.trim();
  return (forwarded || real || "unknown").slice(0, 64);
}
