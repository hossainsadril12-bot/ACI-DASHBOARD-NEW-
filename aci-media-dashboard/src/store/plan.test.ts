import { beforeEach, describe, expect, it } from "vitest";
import { PLAN_CHANNELS, type CampaignInput } from "@/lib/plan";
import { ValidationError } from "@/server/errors";
import { createBrand, createBusiness, renameBrand, setBrandHidden, setBusinessHidden } from "./catalog";
import type { Store } from "./client";
import { STALE_MESSAGE, publishVersion } from "./datasets";
import { createCampaign, deleteCampaign, getPlan, setBudget, updateCampaign } from "./plan";
import { planChange } from "./schema";
import { createTestStore } from "./test-store";

const NOW = new Date("2026-12-22T06:00:00Z");
const MAX_TAKA = 1_000_000_000_000;

let store: Store;
let soap: number;
let salt: number;

const base = (): CampaignInput => ({
  brandId: soap,
  name: "Puja TV burst",
  startDate: "2026-10-22",
  endDate: "2026-11-10",
  status: "planned",
  notes: null,
  lines: [{ channel: "TV", plannedAmount: 1_000_000 }],
});
const plan = (month: string, brandId?: number) => getPlan(store, { month, brandId, now: NOW });
const names = async (month: string, brandId?: number) => (await plan(month, brandId)).campaigns.map((c) => c.name);
const row = async (month: string, brandId: number) => (await plan(month)).rows.find((r) => r.brandId === brandId);
const changes = () => store.select().from(planChange).orderBy(planChange.id);

/** Starts the saves together. Gives the places of those that landed, at least one; any other got the plain refusal. */
async function overlap(saves: (() => Promise<void>)[]): Promise<number[]> {
  const results = await Promise.allSettled(saves.map((save) => save()));
  for (const r of results) if (r.status === "rejected") expect(r.reason).toEqual(new ValidationError(STALE_MESSAGE));
  const landed = results.flatMap((r, i) => (r.status === "fulfilled" ? [i] : []));
  expect(landed.length).toBeGreaterThan(0);
  return landed;
}

/** FY 2026-27 spend in BDT Mn, Jul first. */
async function publishFy(rows: { b: string; med: string; m: number[] }[]) {
  await publishVersion(store, {
    datasetKey: "fy", kind: "fy", label: "FY spend, FY 2026-27", source: "manual", summary: { fyStart: 2026 },
    data: rows.map((r) => ({ biz: "Toiletries", py: 0, ...r, m: [...r.m, ...Array(12 - r.m.length).fill(0)] })),
  });
}

beforeEach(async () => {
  store = await createTestStore();
  await createBusiness(store, "Toiletries");
  await createBusiness(store, "Foods");
  soap = (await createBrand(store, "toiletries", "Savlon Soap")).id;
  salt = (await createBrand(store, "foods", "ACI Pure Salt")).id;
});

