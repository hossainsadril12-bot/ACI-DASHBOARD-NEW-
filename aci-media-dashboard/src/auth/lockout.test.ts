import { describe, expect, it } from "vitest";
import { loginLock } from "@/store/schema";
import { createTestStore } from "@/store/test-store";
import {
  LOCK_MS,
  MAX_TRIES,
  UNKNOWN_STAFF_KEY,
  beginAttempt,
  clearFailures,
  failAttempt,
  getLockState,
  liftLock,
  RECOVERY_LOCK_KEY,
  recordFailure,
  staffLockKey,
} from "./lockout";

const t0 = new Date("2026-11-15T10:00:00Z");

describe("sign-in lock", () => {
  it("starts unlocked with 5 tries", async () => {
    expect(await getLockState(await createTestStore(), t0)).toEqual({ locked: false, retryAt: null, triesLeft: 5 });
    expect(MAX_TRIES).toBe(5);
    expect(LOCK_MS).toBe(10 * 60 * 1000);
  });

  it("counts down and locks on the 5th wrong try for 10 minutes", async () => {
    const store = await createTestStore();
    for (let i = 1; i <= 4; i++) expect((await recordFailure(store, t0)).triesLeft).toBe(5 - i);
    const fifth = await recordFailure(store, t0);
    expect(fifth).toEqual({ locked: true, retryAt: new Date(t0.getTime() + LOCK_MS), triesLeft: 0 });
    expect((await getLockState(store, new Date(t0.getTime() + LOCK_MS - 1))).locked).toBe(true);
  });

  it("unlocks after 10 minutes with 5 fresh tries", async () => {
    const store = await createTestStore();
    for (let i = 0; i < 5; i++) await recordFailure(store, t0);
    expect(await getLockState(store, new Date(t0.getTime() + LOCK_MS))).toEqual({ locked: false, retryAt: null, triesLeft: 5 });
  });

  it("does not extend the lock while locked", async () => {
    const store = await createTestStore();
    for (let i = 0; i < 5; i++) await recordFailure(store, t0);
    const during = await recordFailure(store, new Date(t0.getTime() + 60_000));
    expect(during.retryAt).toEqual(new Date(t0.getTime() + LOCK_MS));
  });

  it("clears the count after a good sign-in", async () => {
    const store = await createTestStore();
    await recordFailure(store, t0);
    await recordFailure(store, t0);
    await clearFailures(store, t0);
    expect((await getLockState(store, t0)).triesLeft).toBe(5);
  });

  it("counts parallel wrong tries correctly", async () => {
    const store = await createTestStore();
    await Promise.all([1, 2, 3, 4, 5].map(() => recordFailure(store, t0)));
    expect((await getLockState(store, t0)).locked).toBe(true);
  });

  it("clearing never lifts an active lock", async () => {
    const store = await createTestStore();
    for (let i = 0; i < 5; i++) await recordFailure(store, t0);
    await clearFailures(store, new Date(t0.getTime() + 1000));
    expect(await getLockState(store, new Date(t0.getTime() + 2000))).toEqual({
      locked: true, retryAt: new Date(t0.getTime() + LOCK_MS), triesLeft: 0,
    });
  });

  it("10 parallel begins allow exactly 5 tries, then lock", async () => {
    const store = await createTestStore();
    const tickets = await Promise.all(Array.from({ length: 10 }, () => beginAttempt(store, t0)));
    expect(tickets.filter((t) => t.allowed).length).toBe(5);
    expect(await getLockState(store, t0)).toEqual({ locked: true, retryAt: new Date(t0.getTime() + LOCK_MS), triesLeft: 0 });
  });

  it("begin then fail four times leaves 1 try; the 5th fail locks", async () => {
    const store = await createTestStore();
    let state;
    for (let i = 0; i < 4; i++) {
      const t = await beginAttempt(store, t0);
      if (!t.allowed) throw new Error("should be allowed");
      state = await failAttempt(store, t, t0);
    }
    expect(state!.triesLeft).toBe(1);
    const fifth = await beginAttempt(store, t0);
    expect(fifth.allowed).toBe(true);
    if (!fifth.allowed) return;
    expect(await failAttempt(store, fifth, t0)).toEqual({ locked: true, retryAt: new Date(t0.getTime() + LOCK_MS), triesLeft: 0 });
  });

  it("begin during a lock is refused and does not move retryAt", async () => {
    const store = await createTestStore();
    for (let i = 0; i < 5; i++) await recordFailure(store, t0);
    const t = await beginAttempt(store, new Date(t0.getTime() + 60_000));
    expect(t.allowed).toBe(false);
    expect((await getLockState(store, new Date(t0.getTime() + 60_000))).retryAt).toEqual(new Date(t0.getTime() + LOCK_MS));
  });

  it("20 parallel begins during a lock are all refused and retryAt is unchanged", async () => {
    const store = await createTestStore();
    for (let i = 0; i < 5; i++) {
      const t = await beginAttempt(store, t0);
      if (!t.allowed) throw new Error("should be allowed");
      await failAttempt(store, t, t0);
    }
    const at = new Date(t0.getTime() + 1000);
    const tickets = await Promise.all(Array.from({ length: 20 }, () => beginAttempt(store, at)));
    expect(tickets.every((t) => !t.allowed)).toBe(true);
    expect((await getLockState(store, at)).retryAt).toEqual(new Date(t0.getTime() + LOCK_MS));
  });

  it("begins during a lock leave no stale count after it expires", async () => {
    const store = await createTestStore();
    for (let i = 0; i < 5; i++) await recordFailure(store, t0);
    await Promise.all(Array.from({ length: 5 }, () => beginAttempt(store, new Date(t0.getTime() + 1000))));
    expect(await beginAttempt(store, new Date(t0.getTime() + LOCK_MS))).toEqual({ allowed: true, count: 1 });
  });

  it("names the staff keys", () => {
    expect(UNKNOWN_STAFF_KEY).toBe("staff:?");
    expect(staffLockKey("RAHIM")).toBe("staff:RAHIM");
  });

  it("counts each key on its own: a locked person never locks the admin or another person", async () => {
    const store = await createTestStore();
    const a = staffLockKey("RAHIM");
    for (let i = 0; i < 5; i++) await recordFailure(store, t0, a);
    expect((await getLockState(store, t0, a)).locked).toBe(true);
    expect(await getLockState(store, t0)).toEqual({ locked: false, retryAt: null, triesLeft: 5 });
    expect(await getLockState(store, t0, "admin")).toEqual({ locked: false, retryAt: null, triesLeft: 5 });
    expect((await getLockState(store, t0, staffLockKey("KARIM"))).triesLeft).toBe(5);
    expect(await beginAttempt(store, t0)).toEqual({ allowed: true, count: 1 });
    expect((await beginAttempt(store, t0, a)).allowed).toBe(false);
  });

  it("begin, fail and clear touch only their own key", async () => {
    const store = await createTestStore();
    const a = staffLockKey("RAHIM");
    await recordFailure(store, t0);
    await recordFailure(store, t0, a);
    const t = await beginAttempt(store, t0, a);
    if (!t.allowed) throw new Error("should be allowed");
    expect((await failAttempt(store, t, t0, a)).triesLeft).toBe(3);
    expect((await getLockState(store, t0)).triesLeft).toBe(4);
    await clearFailures(store, t0, a);
    expect((await getLockState(store, t0, a)).triesLeft).toBe(5);
    expect((await getLockState(store, t0)).triesLeft).toBe(4);
  });

  it("begin after the lock expires is allowed with count 1", async () => {
    const store = await createTestStore();
    for (let i = 0; i < 5; i++) await recordFailure(store, t0);
    const t = await beginAttempt(store, new Date(t0.getTime() + LOCK_MS));
    expect(t).toEqual({ allowed: true, count: 1 });
  });

  it("a try prunes only old unlocked counts: never an active lock, never a recent count", async () => {
    const store = await createTestStore();
    const now = new Date(t0.getTime() + 3 * LOCK_MS);
    const old = new Date(now.getTime() - LOCK_MS - 1);
    const recent = new Date(now.getTime() - LOCK_MS + 1);
    await store.insert(loginLock).values([
      { key: "staff:OLD", failedCount: 3, lockedUntil: null, updatedAt: old },
      { key: "staff:EXPIRED", failedCount: 0, lockedUntil: new Date(old.getTime() + 1), updatedAt: old },
      { key: "staff:RECENT", failedCount: 2, lockedUntil: null, updatedAt: recent },
      { key: "admin", failedCount: 0, lockedUntil: new Date(now.getTime() + 1000), updatedAt: old },
      { key: "staff:LOCKED", failedCount: 0, lockedUntil: new Date(now.getTime() + 1000), updatedAt: old },
    ]);
    await beginAttempt(store, now, staffLockKey("NEW"));
    const keys = (await store.select({ key: loginLock.key }).from(loginLock)).map((r) => r.key).sort();
    expect(keys).toEqual(["admin", "staff:LOCKED", "staff:NEW", "staff:RECENT"]);
    expect((await getLockState(store, now, "staff:RECENT")).triesLeft).toBe(3);
    expect((await getLockState(store, now)).locked).toBe(true);
  });
});

describe("liftLock", () => {
  it("lifts an active lock and restores full tries", async () => {
    const store = await createTestStore();
    for (let i = 0; i < MAX_TRIES; i++) await recordFailure(store, t0, RECOVERY_LOCK_KEY);
    expect((await getLockState(store, t0, RECOVERY_LOCK_KEY)).locked).toBe(true);
    await liftLock(store, RECOVERY_LOCK_KEY);
    expect(await getLockState(store, t0, RECOVERY_LOCK_KEY)).toEqual({ locked: false, retryAt: null, triesLeft: MAX_TRIES });
  });

  it("leaves other keys alone", async () => {
    const store = await createTestStore();
    for (let i = 0; i < MAX_TRIES; i++) await recordFailure(store, t0);
    await liftLock(store, RECOVERY_LOCK_KEY);
    expect((await getLockState(store, t0)).locked).toBe(true);
  });
});
