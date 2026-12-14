import { eq } from "drizzle-orm";
import type { Store } from "@/store/client";
import { setting } from "@/store/schema";
import { WRONG_CURRENT_PASSWORD } from "@/store/staff";
import { MISMATCH_MESSAGE, changeLockedMessage, dhakaClock } from "@/app/change-password/messages";
import { RECOVERY_HASH_KEY, checkRecoveryCode, getAdminPasswordHash, makeRecoveryCode, setAdminPassword } from "./admin-credentials";
import { ADMIN_LOCK_KEY, LOCK_MS, RECOVERY_LOCK_KEY, beginAttempt, clearFailures, failAttempt, getLockState, liftLock } from "./lockout";
import { checkPasswordRules, hashPassword, verifyPassword } from "./password";
import { createSession, deleteAdminSessions } from "./session";
import { sameText } from "./sign-in";

/** One plain line for the server log: what happened, never a password, code or hash. */
const audit = (what: string): void => console.info(`[admin] ${what}`);

export const RESET_WRONG_MESSAGE = "The user name or recovery code is wrong. Check both and try again.";
export const resetLockedMessage = (retryAt: Date): string =>
  `Too many wrong tries. Password reset is locked until ${dhakaClock(retryAt)} (Dhaka time).`;

export type ResetInput = { user: string; code: string; next: string; repeat: string };
export type ResetResult =
  | { ok: true; token: string; expiresAt: Date; code: string }
  | { ok: false; error: string; invalid?: "code" | "new" };

/** The cheap checks on the new password: no hashing, never counts a try. Returns the error to show, or null. */
function checkNew(next: string, repeat: string): string | null {
  if (next !== repeat) return MISMATCH_MESSAGE;
  return checkPasswordRules(next);
}

/** The public reset: the user name and a recovery code set a new admin password. One use per code. */
export async function attemptAdminReset(
  store: Store,
  admin: { user: string },
  input: ResetInput,
  now: Date = new Date(),
): Promise<ResetResult> {
  const problem = checkNew(input.next, input.repeat);
  if (problem) return { ok: false, error: problem, invalid: "new" };

  const key = RECOVERY_LOCK_KEY;
  const ticket = await beginAttempt(store, now, key);
  if (!ticket.allowed) {
    return { ok: false, error: resetLockedMessage(ticket.state.retryAt ?? new Date(now.getTime() + LOCK_MS)) };
  }

  const userOk = sameText(input.user.trim(), admin.user);
  const check = await checkRecoveryCode(store, input.code);
  const wrong = async (): Promise<ResetResult> => {
    const after = await failAttempt(store, ticket, now, key);
    if (after.locked && after.retryAt) return { ok: false, error: resetLockedMessage(after.retryAt) };
    return { ok: false, error: RESET_WRONG_MESSAGE, invalid: "code" };
  };
  if (!userOk || !check.ok || !check.hash) return wrong();

  const lock = await getLockState(store, now, key);
  if (lock.locked && lock.retryAt) return { ok: false, error: resetLockedMessage(lock.retryAt) };

  // Hash only now: a wrong code never costs a bcrypt round.
  const hash = await hashPassword(input.next);
  const matched = check.hash;
  const code = await store.transaction(async (tx) => {
    // One use: the code that matched must still be the stored one.
    const row = await tx.query.setting.findFirst({ where: eq(setting.key, RECOVERY_HASH_KEY) });
    if (row?.value !== matched) return null;
    await setAdminPassword(tx, hash, now);
    const made = await makeRecoveryCode(tx, now);
    await deleteAdminSessions(tx);
    await liftLock(tx, ADMIN_LOCK_KEY);
    await liftLock(tx, RECOVERY_LOCK_KEY);
    return made;
  });
  if (code === null) return wrong();

  const { token, expiresAt } = await createSession(store, now);
  audit("password reset with a recovery code");
  return { ok: true, token, expiresAt, code };
}

export type AdminChangeInput = { current: string; next: string; repeat: string };
export type AdminChangeResult = { ok: true } | { ok: false; error: string; invalid?: "current" | "new" };

/** The signed-in admin changes their own password. The recovery code is untouched. */
export async function changeAdminPassword(
  store: Store,
  envHash: string,
  input: AdminChangeInput,
  keepToken: string,
  now: Date = new Date(),
): Promise<AdminChangeResult> {
  const problem = checkNew(input.next, input.repeat);
  if (problem) return { ok: false, error: problem, invalid: "new" };

  const key = ADMIN_LOCK_KEY;
  const ticket = await beginAttempt(store, now, key);
  if (!ticket.allowed) {
    return { ok: false, error: changeLockedMessage(ticket.state.retryAt ?? new Date(now.getTime() + LOCK_MS)) };
  }
  const live = await getAdminPasswordHash(store, envHash);
  if (!(await verifyPassword(input.current, live))) {
    const after = await failAttempt(store, ticket, now, key);
    if (after.locked && after.retryAt) return { ok: false, error: changeLockedMessage(after.retryAt) };
    return { ok: false, error: WRONG_CURRENT_PASSWORD, invalid: "current" };
  }
  const lock = await getLockState(store, now, key);
  if (lock.locked && lock.retryAt) return { ok: false, error: changeLockedMessage(lock.retryAt) };
  const hash = await hashPassword(input.next);
  await store.transaction(async (tx) => {
    await setAdminPassword(tx, hash, now);
    await deleteAdminSessions(tx, keepToken);
  });
  await clearFailures(store, now, key);
  audit("password changed");
  return { ok: true };
}

export type MakeCodeResult = { ok: true; code: string } | { ok: false; error: string };

/** The signed-in admin makes a new recovery code, and proves it with the current password (same lock as sign-in). */
export async function makeCodeWithPassword(
  store: Store,
  envHash: string,
  current: string,
  now: Date = new Date(),
): Promise<MakeCodeResult> {
  const key = ADMIN_LOCK_KEY;
  const ticket = await beginAttempt(store, now, key);
  if (!ticket.allowed) {
    return { ok: false, error: changeLockedMessage(ticket.state.retryAt ?? new Date(now.getTime() + LOCK_MS)) };
  }
  const live = await getAdminPasswordHash(store, envHash);
  if (!(await verifyPassword(current, live))) {
    const after = await failAttempt(store, ticket, now, key);
    if (after.locked && after.retryAt) return { ok: false, error: changeLockedMessage(after.retryAt) };
    return { ok: false, error: WRONG_CURRENT_PASSWORD };
  }
  const lock = await getLockState(store, now, key);
  if (lock.locked && lock.retryAt) return { ok: false, error: changeLockedMessage(lock.retryAt) };
  await clearFailures(store, now, key);
  const code = await store.transaction((tx) => makeRecoveryCode(tx, now));
  audit("new recovery code made");
  return { ok: true, code };
}

/** The last resort, from the server: set the password and make a new code. Throws hashPassword's rule errors. */
export async function serverResetAdmin(store: Store, plain: string, now: Date = new Date()): Promise<string> {
  const hash = await hashPassword(plain);
  const code = await store.transaction(async (tx) => {
    await setAdminPassword(tx, hash, now);
    const made = await makeRecoveryCode(tx, now);
    await deleteAdminSessions(tx);
    await liftLock(tx, ADMIN_LOCK_KEY);
    await liftLock(tx, RECOVERY_LOCK_KEY);
    return made;
  });
  audit("password reset from the server");
  return code;
}
