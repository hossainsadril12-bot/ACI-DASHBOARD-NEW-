"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/auth/admin";
import { parseAmount } from "@/lib/money";
import type { CampaignInput } from "@/lib/plan";
import { toActionError, type ActionState } from "@/server/action-state";
import { getStore } from "@/store/client";
import { createCampaign, deleteCampaign, setBudget, updateCampaign } from "@/store/plan";

const done = (): ActionState => {
  revalidatePath("/plan");
  return { error: null, ok: true };
};

export async function saveCampaignAction(id: number | null, input: CampaignInput): Promise<ActionState> {
  try {
    await requireAdmin();
    if (id === null) await createCampaign(await getStore(), input);
    else await updateCampaign(await getStore(), id, input);
    return done();
  } catch (e) {
    return toActionError(e);
  }
}

export async function deleteCampaignAction(id: number): Promise<ActionState> {
  try {
    await requireAdmin();
    await deleteCampaign(await getStore(), id);
    return done();
  } catch (e) {
    return toActionError(e);
  }
}

export async function setBudgetAction(_: ActionState, fd: FormData): Promise<ActionState> {
  try {
    await requireAdmin();
    await setBudget(await getStore(), {
      brandId: Number(fd.get("brandId")),
      month: String(fd.get("month") ?? ""),
      // A blank amount is refused, not read as 0: a budget of 0 means no budget.
      amount: parseAmount(fd.get("amount")) ?? NaN,
      reason: String(fd.get("reason") ?? ""),
    });
    return done();
  } catch (e) {
    return toActionError(e);
  }
}
