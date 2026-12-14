import { z } from "zod";
import { hasBrandLimit, inScope, rowInScope, type BusinessScope } from "@/lib/business-scope";
import { INVALID_INPUT, STALE_MESSAGE } from "@/lib/messages";
import { normName } from "@/lib/names-normal";
import type { BillboardData, BillboardRow } from "@/lib/ingest/readers/billboard";
import type { ChannelData } from "@/lib/ingest/readers/channel";
import type { FyRow } from "@/lib/ingest/readers/fy";
import {
  BAD_AMOUNT, BAD_DATE, BAD_STATUS, VENDOR_REQUIRED, applyBillChange, billboardVersion, channelVersion, fyRowKey, fySummary, fyStartOf, fyVersion,
  type ManualVersion,
} from "@/lib/manual/rules";
import { applyCatalogChanges, cleanName, getCatalog, type Catalog, type CatalogChange } from "@/store/catalog";
import { activeIfCurrentTx, publishVersionsTx } from "@/store/datasets";
import type { Store, StoreTx } from "@/store/client";
import { ValidationError } from "./errors";
import { saveTx } from "./save-tx";

// Manual Entry saves (design section 4): zod first, then one write transaction that checks the version the admin
// opened, adds any new brand, and publishes with source "manual". Untrusted input: every id is checked here.

const NO_BUSINESS = "That business doesn't exist.";
const NO_BRAND = "That brand isn't on the list. Add it with + Add brand first.";
/** A person limited to some businesses or some brands sent a row (or a new brand) of another business, or with no known business. */
export const NOT_YOUR_ROW = "You can only change rows for your own businesses.";
/** A person limited to some brands sent a row, bill or new brand of a brand they do not have (or with no known brand). */
export const NOT_YOUR_BRAND = "You can only change rows for your own brands.";
/** A row's (business, brand) pair, as the same names however they are spelled. */
const pairKey = (biz: string, b: string): string => JSON.stringify([normName(biz), normName(b)]);
/** Our messages; any other zod issue becomes INVALID_INPUT, so no schema detail reaches the screen. */
const KNOWN = new Set([VENDOR_REQUIRED, BAD_AMOUNT, BAD_DATE, BAD_STATUS]);

/** True when a stored business text is one of the scope's businesses (all for no scope; never an unknown one otherwise). */
const ownBusiness = (catalog: Catalog, scope: BusinessScope, biz: unknown): boolean =>
  inScope(scope, typeof biz === "string" ? catalog.businessOf(biz)?.slug : null);

/** True when a stored row (its business and brand text) is the scope's: its business, and its brand where that business
 *  has a brand list. Manual Entry opens exactly these rows, and a save checks every row again with it. */
export function ownRow(catalog: Pick<Catalog, "businessOf" | "brandOf">, scope: BusinessScope, biz: unknown, b: unknown): boolean {
  const slug = typeof biz === "string" ? catalog.businessOf(biz)?.slug : null;
  return rowInScope(scope, slug, typeof b === "string" && b.trim() ? catalog.brandOf(b)?.id : null);
}

/** A limited person's FY save: their rows take the place of the stored rows the form opened (where the first of those
 *  was, else at the end); every row it did not open stays as stored, in its place. */
function mergeOpenedRows(stored: FyRow[], mine: FyRow[], wasOpened: (r: FyRow) => boolean): FyRow[] {
  const out: FyRow[] = [];
  let put = false;
  for (const r of stored) {
    if (!wasOpened(r)) out.push(r);
    else if (!put) { out.push(...mine); put = true; }
  }
  if (!put) out.push(...mine);
  return out;
}

const MAX_BDT = 1e12; // channel and bill amounts, BDT
const MAX_MN = 1e9; // FY amounts, BDT Mn
const amount = (max: number) => z.number({ error: BAD_AMOUNT }).min(-max, { error: BAD_AMOUNT }).max(max, { error: BAD_AMOUNT });
const baseVersionId = z.number().int().positive().nullable();
const name = z.string().trim().min(1).max(120);
const text = (max: number) => z.string().max(max);
const day = z.union([z.literal(""), z.iso.date({ error: BAD_DATE })]);

const channelRows = z.array(z.object({ n: z.string().max(120), m: z.array(amount(MAX_BDT)).length(12) })).max(500);
export const ChannelSaveSchema = z.object({ baseVersionId, data: z.object({ elec: channelRows, dig: channelRows, press: channelRows }) });

