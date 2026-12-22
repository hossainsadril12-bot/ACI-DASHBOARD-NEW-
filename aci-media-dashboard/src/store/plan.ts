import { and, asc, eq, gte, inArray, lte, type SQL } from "drizzle-orm";
import type { FyRow } from "@/lib/ingest/readers/fy";
import { isIsoDate, isMonth, monthBounds } from "@/lib/month";
import {
  CAMPAIGN_STATUSES, PLAN_CHANNELS, fySpendByBrand, planStatus, type BudgetRow, type CampaignInput, type CampaignView,
} from "@/lib/plan";
import { prorateByMonth } from "@/lib/rules";
import { ValidationError } from "@/server/errors";
import { saveTx } from "@/server/save-tx";
import { getCatalog } from "./catalog";
import type { Store, StoreTx } from "./client";
import { getActiveData } from "./datasets";
import { brand, business, planBudget, planCampaign, planCampaignLine, planChange } from "./schema";

// Plan (/plan): campaigns, monthly budgets and their change log. The caller checks who may read or write.

export type PlanData = { brands: { id: number; name: string }[]; brandId: number | undefined; campaigns: CampaignView[]; rows: BudgetRow[] };
export type BudgetInput = { brandId: number; month: string; amount: number; reason: string };

const MAX_NAME = 120;
const MAX_NOTES = 500;
const MAX_REASON = 200;
const MAX_AMOUNT = 1_000_000_000_000;
const MAX_DAYS = 1096;
const DAY_MS = 86_400_000;
const TOO_MUCH = "Amounts can be at most 1,000,000,000,000 taka";

const noBrand = () => new ValidationError("Brand not found");
const noCampaign = () => new ValidationError("Campaign not found");

/** What the browser sent: nothing about its shape is known yet. */
const fieldsOf = (input: unknown): Record<string, unknown> =>
  typeof input === "object" && input !== null ? (input as Record<string, unknown>) : {};
const isId = (v: unknown): v is number => Number.isSafeInteger(v);
const isTaka = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 0;

function checkLines(raw: unknown): CampaignInput["lines"] {
  if (!Array.isArray(raw) || raw.length === 0) throw new ValidationError("Add at least one channel with a planned amount");
  const seen = new Set<string>();
  return raw.map((item: unknown) => {
    const { channel, plannedAmount } = fieldsOf(item);
    const known = PLAN_CHANNELS.find((c) => c.code === channel);
    if (!known) throw new ValidationError("Unknown channel");
    if (seen.has(known.code)) throw new ValidationError("Each channel can appear only once");
    seen.add(known.code);
    if (!isTaka(plannedAmount)) throw new ValidationError("Planned amounts must be whole taka, 0 or more");
    if (plannedAmount > MAX_AMOUNT) throw new ValidationError(TOO_MUCH);
    return { channel: known.code, plannedAmount };
  });
}

/** Types first, then the limits. Whether the brand exists is checked inside the write. */
function checkCampaign(input: unknown) {
  const { brandId, name: rawName, startDate, endDate, status, notes: rawNotes, lines } = fieldsOf(input);
  const name = typeof rawName === "string" ? rawName.trim().replace(/\s+/g, " ") : "";
  if (!name) throw new ValidationError("Campaign name is required");
  if (name.length > MAX_NAME) throw new ValidationError("Campaign name can be at most 120 characters");
  if (typeof startDate !== "string" || typeof endDate !== "string" || !isIsoDate(startDate) || !isIsoDate(endDate)) {
    throw new ValidationError("Start and end must be valid dates");
  }
  if (endDate < startDate) throw new ValidationError("End date is before start date");
  if ((Date.parse(endDate) - Date.parse(startDate)) / DAY_MS + 1 > MAX_DAYS) throw new ValidationError("A campaign can run for at most 1,096 days");
  const known = CAMPAIGN_STATUSES.find((s) => s === status);
  if (!known) throw new ValidationError("Unknown status");
  if (rawNotes != null && typeof rawNotes !== "string") throw new ValidationError("Notes must be text");
  const notes = rawNotes?.trim() || null;
  if (notes && notes.length > MAX_NOTES) throw new ValidationError("Notes can be at most 500 characters");
  const cleanLines = checkLines(lines);
  if (!isId(brandId)) throw noBrand();
  return { fields: { brandId, name, startDate, endDate, status: known, notes }, lines: cleanLines };
}