describe("campaign refusals", () => {
  const tv = (plannedAmount: unknown) => ({ lines: [{ channel: "TV", plannedAmount }] });
  const cases: [string, Record<string, unknown>, RegExp][] = [
    ["empty name", { name: " " }, /^Campaign name is required$/],
    ["a name that is not text", { name: 5 }, /^Campaign name is required$/],
    ["a name over 120 characters", { name: "x".repeat(121) }, /120 characters/],
    ["bad date", { startDate: "2026-13-01" }, /valid dates/],
    ["a date that is not text", { endDate: 20261110 }, /valid dates/],
    ["end before start", { startDate: "2026-10-10", endDate: "2026-10-01" }, /^End date is before start date$/],
    ["over 1,096 days", { startDate: "2026-01-01", endDate: "2029-01-01" }, /1,096 days/],
    ["unknown status", { status: "paused" }, /status/i],
    ["notes over 500 characters", { notes: "x".repeat(501) }, /500 characters/],
    ["notes that are not text", { notes: 5 }, /notes/i],
    ["no lines", { lines: [] }, /^Add at least one channel with a planned amount$/],
    ["null lines", { lines: null }, /^Add at least one channel with a planned amount$/],
    ["a null line", { lines: [null] }, /channel/i],
    ["unknown channel", { lines: [{ channel: "CINEMA", plannedAmount: 5 }] }, /^Unknown channel$/],
    ["the same channel twice", { lines: [{ channel: "TV", plannedAmount: 5 }, { channel: "TV", plannedAmount: 6 }] }, /^Each channel can appear only once$/],
    ["negative amount", tv(-5), /^Planned amounts must be whole taka, 0 or more$/],
    ["fractional amount", tv(1.5), /^Planned amounts must be whole taka, 0 or more$/],
    ["an amount as text", tv("5"), /^Planned amounts must be whole taka, 0 or more$/],
    ["an amount over the limit", tv(MAX_TAKA + 1), /1,000,000,000,000/],
    ["unknown brand", { brandId: 99999 }, /^Brand not found$/],
    ["a brand id as text", { brandId: "1" }, /^Brand not found$/],
  ];

  it.each(cases)("refuses %s, on create and on update", async (_label, patch, message) => {
    const bad = { ...base(), ...patch } as CampaignInput;
    const { id } = await createCampaign(store, base());
    for (const attempt of [() => createCampaign(store, bad), () => updateCampaign(store, id, bad)]) {
      const e = await attempt().then(() => null, (x: unknown) => x);
      expect(e).toBeInstanceOf(ValidationError);
      expect((e as Error).message).toMatch(message);
    }
    expect(await names("2026-10")).toEqual(["Puja TV burst"]);
    expect(await changes()).toHaveLength(1);
  });

  it("refuses something that is not a campaign at all", async () => {
    for (const bad of [null, undefined, "x"]) await expect(createCampaign(store, bad as never)).rejects.toThrow(ValidationError);
  });

  it("takes every value at its limit", async () => {
    await createCampaign(store, {
      ...base(), name: "x".repeat(120), notes: "n".repeat(500), startDate: "2026-01-01", endDate: "2028-12-31",
      lines: [{ channel: "TV", plannedAmount: MAX_TAKA }, { channel: "OOH", plannedAmount: 0 }],
    });
    expect((await plan("2026-10")).campaigns[0]).toMatchObject({ total: MAX_TAKA, name: "x".repeat(120) });
  });
});

