"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/auth/admin";
import { parseRate } from "@/lib/pages/settings";
import { rateText } from "@/lib/usd-rate";
import { toActionError, type ActionState } from "@/server/action-state";
import { getStore } from "@/store/client";
import { setUsdRate } from "@/store/settings";

export type RateState = ActionState & { message?: string };

/** 7.2: the admin's BDT per USD rate. The admin check comes before the form is read. */
export async function saveUsdRateAction(_: RateState, fd: FormData): Promise<RateState> {
  try {
    await requireAdmin();
    const parsed = parseRate(fd);
    if (!parsed.ok) return { error: parsed.error };
    await setUsdRate(await getStore(), parsed.rate);
    // Home, 2.4 and every other page that converts digital spend read the rate.
    revalidatePath("/", "layout");
    return { error: null, ok: true, message: `Saved. Digital spend now uses BDT ${rateText(parsed.rate)} per USD.` };
  } catch (e) {
    return toActionError(e);
  }
}
