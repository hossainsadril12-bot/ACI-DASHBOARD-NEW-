"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getStore } from "@/store/client";
import { assertStoreEnv } from "@/store/assert-store-env";
import { changeOwnPassword, WRONG_CURRENT_PASSWORD } from "@/store/staff";
import { ValidationError } from "@/server/errors";
import { firstPage, getPerson } from "@/auth/access";
import { NOT_ADMIN_MESSAGE } from "@/auth/admin";
import { changeAdminPassword } from "@/auth/reset-admin";
import { TOO_MANY_TRIES, beginAddressTry } from "@/auth/address-limit";
import { LOCK_MS, beginAttempt, clearFailures, failAttempt, staffLockKey } from "@/auth/lockout";
import { SESSION_COOKIE, SESSION_COOKIE_OPTIONS, createSession } from "@/auth/session";
import type { ChangePasswordState } from "./fields";
import { MISMATCH_MESSAGE, changeLockedMessage } from "./messages";

/**
 * A signed-in person sets their own password. Wrong current passwords count against the same lock as sign-in
 * (`staff:<ID>`): 5 wrong, then 10 minutes locked. On success every session of theirs ends and a fresh one is made.
 */
export async function changePasswordAction(_prev: ChangePasswordState, fd: FormData): Promise<ChangePasswordState> {
  const person = await getPerson();
  if (person.kind === "visitor") return { error: NOT_ADMIN_MESSAGE };
  const address = await beginAddressTry("change-password");
  if (!address.allowed) return { error: TOO_MANY_TRIES };

  const field = (name: string) => String(fd.get(name) ?? "").slice(0, 200);
  if (person.kind === "admin") return changeAsAdmin(address, field("current"), field("next"), field("repeat"));
  const current = field("current");
  const next = field("next");
  if (next !== field("repeat")) return { error: MISMATCH_MESSAGE, invalid: "new" };

  const store = await getStore();
  const now = new Date();
  const key = staffLockKey(person.id);
  const ticket = await beginAttempt(store, now, key);
  if (!ticket.allowed) return { error: changeLockedMessage(ticket.state.retryAt ?? new Date(now.getTime() + LOCK_MS)) };

  try {
    await changeOwnPassword(store, person.id, current, next);
  } catch (e) {
    if (!(e instanceof ValidationError)) throw e;
    if (e.message === WRONG_CURRENT_PASSWORD) {
      const after = await failAttempt(store, ticket, now, key);
      return after.locked && after.retryAt ? { error: changeLockedMessage(after.retryAt) } : { error: WRONG_CURRENT_PASSWORD, invalid: "current" };
    }
    // The current password was right; the new one was refused, or the password changed meanwhile (no field to mark).
    await clearFailures(store, now, key);
    return /changed elsewhere/.test(e.message) ? { error: e.message } : { error: e.message, invalid: "new" };
  }
  address.succeeded();
  await clearFailures(store, now, key);
  const { token, expiresAt } = await createSession(store, now, person.id);
  (await cookies()).set(SESSION_COOKIE, token, { ...SESSION_COOKIE_OPTIONS, expires: expiresAt });
  redirect(firstPage(person));
}

/** The admin's own password: the same lock as sign-in (`admin`). Every other admin session ends; this one stays. */
async function changeAsAdmin(
  address: { succeeded: () => void },
  current: string,
  next: string,
  repeat: string,
): Promise<ChangePasswordState> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value ?? "";
  const { adminPasswordHash } = assertStoreEnv(process.env);
  const result = await changeAdminPassword(await getStore(), adminPasswordHash, { current, next, repeat }, token);
  if (!result.ok) return { error: result.error, invalid: result.invalid };
  address.succeeded();
  redirect("/settings/access");
}