describe("campaigns", () => {
  it("creates, lists with lines in channel order and logs", async () => {
    const { id } = await createCampaign(store, {
      ...base(), name: "  Puja   TV burst ", notes: "  ",
      lines: [{ channel: "META", plannedAmount: 300 }, { channel: "TV", plannedAmount: 700 }],
    });
    const { campaigns } = await plan("2026-10");
    expect(campaigns).toEqual([{
      id, brandId: soap, brandName: "Savlon Soap", name: "Puja TV burst", startDate: "2026-10-22", endDate: "2026-11-10",
      status: "planned", notes: null, updatedAt: expect.stringMatching(/^\d{4}-\d\d-\d\dT.*Z$/), total: 1000,
      lines: [{ code: "TV", name: "TV", plannedAmount: 700 }, { code: "META", name: "Meta", plannedAmount: 300 }],
    }]);
    expect(await changes()).toMatchObject([{ entity: "campaign", entityKey: String(id), action: "create", before: null, after: campaigns[0], reason: null }]);
  });

  it("filters by month and brand, sorted by start date", async () => {
    await createCampaign(store, { ...base(), brandId: salt, name: "Salt Nov", startDate: "2026-11-05", endDate: "2026-12-10" });
    await createCampaign(store, base());
    expect(await names("2026-09")).toEqual([]);
    expect(await names("2026-11")).toEqual(["Puja TV burst", "Salt Nov"]);
    expect(await names("2026-12")).toEqual(["Salt Nov"]);
    expect(await names("2026-11", salt)).toEqual(["Salt Nov"]);
  });

  it("updates the campaign and its lines, then deletes, logging each", async () => {
    const { id } = await createCampaign(store, base());
    await updateCampaign(store, id, { ...base(), name: "Puja burst", status: "live", lines: [{ channel: "PRESS", plannedAmount: 50 }] });
    const [v] = (await plan("2026-10")).campaigns;
    expect(v).toMatchObject({ id, name: "Puja burst", status: "live", total: 50 });
    expect(v.lines.map((l) => l.code)).toEqual(["PRESS"]);
    await deleteCampaign(store, id);
    expect(await names("2026-10")).toEqual([]);
    expect(await changes()).toMatchObject([
      { action: "create", before: null, after: { name: "Puja TV burst", total: 1_000_000 } },
      { action: "update", before: { name: "Puja TV burst", total: 1_000_000 }, after: { name: "Puja burst", total: 50 } },
      { action: "delete", before: { name: "Puja burst", total: 50 }, after: null },
    ]);
  });

  it("refuses to change or delete a campaign that is not there", async () => {
    for (const id of [999, "1", null, 1.5] as number[]) {
      await expect(updateCampaign(store, id, base())).rejects.toThrow(/^Campaign not found$/);
      await expect(deleteCampaign(store, id)).rejects.toThrow(/^Campaign not found$/);
    }
    expect(await changes()).toEqual([]);
  });

  it("leaves the campaign and its lines as they were when an update fails", async () => {
    const { id } = await createCampaign(store, base());
    const before = (await plan("2026-10")).campaigns;
    await expect(updateCampaign(store, id, { ...base(), brandId: 99999, name: "Lost", lines: [{ channel: "OOH", plannedAmount: 1 }] })).rejects.toThrow(ValidationError);
    expect((await plan("2026-10")).campaigns).toEqual(before);
  });

  it("rolls the campaign and its lines back when the change log cannot be written", async () => {
    const { id } = await createCampaign(store, base());
    const before = (await plan("2026-10")).campaigns;
    await store.$client.execute("CREATE TRIGGER log_down BEFORE INSERT ON plan_change BEGIN SELECT RAISE(ABORT, 'down'); END");
    await expect(updateCampaign(store, id, { ...base(), name: "Lost", lines: [{ channel: "OOH", plannedAmount: 1 }] })).rejects.toThrow();
    await expect(deleteCampaign(store, id)).rejects.toThrow();
    expect((await plan("2026-10")).campaigns).toEqual(before);
  });

  it("never mixes two overlapping updates: the one that loses gets the plain refusal", async () => {
    const { id } = await createCampaign(store, base());
    const edits: CampaignInput[] = [
      { ...base(), name: "Edit A", lines: [{ channel: "TV", plannedAmount: 1 }, { channel: "OOH", plannedAmount: 2 }] },
      { ...base(), name: "Edit B", lines: [{ channel: "PRESS", plannedAmount: 30 }] },
    ];
    const landed = await overlap(edits.map((e) => () => updateCampaign(store, id, e)));
    const last = edits[landed[landed.length - 1]];
    const [c] = (await plan("2026-10")).campaigns;
    expect({ name: c.name, lines: c.lines.map((l) => ({ channel: l.code, plannedAmount: l.plannedAmount })) }).toEqual({ name: last.name, lines: last.lines });
    expect((await changes()).slice(1)).toMatchObject(landed.map((i) => ({ action: "update", after: { name: edits[i].name } })));
  });
});

describe("budgets", () => {
  const budget = () => ({ brandId: soap, month: "2026-10", amount: 100, reason: "Initial" });

  it.each<[string, Record<string, unknown>, RegExp]>([
    ["no reason", { reason: " " }, /^A reason is required for budget changes$/],
    ["a reason that is not text", { reason: 5 }, /^A reason is required for budget changes$/],
    ["a reason over 200 characters", { reason: "x".repeat(201) }, /200 characters/],
    ["a bad month", { month: "2026-13" }, /^Month must look like 2026-10$/],
    ["a month that is not text", { month: null }, /^Month must look like 2026-10$/],
    ["a negative amount", { amount: -1 }, /^Budget must be whole taka, 0 or more$/],
    ["a fractional amount", { amount: 1.5 }, /^Budget must be whole taka, 0 or more$/],
    ["an amount as text", { amount: "100" }, /^Budget must be whole taka, 0 or more$/],
    ["an amount over the limit", { amount: MAX_TAKA + 1 }, /1,000,000,000,000/],
    ["an unknown brand", { brandId: 99999 }, /^Brand not found$/],
    ["a brand id as text", { brandId: "1" }, /^Brand not found$/],
  ])("refuses %s", async (_label, patch, message) => {
    const e = await setBudget(store, { ...budget(), ...patch } as never).then(() => null, (x: unknown) => x);
    expect(e).toBeInstanceOf(ValidationError);
    expect((e as Error).message).toMatch(message);
    expect(await row("2026-10", soap)).toMatchObject({ budget: null, reason: null });
    expect(await changes()).toEqual([]);
  });

  it("refuses something that is not a budget at all", async () => {
    await expect(setBudget(store, null as never)).rejects.toThrow(ValidationError);
  });

  it("keeps one budget with the latest reason, and both reasons in the log", async () => {
    await setBudget(store, budget());
    await setBudget(store, { ...budget(), amount: MAX_TAKA, reason: " Puja top-up " });
    expect(await row("2026-10", soap)).toMatchObject({ budget: MAX_TAKA, reason: "Puja top-up" });
    expect(await row("2026-11", soap)).toMatchObject({ budget: null, reason: null });
    expect((await store.$client.execute("SELECT count(*) AS n FROM plan_budget")).rows[0].n).toBe(1);
    expect(await changes()).toMatchObject([
      { entity: "budget", entityKey: `${soap}:2026-10`, action: "create", reason: "Initial", before: null, after: { amount: 100 } },
      { entity: "budget", entityKey: `${soap}:2026-10`, action: "update", reason: "Puja top-up", before: { amount: 100 }, after: { amount: MAX_TAKA } },
    ]);
  });

  it("keeps one budget and one log row per save that landed when two overlap", async () => {
    const saves = [{ ...budget(), amount: 1, reason: "Save A" }, { ...budget(), amount: 2, reason: "Save B" }];
    const landed = await overlap(saves.map((s) => () => setBudget(store, s)));
    const last = saves[landed[landed.length - 1]];
    expect(await row("2026-10", soap)).toMatchObject({ budget: last.amount, reason: last.reason });
    expect(await changes()).toMatchObject(landed.map((i) => ({ reason: saves[i].reason, after: { amount: saves[i].amount } })));
  });
});

