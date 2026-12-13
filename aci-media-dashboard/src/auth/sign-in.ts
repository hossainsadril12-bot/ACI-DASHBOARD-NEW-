import { createHash, timingSafeEqual } from "node:crypto";
import type { Store } from "@/store/client";
import { getStaff, getStaffHash, normStaffId } from "@/store/staff";
import { verifyPassword } from "./password";
import {
  ADMIN_LOCK_KEY,
  LOCK_MS,
  UNKNOWN_STAFF_KEY,
  beginAttempt,
  clearFailures,
  failAttempt,
  getLockState,
  staffLockKey,
} from "./lockout";
import { createSession, deleteSession } from "./session";

export type SignInResult =
  | { ok: true; token: string; expiresAt: Date; staffId: string | null; mustChange: boolean }
  | { ok: false; error: string };

/**
 * A cost-12 bcrypt hash of a random string nobody kept. An unknown staff ID is checked against it,
 * so it takes as long as a real one and the reply cannot tell an attacker which IDs exist.
 */
export const DUMMY_HASH =
  "bcrypt:JDJiJDEyJC5RY2RJNi81RWloTHRpZ1FvMW8yeC5jeEhMV1hxTWxnTEMyeDBvV3pQYk9qRC84NzZQQzMu";

const sameText = (a: string, b: string) =>
  timingSafeEqual(createHash("sha256").update(a).digest(), createHash("sha256").update(b).digest());

export function lockedMessage(retryAt: Date): string {
  const time = retryAt.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Dhaka" });
  return `Too many wrong tries. Sign-in is locked until ${time} (Dhaka time).`;
}

/** The one reply for every wrong try, admin or person, so it never tells which names or IDs exist. */
export const WRONG_MESSAGE = "Wrong staff ID or password.";

/**
 * The one place that decides a sign-in, for the admin and for people. Counts the try first, per account,
 * so a locked account never reaches the password check and parallel guesses cannot overrun the limit.
 */
export async function attemptSignIn(
  store: Store,
  admin: { user: string; passwordHash: string },
  input: { user: string; password: string },
  now: Date = new Date(),
): Promise<SignInResult> {
  const typed = input.user.trim();
  if (sameText(typed, admin.user)) return adminSignIn(store, admin, input.password, now);
  return staffSignIn(store, typed, input.password, now);
}

async function adminSignIn(
  store: Store,
  admin: { user: string; passwordHash: string },
  password: string,
  now: Date,
): Promise<SignInResult> {
  const key = ADMIN_LOCK_KEY;
  const ticket = await beginAttempt(store, now, key);
  if (!ticket.allowed) return { ok: false, error: lockedMessage(ticket.state.retryAt ?? new Date(now.getTime() + LOCK_MS)) };

  if (!(await verifyPassword(password, admin.passwordHash))) {
    const after = await failAttempt(store, ticket, now, key);
    if (after.locked && after.retryAt) return { ok: false, error: lockedMessage(after.retryAt) };
    return { ok: false, error: WRONG_MESSAGE };
  }
  // A right password while a lock exists (set by a parallel request) is still refused.
  const lock = await getLockState(store, now, key);
  if (lock.locked && lock.retryAt) return { ok: false, error: lockedMessage(lock.retryAt) };
  await clearFailures(store, now, key);
  const { token, expiresAt } = await createSession(store, now);
  return { ok: true, token, expiresAt, staffId: null, mustChange: false };
}

async function staffSignIn(store: Store, typed: string, password: string, now: Date): Promise<SignInResult> {
  const id = normStaffId(typed);
  // Keyed by the typed ID, never by whether the person exists, so a lock looks the same for every ID.
  const key = id ? staffLockKey(id) : UNKNOWN_STAFF_KEY;

  const ticket = await beginAttempt(store, now, key);
  if (!ticket.allowed) return { ok: false, error: lockedMessage(ticket.state.retryAt ?? new Date(now.getTime() + LOCK_MS)) };
  const found = id ? await getStaffHash(store, id) : null;

  const wrong = async (): Promise<SignInResult> => {
    const after = await failAttempt(store, ticket, now, key);
    if (after.locked && after.retryAt) return { ok: false, error: lockedMessage(after.retryAt) };
    return { ok: false, error: WRONG_MESSAGE };
  };

  // Always runs, so an unknown ID takes the same time as a known one.
  const passOk = await verifyPassword(password, found?.hash ?? DUMMY_HASH);
  if (!id || !found || !found.active || !passOk) return wrong();

  const lock = await getLockState(store, now, key);
  if (lock.locked && lock.retryAt) return { ok: false, error: lockedMessage(lock.retryAt) };

  // Make the session, then read the person again: if they were switched off or given a new password
  // meanwhile, the session goes.
  const { token, expiresAt } = await createSession(store, now, id);
  const person = await getStaff(store, id);
  const stored = await getStaffHash(store, id);
  if (!person || !person.active || !stored || !stored.active || stored.hash !== found.hash) {
    await deleteSession(store, token);
    return wrong();
  }
  await clearFailures(store, now, key);
  return { ok: true, token, expiresAt, staffId: id, mustChange: person.mustChange };
}