function checkBudget(input: unknown): BudgetInput {
  const { brandId, month, amount, reason: rawReason } = fieldsOf(input);
  const reason = typeof rawReason === "string" ? rawReason.trim() : "";
  if (!reason) throw new ValidationError("A reason is required for budget changes");
  if (reason.length > MAX_REASON) throw new ValidationError("The reason can be at most 200 characters");
  if (typeof month !== "string" || !isMonth(month)) throw new ValidationError("Month must look like 2026-10");
  if (!isTaka(amount)) throw new ValidationError("Budget must be whole taka, 0 or more");
  if (amount > MAX_AMOUNT) throw new ValidationError(TOO_MUCH);
  if (!isId(brandId)) throw noBrand();
  return { brandId, month, amount, reason };
}

/** The brand must exist and be on the page: neither it nor its business is hidden. */
async function requireShownBrand(tx: StoreTx, id: number) {
  const [row] = await tx
    .select({ brandHidden: brand.hidden, businessHidden: business.hidden })
    .from(brand)
    .innerJoin(business, eq(brand.businessSlug, business.slug))
    .where(eq(brand.id, id))
    .limit(1);
  if (!row) throw noBrand();
  if (row.brandHidden || row.businessHidden) throw new ValidationError("That brand is hidden. Show it first.");
}

/** Campaigns with their lines in PLAN_CHANNELS order, by start date, then id. */
async function readCampaigns(store: Store | StoreTx, where: SQL | undefined): Promise<CampaignView[]> {
  const db = store as StoreTx; // the same queries either way, as getCatalog does
  const rows = await db
    .select({
      id: planCampaign.id, brandId: planCampaign.brandId, brandName: brand.name, name: planCampaign.name,
      startDate: planCampaign.startDate, endDate: planCampaign.endDate, status: planCampaign.status, notes: planCampaign.notes,
      updatedAt: planCampaign.updatedAt,
    })
    .from(planCampaign)
    .innerJoin(brand, eq(planCampaign.brandId, brand.id))
    .where(where)
    .orderBy(asc(planCampaign.startDate), asc(planCampaign.id));
  if (rows.length === 0) return [];
  const amounts = new Map<string, number>();
  for (const l of await db.select().from(planCampaignLine).where(inArray(planCampaignLine.campaignId, rows.map((r) => r.id)))) {
    amounts.set(`${l.campaignId}:${l.channel}`, l.amount);
  }
  return rows.map((r) => {
    const lines = PLAN_CHANNELS.flatMap((c) => {
      const plannedAmount = amounts.get(`${r.id}:${c.code}`);
      return plannedAmount === undefined ? [] : [{ ...c, plannedAmount }];
    });
    return { ...r, updatedAt: r.updatedAt.toISOString(), lines, total: lines.reduce((s, l) => s + l.plannedAmount, 0) };
  });
}

/** One campaign as it is now, or the "not found" refusal. */
async function campaignNow(tx: StoreTx, id: number): Promise<CampaignView> {
  const [c] = isId(id) ? await readCampaigns(tx, eq(planCampaign.id, id)) : [];
  if (!c) throw noCampaign();
  return c;
}

const insertLines = (tx: StoreTx, campaignId: number, lines: CampaignInput["lines"]) =>
  tx.insert(planCampaignLine).values(lines.map((l) => ({ campaignId, channel: l.channel, amount: l.plannedAmount })));

