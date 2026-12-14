import { eq, sql } from "drizzle-orm";
import { loginLock } from "@/store/schema";
import type { Store, StoreTx } from "@/store/client";

export const MAX_TRIES = 5;
export const LOCK_MS = 10 * 60 * 1000;
/**
 * The admin's count. Every well-formed staff ID has `staff:<ID>`, whether or not that person exists, so the lock
 * never tells which IDs exist. Only badly formed input shares one count.
 */
export const ADMIN_LOCK_KEY = "admin";
/** The public admin-reset form has its own count, apart from sign-in. */
export const RECOVERY_LOCK_KEY = "recovery";
export const UNKNOWN_STAFF_KEY = "staff:?";
export const staffLockKey = (id: string) => `staff:${id}`;

export type LockState = { locked: boolean; retryAt: Date | null; triesLeft: number };

export async function getLockState(store: Store, now: Date = new Date(), key: string = ADMIN_LOCK_KEY): Promise<LockState> {
  const row = await store.query.loginLock.findFirst({ where: eq(loginLock.key, key) });
  if (row?.lockedUntil && row.lockedUntil > now) return { locked: true, retryAt: row.lockedUntil, triesLeft: 0 };
  return { locked: false, retryAt: null, triesLeft: MAX_TRIES - (row?.failedCount ?? 0) };
}

export type AttemptTicket = { allowed: true; count: number } | { allowed: false; state: LockState };

/** Set the lock only if no future lock is already set, so a straggler never moves retryAt. */
async function lockNow(store: Store, now: Date, key: string): Promise<void> {
  await store
    .update(loginLock)
    .set({ failedCount: 0, lockedUntil: new Date(now.getTime() + LOCK_MS), updatedAt: now })
    .where(
      sql`${loginLock.key} = ${key} AND (${loginLock.lockedUntil} IS NULL OR ${loginLock.lockedUntil} <= ${now.getTime()})`,
    );
}

/**
 * Drop counts nobody has touched for a lock's length and that hold no active lock, so junk IDs cannot fill the
 * table. A count that old would be forgotten anyway; an active lock (the admin's or anyone's) is never touched.
 */
async function pruneStale(store: Store, now: Date): Promise<void> {
  const ms = now.getTime();
  await store
    .delete(loginLock)
    .where(
      sql`(${loginLock.lockedUntil} IS NULL OR ${loginLock.lockedUntil} <= ${ms}) AND ${loginLock.updatedAt} < ${ms - LOCK_MS}`,
    );
}

/** Count this try BEFORE the password is checked, in one SQL statement, so parallel tries cannot overrun the limit. */
export async function beginAttempt(store: Store, now: Date = new Date(), key: string = ADMIN_LOCK_KEY): Promise<AttemptTicket> {
  const ms = now.getTime();
  await pruneStale(store, now);
  const [row] = await store
    .insert(loginLock)
    .values({ key, failedCount: 1, lockedUntil: null, updatedAt: now })
    .onConflictDoUpdate({
      target: loginLock.key,
      set: {
        failedCount: sql`CASE WHEN ${loginLock.lockedUntil} IS NOT NULL AND ${loginLock.lockedUntil} <= ${ms} THEN 1 ELSE ${loginLock.failedCount} + 1 END`,
        lockedUntil: sql`CASE WHEN ${loginLock.lockedUntil} <= ${ms} THEN NULL ELSE ${loginLock.lockedUntil} END`,
        updatedAt: now,
      },
      setWhere: sql`${loginLock.lockedUntil} IS NULL OR ${loginLock.lockedUntil} <= ${ms}`,
    })
    .returning({ failedCount: loginLock.failedCount });
  if (!row) return { allowed: false, state: await getLockState(store, now, key) };
  if (row.failedCount > MAX_TRIES) {
    await lockNow(store, now, key);
    return { allowed: false, state: await getLockState(store, now, key) };
  }
  return { allowed: true, count: row.failedCount };
}

/** The password was wrong. The try was already counted by beginAttempt. */
export async function failAttempt(
  store: Store,
  ticket: Extract<AttemptTicket, { allowed: true }>,
  now: Date = new Date(),
  key: string = ADMIN_LOCK_KEY,
): Promise<LockState> {
  if (ticket.count >= MAX_TRIES) await lockNow(store, now, key);
  return getLockState(store, now, key);
}

export async function recordFailure(store: Store, now: Date = new Date(), key: string = ADMIN_LOCK_KEY): Promise<LockState> {
  const ticket = await beginAttempt(store, now, key);
  if (!ticket.allowed) return ticket.state;
  return failAttempt(store, ticket, now, key);
}

/** Good sign-in: reset the count. Never lifts an active lock. */
export async function clearFailures(store: Store, now: Date = new Date(), key: string = ADMIN_LOCK_KEY): Promise<void> {
  await store
    .insert(loginLock)
    .values({ key, failedCount: 0, lockedUntil: null, updatedAt: now })
    .onConflictDoUpdate({
      target: loginLock.key,
      set: { failedCount: 0, lockedUntil: null, updatedAt: now },
      setWhere: sql`${loginLock.lockedUntil} IS NULL OR ${loginLock.lockedUntil} <= ${now.getTime()}`,
    });
}

/** Delete the row for this key: lifts even an active lock and restores full tries. */
export async function liftLock(store: Store | StoreTx, key: string): Promise<void> {
  await store.delete(loginLock).where(eq(loginLock.key, key));
}