describe("plan against budget and spend", () => {
  it("prorates the plan, adds up FY spend and colours the status", async () => {
    await createCampaign(store, base()); // 10 October days of 20: 500,000 in October
    await setBudget(store, { brandId: soap, month: "2026-10", amount: 1_000_000, reason: "Plan" });
    await publishFy([
      { b: "Savlon Soap", med: "TV", m: [0, 0, 9, 0.9] },
      { b: "savlon  soap", med: "Digital", m: [0, 0, 0, 0.05] },
      { b: "Mystery", med: "TV", m: [0, 0, 0, 4] },
    ]);
    const { rows } = await plan("2026-10");
    expect(rows.map((r) => r.brandName)).toEqual(["ACI Pure Salt", "Savlon Soap"]);
    expect(rows[1]).toMatchObject({ planned: 500_000, actual: 950_000, budget: 1_000_000, level: "orange", plannedOverBudget: false });
    expect(rows[1].pct).toBeCloseTo(95);
    expect(rows[0]).toMatchObject({ budget: null, planned: 0, actual: null, level: "no-budget", pct: null });
    expect((await plan("2026-10", salt)).rows.map((r) => r.brandId)).toEqual([salt]);
  });

  it("still finds spend filed under a brand's old name", async () => {
    await publishFy([{ b: "Savlon Soap", med: "TV", m: [1.25] }]);
    await renameBrand(store, soap, "Savlon Bar");
    expect(await row("2026-07", soap)).toMatchObject({ brandName: "Savlon Bar", actual: 1_250_000 });
  });

  it("says spend is unknown, not 0, without a figure for the month", async () => {
    await setBudget(store, { brandId: soap, month: "2026-10", amount: 100, reason: "Plan" });
    const unknown = { actual: null, level: "no-spend", pct: null };
    expect(await row("2026-10", soap)).toMatchObject(unknown);
    await publishFy([{ b: "Savlon Soap", med: "TV", m: [1, 1] }]);
    expect(await row("2026-10", soap)).toMatchObject(unknown);
  });

  it("knows a brand's empty month is 0, but not the spend of a brand with no row in the file", async () => {
    for (const brandId of [soap, salt]) await setBudget(store, { brandId, month: "2026-10", amount: 100, reason: "Plan" });
    await publishFy([{ b: "Savlon Soap", med: "TV", m: [1] }, { b: "Mystery", med: "TV", m: [0, 0, 0, 4] }]);
    expect(await row("2026-10", soap)).toMatchObject({ actual: 0, level: "ok", pct: 0 });
    expect(await row("2026-10", salt)).toMatchObject({ actual: null, level: "no-spend", pct: null });
  });

  it("reads a budget of 0 as no budget, and keeps its reason", async () => {
    await createCampaign(store, base());
    await publishFy([{ b: "Savlon Soap", med: "TV", m: [0, 0, 0, 1] }]);
    await setBudget(store, { brandId: soap, month: "2026-10", amount: 0, reason: "Paused for now" });
    expect(await row("2026-10", soap)).toMatchObject({
      budget: null, reason: "Paused for now", planned: 500_000, actual: 1_000_000, level: "no-budget", pct: null, plannedOverBudget: false,
    });
  });

  it("flags planned over budget", async () => {
    await createCampaign(store, { ...base(), startDate: "2026-10-01", endDate: "2026-10-31" });
    await setBudget(store, { brandId: soap, month: "2026-10", amount: 600_000, reason: "Tight" });
    expect(await row("2026-10", soap)).toMatchObject({ planned: 1_000_000, plannedOverBudget: true });
  });

  it("refuses a month that is not one", async () => {
    await expect(plan("2026-13")).rejects.toThrow(ValidationError);
  });
});

