"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getStore } from "@/store/client";
import { changeOwnPassword, WRONG_CURRENT_PASSWORD } from "@/store/staff";
import { ValidationError } from "@/server/errors";
import { firstPage, getPerson } from "@/auth/access";
import { NOT_ADMIN_MESSAGE } from "@/auth/admin";
import { TOO_MANY_TRIES, addressAllowed } from "@/auth/address-limit";
import { LOCK_MS, beginAttempt, clearFailures, failAttempt, staffLockKey } from "@/auth/lockout";
import { SESSION_COOKIE, SESSION_COOKIE_OPTIONS, createSession } from "@/auth/session";
import { lockedMessage } from "@/auth/sign-in";
import { MISMATCH_MESSAGE, NOT_STAFF_MESSAGE } from "./messages";

export type ChangePasswordState = { error: string | null };

/**
 * A signed-in person sets their own password. Wrong current passwords count against the same lock as sign-in
 * (`staff:<ID>`): 5 wrong, then 10 minutes locked. On success every session of theirs ends and a fresh one is made.
 */
export async function changePasswordAction(_prev: ChangePasswordState, fd: FormData): Promise<ChangePasswordState> {
  const person = await getPerson();
  if (person.kind === "visitor") return { error: NOT_ADMIN_MESSAGE };
  if (person.kind !== "staff") return { error: NOT_STAFF_MESSAGE };
  if (!(await addressAllowed("change-password"))) return { error: TOO_MANY_TRIES };

  const field = (name: string) => String(fd.get(name) ?? "").slice(0, 200);
  const current = field("current");
  const next = field("next");
  if (next !== field("repeat")) return { error: MISMATCH_MESSAGE };

  const store = await getStore();
  const now = new Date();
  const key = staffLockKey(person.id);
  const ticket = await beginAttempt(store, now, key);
  if (!ticket.allowed) return { error: lockedMessage(ticket.state.retryAt ?? new Date(now.getTime() + LOCK_MS)) };

  try {
    await changeOwnPassword(store, person.id, current, next);
  } catch (e) {
    if (!(e instanceof ValidationError)) throw e;
    if (e.message === WRONG_CURRENT_PASSWORD) {
      const after = await failAttempt(store, ticket, now, key);
      return { error: after.locked && after.retryAt ? lockedMessage(after.retryAt) : WRONG_CURRENT_PASSWORD };
    }
    // The current password was right; only the new one was refused.
    await clearFailures(store, now, key);
    return { error: e.message };
  }
  await clearFailures(store, now, key);
  const { token, expiresAt } = await createSession(store, now, person.id);
  (await cookies()).set(SESSION_COOKIE, token, { ...SESSION_COOKIE_OPTIONS, expires: expiresAt });
  redirect(firstPage(person));
}
