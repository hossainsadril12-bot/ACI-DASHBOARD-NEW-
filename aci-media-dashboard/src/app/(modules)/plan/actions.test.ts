import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CampaignInput } from "@/lib/plan";
import type { Store } from "@/store/client";
import { createTestStore } from "@/store/test-store";

const h = vi.hoisted(() => ({ store: undefined as unknown as Store, jar: new Map<string, string>(), revalidated: [] as string[] }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: (n: string) => (h.jar.has(n) ? { name: n, value: h.jar.get(n)! } : undefined) }) }));
vi.mock("next/cache", () => ({ revalidatePath: (path: string) => { h.revalidated.push(path); } }));
vi.mock("@/store/client", async (o) => ({ ...(await o<typeof import("@/store/client")>()), getStore: async () => h.store }));

const { saveCampaignAction, deleteCampaignAction, setBudgetAction } = await import("./actions");
const { NOT_ADMIN_MESSAGE } = await import("@/auth/admin");
const { SECTION_KEYS } = await import("@/auth/sections");
const { signInAsAdmin, signInAsStaff } = await import("@/auth/test-people");
const { TRY_AGAIN } = await import("@/lib/messages");
const { createBrand, createBusiness } = await import("@/store/catalog");
const { createCampaign, getPlan } = await import("@/store/plan");

const MONTH = "2026-10";
const saved = { error: null, ok: true };
let soap: number;
let campaignId: number;

const input = (patch: Partial<CampaignInput> = {}): CampaignInput => ({
  brandId: soap, name: "Puja TV burst", startDate: "2026-10-01", endDate: "2026-10-31", status: "planned", notes: "",
  lines: [{ channel: "TV", plannedAmount: 1_000_000 }], ...patch,
});
const setBudget = (fields: Record<string, string> = {}) => {
  const fd = new FormData();
  for (const [k, v] of Object.entries({ brandId: String(soap), month: MONTH, amount: "25,000,000", reason: "Puja push", ...fields })) fd.set(k, v);
  return setBudgetAction({ error: null }, fd);
};
const plan = () => getPlan(h.store, { month: MONTH });

/** Every row of the four Plan tables. */
async function tables() {
  const out: Record<string, unknown> = {};
  for (const t of ["plan_campaign", "plan_campaign_line", "plan_budget", "plan_change"]) {
    out[t] = (await h.store.$client.execute(`SELECT * FROM ${t}`)).rows.map((r) => ({ ...r }));
  }
  return out;
}

beforeEach(async () => {
  h.store = await createTestStore();
  h.jar.clear();
  await createBusiness(h.store, "Toiletries");
  soap = (await createBrand(h.store, "toiletries", "Savlon Soap")).id;
  campaignId = (await createCampaign(h.store, input())).id;
  h.revalidated = [];
});

// The admin's tests below send the same calls and see them land: the positive control for these refusals.
describe.each<[string, () => Promise<void>]>([
  ["a visitor", async () => {}],
  ["a viewer with every section", () => signInAsStaff(h.store, h.jar, { role: "viewer", sections: [...SECTION_KEYS] })],
  ["an editor with every section", () => signInAsStaff(h.store, h.jar, { role: "editor", sections: [...SECTION_KEYS] })],
])("Plan actions, called by %s", (_who, signIn) => {
  it.each<[string, () => Promise<{ error: string | null }>]>([
    ["adding a campaign", () => saveCampaignAction(null, input({ name: "New" }))],
    ["changing a campaign", () => saveCampaignAction(campaignId, input({ name: "New" }))],
    ["deleting a campaign", () => deleteCampaignAction(campaignId)],
    ["setting a budget", () => setBudget()],
  ])("%s is refused and changes nothing", async (_what, call) => {
    await signIn();
    const before = await tables();
    expect(await call()).toEqual({ error: NOT_ADMIN_MESSAGE });
    expect(await tables()).toEqual(before);
    expect(h.revalidated).toEqual([]);
  });
});

describe("Plan actions, called by the admin", () => {
  beforeEach(() => signInAsAdmin(h.store, h.jar));

  it("adds, changes and deletes a campaign, and refreshes only the Plan page", async () => {
    expect(await saveCampaignAction(null, input({ name: "Winter" }))).toEqual(saved);
    expect((await plan()).campaigns.map((c) => c.name)).toEqual(["Puja TV burst", "Winter"]);

    expect(await saveCampaignAction(campaignId, input({ name: "Puja OOH", lines: [{ channel: "OOH", plannedAmount: 5 }] }))).toEqual(saved);
    expect((await plan()).campaigns[0]).toMatchObject({ id: campaignId, name: "Puja OOH", total: 5, lines: [{ code: "OOH" }] });

    expect(await deleteCampaignAction(campaignId)).toEqual(saved);
    expect((await plan()).campaigns.map((c) => c.name)).toEqual(["Winter"]);
    expect(h.revalidated).toEqual(["/plan", "/plan", "/plan"]);
  });

  it.each([0, NaN, 1.5, "", undefined])("adds a campaign only for a null id: '%s' is Campaign not found", async (id) => {
    const before = await tables();
    expect(await saveCampaignAction(id as number, input({ name: "Stray" }))).toEqual({ error: "Campaign not found" });
    expect(await tables()).toEqual(before);
  });

  it.each([NaN, null, "5 lakh"])("refuses a planned amount of %s", async (amount) => {
    const before = await tables();
    const lines = [{ channel: "TV" as const, plannedAmount: amount as number }];
    for (const id of [null, campaignId]) {
      expect(await saveCampaignAction(id, input({ lines }))).toEqual({ error: "Planned amounts must be whole taka, 0 or more" });
    }
    expect(await tables()).toEqual(before);
  });

  it("sets a budget typed with commas, with its reason", async () => {
    expect(await setBudget()).toEqual(saved);
    expect((await plan()).rows[0]).toMatchObject({ budget: 25_000_000, reason: "Puja push" });
    expect(h.revalidated).toEqual(["/plan"]);
  });

  it.each([["blank", "  "], ["not a number", "lots"]])("refuses an amount that is %s, instead of reading it as 0", async (_label, amount) => {
    await setBudget();
    expect(await setBudget({ amount })).toEqual({ error: "Budget must be whole taka, 0 or more" });
    expect((await plan()).rows[0].budget).toBe(25_000_000);
  });

  it("gives the store's own message for a refused value, and refreshes nothing", async () => {
    expect(await saveCampaignAction(null, input({ name: " " }))).toEqual({ error: "Campaign name is required" });
    expect(await setBudget({ reason: " " })).toEqual({ error: "A reason is required for budget changes" });
    expect(h.revalidated).toEqual([]);
  });

  it("gives the plain message for an unexpected database error, never its text", async () => {
    await h.store.$client.execute("CREATE TRIGGER log_down BEFORE INSERT ON plan_change BEGIN SELECT RAISE(ABORT, 'secret detail'); END");
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      for (const call of [() => saveCampaignAction(null, input()), () => saveCampaignAction(campaignId, input()), () => deleteCampaignAction(campaignId), () => setBudget()]) {
        expect(await call()).toEqual({ error: TRY_AGAIN });
      }
      expect(quiet).toHaveBeenCalledTimes(4);
    } finally {
      quiet.mockRestore();
    }
  });
});