describe("hidden brands", () => {
  const seen = async () => {
    const p = await plan("2026-10");
    return { brands: p.brands.map((b) => b.id), campaigns: p.campaigns.map((c) => c.brandId), rows: p.rows.map((r) => r.brandId) };
  };
  const both = () => ({ brands: [salt, soap], campaigns: [soap, salt], rows: [salt, soap] });
  const onlySalt = () => ({ brands: [salt], campaigns: [salt], rows: [salt] });

  beforeEach(async () => {
    await createCampaign(store, base());
    await createCampaign(store, { ...base(), brandId: salt });
    await setBudget(store, { brandId: soap, month: "2026-10", amount: 100, reason: "Plan" });
  });

  it.each<[string, (hidden: boolean) => Promise<void>]>([
    ["a hidden brand", (h) => setBrandHidden(store, soap, h)],
    ["a brand of a hidden business", (h) => setBusinessHidden(store, "toiletries", h)],
  ])("%s is off the page and comes back when shown again", async (_label, hide) => {
    expect(await seen()).toEqual(both());
    await hide(true);
    expect(await seen()).toEqual(onlySalt());
    await hide(false);
    expect(await seen()).toEqual(both());
    expect(await row("2026-10", soap)).toMatchObject({ budget: 100, reason: "Plan" });
  });

  // A choice: only the brand a campaign is saved to must be shown. Moving one off a hidden brand puts it back on the page.
  it("lets an update move a hidden brand's campaign to a shown brand", async () => {
    const { id } = (await plan("2026-10", soap)).campaigns[0];
    await setBrandHidden(store, soap, true);
    await updateCampaign(store, id, { ...base(), brandId: salt, name: "Moved" });
    expect(await names("2026-10", salt)).toContain("Moved");
    expect((await changes()).at(-1)).toMatchObject({ entityKey: String(id), action: "update", before: { brandId: soap }, after: { brandId: salt } });
  });

  it("reads a hidden or unknown brand id as all brands", async () => {
    expect(await plan("2026-10", soap)).toMatchObject({ brandId: soap, rows: [{ brandId: soap }], campaigns: [{ brandId: soap }] });
    await setBrandHidden(store, soap, true);
    for (const id of [soap, 99999, NaN]) {
      const p = await plan("2026-10", id);
      expect(p.brandId).toBeUndefined();
      expect(p.rows.map((r) => r.brandId)).toEqual([salt]);
      expect(p.campaigns.map((c) => c.brandId)).toEqual([salt]);
    }
  });

  it.each<[string, (hidden: boolean) => Promise<void>]>([
    ["a hidden brand", (h) => setBrandHidden(store, soap, h)],
    ["a brand of a hidden business", (h) => setBusinessHidden(store, "toiletries", h)],
  ])("takes no campaign or budget for %s, but its campaign can be deleted", async (_label, hide) => {
    const own = (await plan("2026-10", soap)).campaigns[0].id;
    const other = (await plan("2026-10", salt)).campaigns[0].id;
    const saves = [
      () => createCampaign(store, base()),
      () => updateCampaign(store, own, { ...base(), name: "New name" }),
      () => updateCampaign(store, other, base()), // moving a shown brand's campaign to the hidden one
      () => setBudget(store, { brandId: soap, month: "2026-10", amount: 5, reason: "Late" }),
    ];
    await hide(true);
    const before = await changes();
    for (const save of saves) await expect(save()).rejects.toEqual(new ValidationError("That brand is hidden. Show it first."));
    expect(await changes()).toEqual(before);

    await hide(false);
    for (const save of saves) await save();
    expect(await changes()).toHaveLength(before.length + saves.length);

    await hide(true);
    await deleteCampaign(store, own);
    expect((await changes()).at(-1)).toMatchObject({ entityKey: String(own), action: "delete" });
  });

  it("is empty, not broken, with no visible brand", async () => {
    await setBrandHidden(store, soap, true);
    await setBrandHidden(store, salt, true);
    expect(await plan("2026-10")).toEqual({ brands: [], brandId: undefined, campaigns: [], rows: [] });
  });
});