export const FySaveSchema = z.object({
  baseVersionId,
  rows: z.array(z.object({ biz: name, b: name, med: z.string().trim().min(1).max(40), m: z.array(amount(MAX_MN)).length(12), py: amount(MAX_MN) })).max(5000),
  newBrands: z.array(z.object({ name, businessSlug: z.string().min(1).max(60) })).max(50),
  /** fyRowKey of each stored row the form was given. Only a limited person's save reads it; none sent counts as none opened. */
  opened: z.array(z.string().max(2000)).max(5000).default([]),
});

const BillInputSchema = z.object({
  v: z.string().trim().min(1, { error: VENDOR_REQUIRED }).max(500),
  po: text(500), bill: text(500), b: text(500), billc: text(500), chq: text(500), loc: text(500), cm: text(2000),
  poa: amount(MAX_BDT).nullable(), ba: amount(MAX_BDT).nullable(), diff: amount(MAX_BDT).nullable(),
  st: day, en: day, sb: day, pr: day,
  biz: text(120), status: z.string().trim().min(1, { error: BAD_STATUS }).max(120),
});
export const BillChangeSchema = z.discriminatedUnion("op", [
  z.object({ baseVersionId, op: z.literal("add"), bill: BillInputSchema }),
  z.object({ baseVersionId, op: z.literal("edit"), sl: z.number().int().positive(), bill: BillInputSchema }),
  z.object({ baseVersionId, op: z.literal("delete"), sl: z.number().int().positive() }),
]);

function parse<S extends z.ZodType>(schema: S, input: unknown): z.infer<S> {
  const r = schema.safeParse(input);
  if (r.success) return r.data;
  throw new ValidationError(r.error.issues.find((i) => KNOWN.has(i.message))?.message ?? INVALID_INPUT);
}

export type ManualSaved = { versionId: number; summary: string };

async function publishManual<T>(tx: StoreTx, v: ManualVersion<T>): Promise<ManualSaved> {
  const [versionId] = await publishVersionsTx(tx, [{ ...v, source: "manual" }]);
  return { versionId, summary: v.summary.summary };
}

/** The three Channel cost sheets as one new `channel` version, if nobody published it since `baseVersionId`. */
export async function saveChannel(store: Store, input: unknown, now: Date = new Date()): Promise<ManualSaved> {
  const { baseVersionId: base, data } = parse(ChannelSaveSchema, input);
  return saveTx(store, async (tx) => {
    const active = await activeIfCurrentTx<ChannelData>(tx, "channel", base);
    return publishManual(tx, channelVersion(data, fyStartOf(active, now)));
  });
}

type Added = { name: string; businessSlug: string; businessName: string };

/** The brands added in this save, by normName, each under a visible business on the list and in the person's scope. */
function addedBrands(catalog: Catalog, list: { name: string; businessSlug: string }[], scope: BusinessScope): Map<string, Added> {
  const out = new Map<string, Added>();
  for (const nb of list) {
    const biz = catalog.businesses.find((b) => b.slug === nb.businessSlug && !b.hidden);
    if (!biz) throw new ValidationError(NO_BUSINESS);
    if (!inScope(scope, biz.slug)) throw new ValidationError(NOT_YOUR_ROW);
    // A business they have only some brands of never gets a new brand from them.
    if (hasBrandLimit(scope, biz.slug)) throw new ValidationError(NOT_YOUR_BRAND);
    const clean = cleanName(nb.name);
    if (!out.has(normName(clean))) out.set(normName(clean), { name: clean, businessSlug: biz.slug, businessName: biz.name });
  }
  return out;
}

/** The FY rows as one new `fy` version, with any new brand added to the list in the same transaction. `scope`: a
 *  person limited to some businesses or brands sends only their own rows and the keys of the rows they opened; any row or new
 *  brand of another business is refused, and every row they did not open is kept as stored. If the rows they opened
 *  are no longer exactly their own (a business granted or taken away, or a business name matched, since they opened
 *  the page), the save is refused as stale so they reload. */
