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

/** Limiters by name, made on first use; the Map itself is made on first use too, so nothing runs at import. */
let named: Map<string, RateLimiter> | undefined;

/** The one limiter for `name` in this process (a route's own), made with `opts` the first time it is asked for. */
export function namedRateLimiter(name: string, opts: Parameters<typeof createRateLimiter>[0]): RateLimiter {
  named ??= new Map();
  let rl = named.get(name);
  if (!rl) named.set(name, (rl = createRateLimiter(opts)));
  return rl;
}

/** For tests: forget every named limiter, so each test starts with fresh counts. */
export function resetNamedRateLimiters(): void {
  named = undefined;
}

/**
 * The client's IP, as the key for a rate limit: the rightmost non-empty X-Forwarded-For entry, else X-Real-IP, else
 * "unknown". The rightmost entry is the one the nearest proxy appended, or the socket address Next fills in when the
 * client sent no X-Forwarded-For; everything to its left is whatever the client wrote. The deployment's reverse proxy
 * must append to or overwrite X-Forwarded-For (or set X-Real-IP); without that, the key is only as good as the client's
 * word. Cut to 64 characters so a long header cannot grow the Map's memory.
 */
export function clientKey(req: Request): string {
  const hops = (req.headers.get("x-forwarded-for") ?? "").split(",").map((x) => x.trim()).filter(Boolean);
  const real = req.headers.get("x-real-ip")?.trim();
  return (hops.at(-1) || real || "unknown").slice(0, 64);
}
