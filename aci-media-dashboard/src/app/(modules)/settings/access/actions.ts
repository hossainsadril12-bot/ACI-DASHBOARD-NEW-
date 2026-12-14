"use server";

import { getStore } from "@/store/client";
import { NOT_ADMIN_MESSAGE, NotAdminError, requireAdmin } from "@/auth/admin";
import { makeRecoveryCode } from "@/auth/admin-credentials";

/** The admin makes a new recovery code. The old one stops working. The plain code is returned once and never logged. */
export async function makeRecoveryCodeAction(): Promise<{ code: string } | { error: string }> {
  try {
    await requireAdmin();
  } catch (e) {
    if (e instanceof NotAdminError) return { error: NOT_ADMIN_MESSAGE };
    throw e;
  }
  const store = await getStore();
  const now = new Date();
  const code = await store.transaction((tx) => makeRecoveryCode(tx, now));
  return { code };
}
