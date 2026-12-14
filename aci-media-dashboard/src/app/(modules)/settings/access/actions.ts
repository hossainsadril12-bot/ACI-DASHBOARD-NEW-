"use server";

import { getStore } from "@/store/client";
import { assertStoreEnv } from "@/store/assert-store-env";
import { NOT_ADMIN_MESSAGE, NotAdminError, requireAdmin } from "@/auth/admin";
import { TOO_MANY_TRIES, beginAddressTry } from "@/auth/address-limit";
import { makeCodeWithPassword } from "@/auth/reset-admin";

/**
 * The admin makes a new recovery code and proves it with the current password (same lock as sign-in).
 * The old code stops working. The plain code is returned once; neither it nor the password is ever logged.
 */
export async function makeRecoveryCodeAction(current: string): Promise<{ code: string } | { error: string }> {
  try {
    await requireAdmin();
  } catch (e) {
    if (e instanceof NotAdminError) return { error: NOT_ADMIN_MESSAGE };
    throw e;
  }
  const address = await beginAddressTry("change-password");
  if (!address.allowed) return { error: TOO_MANY_TRIES };
  try {
    const { adminPasswordHash } = assertStoreEnv(process.env);
    const res = await makeCodeWithPassword(await getStore(), adminPasswordHash, String(current ?? "").slice(0, 200));
    if (!res.ok) return { error: res.error };
    address.succeeded();
    return { code: res.code };
  } catch (e) {
    console.error("makeRecoveryCodeAction failed", e instanceof Error ? e.message : "unknown error"); // never the code or the password
    return { error: "Could not make a new code. Try again." };
  }
}