export async function saveFy(store: Store, input: unknown, now: Date = new Date(), scope: BusinessScope = null): Promise<ManualSaved> {
  const { baseVersionId: base, rows, newBrands, opened: openedKeys } = parse(FySaveSchema, input);
  return saveTx(store, async (tx) => {
    const active = await activeIfCurrentTx<FyRow[]>(tx, "fy", base);
    const catalog = await getCatalog(tx);
    const isOwn = (r: FyRow) => ownRow(catalog, scope, r.biz, r.b);
    const openedSet = new Set(openedKeys);
    const wasOpened = (r: FyRow) => openedSet.has(fyRowKey(r));
    if (scope !== null) {
      // The same version, so the stored rows are the ones opened: their own rows now must be exactly those.
      const ownNow = new Set((active?.data ?? []).filter(isOwn).map(fyRowKey));
      if (ownNow.size !== openedSet.size || [...openedSet].some((k) => !ownNow.has(k))) throw new ValidationError(STALE_MESSAGE);
    }
    const added = addedBrands(catalog, newBrands, scope);
    // A (business, brand) pair already in the version opened keeps its business as stored: 3.2 groups by it, and his
    // files can hold a brand under another business than the list's. Only a row new in this save is placed: under the
    // list's business for a brand on the list, else under the business a new brand was added to; anything else is refused.
    const opened = new Map((active?.data ?? []).map((r) => [pairKey(r.biz, r.b), r.biz] as const));
    const placed = rows.map((r) => {
      const stored = opened.get(pairKey(r.biz, r.b));
      if (stored !== undefined) return { ...r, biz: stored };
      const own = catalog.brandOf(r.b);
      if (own) {
        const biz = catalog.businesses.find((b) => b.slug === own.businessSlug);
        if (!biz || biz.hidden) throw new ValidationError(NO_BUSINESS);
        return { ...r, biz: biz.name };
      }
      const a = added.get(normName(r.b));
      if (!a) throw new ValidationError(NO_BRAND);
      return { ...r, biz: a.businessName };
    });
    // Every row sent must sit in their businesses once placed; a new brand is only added through such a row.
    if (scope !== null) {
      for (const r of placed) {
        if (!ownBusiness(catalog, scope, r.biz)) throw new ValidationError(NOT_YOUR_ROW);
        if (!isOwn(r)) throw new ValidationError(NOT_YOUR_BRAND);
      }
    }
    const fyStart = fyStartOf(active, now);
    const version = fyVersion(scope === null ? placed : mergeOpenedRows(active?.data ?? [], placed, wasOpened), fyStart);
    // Their own rows after the save rules: a row of another business never adds a brand for a limited person.
    const mine = scope === null ? version.data : fyVersion(placed, fyStart).data;
    const kept = new Set(mine.map((r) => normName(r.b)));
    // Only brands that still have a row after the save rules, and are not on the list yet.
    const changes: CatalogChange[] = [...added.values()]
      .filter((a) => kept.has(normName(a.name)) && !catalog.brandOf(a.name))
      .map((a) => ({ op: "addBrand", name: a.name, businessSlug: a.businessSlug }));
    if (changes.length) await applyCatalogChanges(tx, changes);
    const saved = await publishManual(tx, version);
    // A limited person's saved line counts only their own rows.
    return scope === null ? saved : { ...saved, summary: fySummary(mine) };
  });
}

/** A bill's Business: blank, a visible business on the list (its own spelling), or the bill's current value unchanged. */
function billBusiness(catalog: Catalog, raw: string, prev: BillboardRow | null): string {
  const typed = raw.trim();
  if (!typed) return "";
  if (prev && normName(prev.biz) === normName(typed)) return prev.biz;
  const b = catalog.businessOf(typed);
  if (!b || b.hidden) throw new ValidationError(NO_BUSINESS);
  return b.name;
}

/** One bill added, edited or deleted, published as the whole `billboard` dataset. `scope`: a person limited to some
 *  businesses or some brands edits or deletes only a bill of their own businesses, and every bill they add or edit stays in them. */
export async function changeBillboard(store: Store, input: unknown, scope: BusinessScope = null): Promise<ManualSaved> {
  const change = parse(BillChangeSchema, input);
  return saveTx(store, async (tx) => {
    const active = await activeIfCurrentTx<BillboardData>(tx, "billboard", change.baseVersionId);
    const catalog = await getCatalog(tx);
    if (change.op !== "add") {
      const prev = active?.data.rows.find((r) => r.sl === change.sl);
      if (prev && !ownBusiness(catalog, scope, prev.biz)) throw new ValidationError(NOT_YOUR_ROW);
      if (prev && !ownRow(catalog, scope, prev.biz, prev.b)) throw new ValidationError(NOT_YOUR_BRAND);
    }
    // The brand the added or edited bill will carry.
    const brandSent = change.op === "delete" ? "" : change.bill.b.trim();
    const { data, summary } = applyBillChange(active?.data ?? null, change, (raw, prev) => {
      const biz = billBusiness(catalog, raw, prev);
      if (!ownBusiness(catalog, scope, biz)) throw new ValidationError(NOT_YOUR_ROW);
      if (!ownRow(catalog, scope, biz, brandSent)) throw new ValidationError(NOT_YOUR_BRAND);
      return biz;
    });
    return publishManual(tx, billboardVersion(data, summary));
  });
}