/** Everything the page shows for one month. An unknown or hidden brandId means all brands. */
export async function getPlan(store: Store, q: { month: string; brandId?: number; now?: Date }): Promise<PlanData> {
  if (!isMonth(q.month)) throw new ValidationError("Month must look like 2026-10");
  const catalog = await getCatalog(store);
  const hiddenBusinesses = new Set(catalog.businesses.filter((b) => b.hidden).map((b) => b.slug));
  const brands = catalog.brands // sorted by name
    .filter((b) => !b.hidden && !hiddenBusinesses.has(b.businessSlug))
    .map((b) => ({ id: b.id, name: b.name }));
  const picked = brands.find((b) => b.id === q.brandId);
  const shown = picked ? [picked] : brands;

  const { start, end } = monthBounds(q.month);
  const campaigns = await readCampaigns(
    store,
    and(lte(planCampaign.startDate, end), gte(planCampaign.endDate, start), inArray(planCampaign.brandId, shown.map((b) => b.id))),
  );
  const budgets = new Map((await store.select().from(planBudget).where(eq(planBudget.month, q.month))).map((b) => [b.brandId, b]));
  const spend = fySpendByBrand(await getActiveData<FyRow[]>(store, "fy"), q.month, (name) => catalog.brandOf(name)?.id ?? null, q.now ?? new Date());

  const rows = shown.map((b): BudgetRow => {
    const own = budgets.get(b.id);
    const budget = own?.amount || null; // a budget of 0 means none
    const planned = campaigns
      .filter((c) => c.brandId === b.id)
      .flatMap((c) => c.lines.map((l) => prorateByMonth(c.startDate, c.endDate, l.plannedAmount)[q.month] ?? 0))
      .reduce((s, v) => s + v, 0);
    const actual = spend?.get(b.id) ?? null; // no row in the FY file: unknown, not 0
    return {
      brandId: b.id, brandName: b.name, budget, reason: own?.reason ?? null, planned, actual,
      ...planStatus(actual, budget), plannedOverBudget: budget !== null && planned > budget,
    };
  });
  return { brands, brandId: picked?.id, campaigns, rows };
}

export async function createCampaign(store: Store, input: CampaignInput): Promise<{ id: number }> {
  const { fields, lines } = checkCampaign(input);
  return saveTx(store, async (tx) => {
    await requireShownBrand(tx, fields.brandId);
    const [{ id }] = await tx.insert(planCampaign).values(fields).returning({ id: planCampaign.id });
    await insertLines(tx, id, lines);
    await tx.insert(planChange).values({ entity: "campaign", entityKey: String(id), action: "create", after: await campaignNow(tx, id) });
    return { id };
  });
}

export async function updateCampaign(store: Store, id: number, input: CampaignInput): Promise<void> {
  const { fields, lines } = checkCampaign(input);
  await saveTx(store, async (tx) => {
    const before = await campaignNow(tx, id);
    await requireShownBrand(tx, fields.brandId);
    await tx.update(planCampaign).set({ ...fields, updatedAt: new Date() }).where(eq(planCampaign.id, id));
    await tx.delete(planCampaignLine).where(eq(planCampaignLine.campaignId, id));
    await insertLines(tx, id, lines);
    await tx.insert(planChange).values({ entity: "campaign", entityKey: String(id), action: "update", before, after: await campaignNow(tx, id) });
  });
}

export async function deleteCampaign(store: Store, id: number): Promise<void> {
  await saveTx(store, async (tx) => {
    const before = await campaignNow(tx, id);
    await tx.delete(planCampaignLine).where(eq(planCampaignLine.campaignId, id));
    await tx.delete(planCampaign).where(eq(planCampaign.id, id));
    await tx.insert(planChange).values({ entity: "campaign", entityKey: String(id), action: "delete", before });
  });
}

export async function setBudget(store: Store, input: BudgetInput): Promise<void> {
  const { brandId, month, amount, reason } = checkBudget(input);
  await saveTx(store, async (tx) => {
    await requireShownBrand(tx, brandId);
    const [before] = await tx.select().from(planBudget).where(and(eq(planBudget.brandId, brandId), eq(planBudget.month, month)));
    const [after] = await tx
      .insert(planBudget)
      .values({ brandId, month, amount, reason })
      .onConflictDoUpdate({ target: [planBudget.brandId, planBudget.month], set: { amount, reason, updatedAt: new Date() } })
      .returning();
    await tx.insert(planChange).values({ entity: "budget", entityKey: `${brandId}:${month}`, action: before ? "update" : "create", before, after, reason });
  });
}
