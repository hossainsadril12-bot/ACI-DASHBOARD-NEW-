"use server";

import { cookies } from "next/headers";
import { getStore } from "@/store/client";
import { assertStoreEnv } from "@/store/assert-store-env";
import { TOO_MANY_TRIES, beginAddressTry } from "@/auth/address-limit";
import { attemptAdminReset } from "@/auth/reset-admin";
import { SESSION_COOKIE, SESSION_COOKIE_OPTIONS } from "@/auth/session";

/** `code` is the new recovery code, set only on success. It travels in the action state, never in a URL. */
export type ResetState = { error: string | null; invalid?: "code" | "new"; code?: string };

export async function resetAction(_prev: ResetState, fd: FormData): Promise<ResetState> {
  let adminUser: string;
  try {
    ({ adminUser } = assertStoreEnv(process.env));
  } catch (e) {
    console.error("Sign-in is not set up:", e);
    return { error: "Sign-in is not set up yet. Ask the person who runs the server." };
  }
  const address = await beginAddressTry("reset");
  if (!address.allowed) return { error: TOO_MANY_TRIES };
  const field = (name: string) => String(fd.get(name) ?? "").slice(0, 200);
  const result = await attemptAdminReset(
    await getStore(),
    { user: adminUser },
    { user: field("user"), code: field("code"), next: field("next"), repeat: field("repeat") },
  );
  if (!result.ok) return { error: result.error, invalid: result.invalid };
  address.succeeded();
  (await cookies()).set(SESSION_COOKIE, result.token, { ...SESSION_COOKIE_OPTIONS, expires: result.expiresAt });
  return { error: null, code: result.code };
}
