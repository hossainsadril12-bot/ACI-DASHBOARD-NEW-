"use server";

import { revalidatePath } from "next/cache";
import { businessScopeFor, getPerson } from "@/auth/access";
import { requireAdmin, requireDataEntry } from "@/auth/admin";
import type { BusinessScope } from "@/lib/business-scope";
import { getStore, type Store } from "@/store/client";
import { restoreVersion } from "@/store/datasets";
import { ValidationError } from "@/server/errors";
import { changeBillboard, saveChannel, saveFy, type ManualSaved } from "@/server/manual-entry";
import { toActionError, type ActionState, type ManualSaveState } from "@/server/action-state";

export async function restoreVersionAction(versionId: number): Promise<ActionState> {
  try {
    await requireAdmin();
    if (!Number.isInteger(versionId) || versionId < 1) throw new ValidationError("That upload no longer exists.");
    await restoreVersion(await getStore(), versionId);
    revalidatePath("/data-entry");
    return { error: null, ok: true };
  } catch (e) {
    return toActionError(e);
  }
}

// Channel cost has no business split: an editor's save covers it whole, as the spec gives the whole section.

/** The data-entry check first (the admin or an editor), then the save with the person's own businesses (all for the
 *  admin); the service parses and checks every value, and refuses a row of another business. */
async function manualSave(save: (store: Store, scope: BusinessScope) => Promise<ManualSaved>): Promise<ManualSaveState> {
  try {
    await requireDataEntry();
    const scope = businessScopeFor(await getPerson(), null);
    const { versionId, summary } = await save(await getStore(), scope);
    revalidatePath("/data-entry");
    return { error: null, ok: true, versionId, summary };
  } catch (e) {
    return toActionError(e);
  }
}

export async function saveChannelAction(input: unknown): Promise<ManualSaveState> {
  return manualSave((store) => saveChannel(store, input));
}

export async function saveFyAction(input: unknown): Promise<ManualSaveState> {
  return manualSave((store, scope) => saveFy(store, input, new Date(), scope));
}

export async function changeBillboardAction(input: unknown): Promise<ManualSaveState> {
  return manualSave((store, scope) => changeBillboard(store, input, scope));
}
