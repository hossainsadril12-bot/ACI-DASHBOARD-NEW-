"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/auth/admin";
import { getStore } from "@/store/client";
import { toActionError, type ManualSaveState } from "@/server/action-state";
import { saveSiteChange } from "@/server/ooh-sites";

/** One OOH site change (add, edit, delete, pin, paste, removePhoto). The admin check first; the service parses and checks every value. */
export async function saveOohSiteAction(input: unknown): Promise<ManualSaveState & { siteId?: string }> {
  try {
    await requireAdmin();
    const { versionId, summary, siteId } = await saveSiteChange(await getStore(), input);
    revalidatePath("/ooh");
    revalidatePath("/data-entry");
    return { error: null, ok: true, versionId, summary, ...(siteId ? { siteId } : {}) };
  } catch (e) {
    return toActionError(e);
  }
}
