import { describe, expect, it } from "vitest";
import { clientKey, createRateLimiter, namedRateLimiter, resetNamedRateLimiters } from "./rate-limit";

const clock = (start = 1_000_000) => {
  const c = { t: start, now: () => c.t };
  return c;
};

describe("createRateLimiter: a fixed window per key", () => {
  it("lets requests through up to the limit, then refuses with the seconds left in the window", () => {
    const c = clock();
    const rl = createRateLimiter({ limit: 3, windowMs: 60_000, now: c.now });
    expect([rl.hit("a"), rl.hit("a"), rl.hit("a")]).toEqual([{ ok: true }, { ok: true }, { ok: true }]);
    c.t += 15_500;
    expect(rl.hit("a")).toEqual({ ok: false, retryAfterSec: 45 }); // 60 s window, 15.5 s gone: 44.5 s left, rounded up
    expect(rl.hit("a")).toEqual({ ok: false, retryAfterSec: 45 });
  });

  it("lets the key through again once the window has passed", () => {
    const c = clock();
    const rl = createRateLimiter({ limit: 2, windowMs: 60_000, now: c.now });
    rl.hit("a"); rl.hit("a");
    expect(rl.hit("a").ok).toBe(false);
    c.t += 59_999;
    expect(rl.hit("a").ok).toBe(false);
    c.t += 1;
    expect(rl.hit("a")).toEqual({ ok: true });
    expect(rl.hit("a")).toEqual({ ok: true });
    expect(rl.hit("a").ok).toBe(false);
  });

  it("counts each key on its own", () => {
    const c = clock();
    const rl = createRateLimiter({ limit: 1, windowMs: 60_000, now: c.now });
    expect(rl.hit("a")).toEqual({ ok: true });
    expect(rl.hit("a").ok).toBe(false);
    expect(rl.hit("b")).toEqual({ ok: true });
    expect(rl.hit("b").ok).toBe(false);
  });

  it("never holds more than 10,000 keys: over the bound with nothing expired, it starts again", () => {
    const c = clock();
    const rl = createRateLimiter({ limit: 5, windowMs: 60_000, now: c.now });
    for (let i = 0; i < 10_000; i++) rl.hit(`k-${i}`);
    expect(rl.size()).toBe(10_000);
    c.t += 30_000;
    expect(rl.hit("one-more")).toEqual({ ok: true });
    expect(rl.size()).toBe(1);
  });

  it("drops the expired keys first, and keeps the live ones with their counts", () => {
    const c = clock();
    const rl = createRateLimiter({ limit: 2, windowMs: 60_000, now: c.now });
    for (let i = 0; i < 9_999; i++) rl.hit(`old-${i}`);
    c.t += 50_000;
    rl.hit("live"); rl.hit("live");
    expect(rl.size()).toBe(10_000);
    c.t += 10_000; // the old keys' window has just ended; "live" has 50 s left
    expect(rl.hit("new")).toEqual({ ok: true });
    expect(rl.size()).toBe(2);
    expect(rl.hit("live")).toEqual({ ok: false, retryAfterSec: 50 });
  });
});

describe("clientKey: the client IP the reverse proxy reports", () => {
  const req = (h: Record<string, string>) => new Request("http://app.test/x", { headers: h });

  it("takes the rightmost X-Forwarded-For entry (the nearest proxy's, or Next's own), then X-Real-IP, then 'unknown'", () => {
    expect(clientKey(req({ "x-forwarded-for": "1.2.3.4, 9.9.9.9" }))).toBe("9.9.9.9");
    expect(clientKey(req({ "x-forwarded-for": " 203.0.113.7 " }))).toBe("203.0.113.7");
    expect(clientKey(req({ "x-forwarded-for": "1.2.3.4, 9.9.9.9 , ", "x-real-ip": "198.51.100.1" }))).toBe("9.9.9.9");
    expect(clientKey(req({ "x-forwarded-for": " , ", "x-real-ip": " 198.51.100.1 " }))).toBe("198.51.100.1");
    expect(clientKey(req({ "x-real-ip": " 198.51.100.1 " }))).toBe("198.51.100.1");
    expect(clientKey(req({}))).toBe("unknown");
  });

  it("limits a client on the address its proxy appended, whatever it puts on the left", () => {
    const rl = createRateLimiter({ limit: 2, windowMs: 60_000, now: () => 0 });
    const from = (fake: string) => clientKey(req({ "x-forwarded-for": `${fake}, 198.51.100.77` }));
    expect(rl.hit(from("10.0.0.1"))).toEqual({ ok: true });
    expect(rl.hit(from("10.0.0.2"))).toEqual({ ok: true });
    expect(rl.hit(from("10.0.0.3")).ok).toBe(false);
  });

  it("keeps a key short, whatever the header holds", () => {
    expect(clientKey(req({ "x-forwarded-for": "x".repeat(5000) })).length).toBe(64);
  });
});

describe("namedRateLimiter: one limiter per name, made on first use", () => {
  it("returns the same limiter for a name until reset, then a fresh one", () => {
    const a = namedRateLimiter("t", { limit: 1, windowMs: 60_000 });
    expect(namedRateLimiter("t", { limit: 1, windowMs: 60_000 })).toBe(a);
    a.hit("k");
    expect(a.hit("k").ok).toBe(false);
    resetNamedRateLimiters();
    const b = namedRateLimiter("t", { limit: 1, windowMs: 60_000 });
    expect(b).not.toBe(a);
    expect(b.hit("k")).toEqual({ ok: true });
  });
});