describe("the tables' own rules", () => {
  const run = (sql: string, args: (string | number | null)[] = []) => store.$client.execute({ sql, args });
  const campaign = (patch: Record<string, string | number> = {}) => {
    const v = { brand_id: soap, name: "Raw", start_date: "2026-10-01", end_date: "2026-10-31", status: "planned", ...patch };
    return run("INSERT INTO plan_campaign (brand_id, name, start_date, end_date, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 1, 1)", Object.values(v));
  };
  const line = (channel: string, amount: number | string) => run("INSERT INTO plan_campaign_line (campaign_id, channel, amount) VALUES (1, ?, ?)", [channel, amount]);
  const budget = (brandId: number, amount: number, month = "2026-10", reason = "Raw") =>
    run("INSERT INTO plan_budget (brand_id, month, amount, reason, updated_at) VALUES (?, ?, ?, ?, 1)", [brandId, month, amount, reason]);

  it("take good rows and refuse bad ones", async () => {
    await campaign();
    await line("TV", 5);
    await budget(soap, 5);
    await expect(campaign({ status: "paused" })).rejects.toThrow(/CHECK/);
    await expect(campaign({ name: "" })).rejects.toThrow(/CHECK/);
    await expect(campaign({ start_date: "1 Oct 2026" })).rejects.toThrow(/CHECK/);
    await expect(campaign({ end_date: "2026-09-30" })).rejects.toThrow(/CHECK/);
    await expect(campaign({ start_date: "2026-02-30" })).rejects.toThrow(/CHECK/);
    await expect(campaign({ end_date: "2026-11-31" })).rejects.toThrow(/CHECK/);
    await expect(campaign({ end_date: "2026-13-01" })).rejects.toThrow(/CHECK/);
    await expect(campaign({ brand_id: 99999 })).rejects.toThrow(/FOREIGN KEY/);
    await expect(line("CINEMA", 5)).rejects.toThrow(/CHECK/);
    await expect(line("OOH", -1)).rejects.toThrow(/CHECK/);
    await expect(line("OOH", 1.5)).rejects.toThrow(/CHECK/);
    await expect(line("TV", 6)).rejects.toThrow(/UNIQUE/);
    await expect(budget(salt, -1)).rejects.toThrow(/CHECK/);
    for (const month of ["Oct 2026", "2026-00", "2026-13", "2026-19"]) await expect(budget(salt, 5, month)).rejects.toThrow(/CHECK/);
    for (const month of ["2026-01", "2026-12"]) await budget(salt, 5, month);
    await expect(budget(salt, 5, "2026-10", "")).rejects.toThrow(/CHECK/);
    await expect(budget(99999, 5)).rejects.toThrow(/FOREIGN KEY/);
  });

  it("take only the change log's own words", async () => {
    const log = (entity: string, action: string) =>
      run("INSERT INTO plan_change (entity, entity_key, action, created_at) VALUES (?, '1', ?, 1)", [entity, action]);
    for (const [entity, action] of [["campaign", "create"], ["campaign", "delete"], ["budget", "update"]]) await log(entity, action);
    await expect(log("brand", "create")).rejects.toThrow(/CHECK/);
    await expect(log("budget", "rename")).rejects.toThrow(/CHECK/);
  });

  it("take every channel on the list", async () => {
    const lines = PLAN_CHANNELS.map((c, i) => ({ channel: c.code, plannedAmount: i }));
    await createCampaign(store, { ...base(), lines });
    expect((await plan("2026-10")).campaigns[0].lines.map((l) => l.code)).toEqual(PLAN_CHANNELS.map((c) => c.code));
  });

  it("keep the change log append-only", async () => {
    await setBudget(store, { brandId: soap, month: "2026-10", amount: 100, reason: "Initial" });
    const before = await changes();
    expect(before).toHaveLength(1);
    await expect(run("UPDATE plan_change SET reason = 'x'")).rejects.toThrow(/cannot be changed/);
    await expect(run("DELETE FROM plan_change")).rejects.toThrow(/cannot be deleted/);
    expect(await changes()).toEqual(before);
  });
});
