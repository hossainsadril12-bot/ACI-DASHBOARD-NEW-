import { monthLabel } from "@/lib/ingest/cells";
import { datasetBusiness, inScope, type BusinessScope } from "@/lib/business-scope";
import { isNotName, normName, oddNameReason } from "@/lib/names-normal";
import type { FilePreview } from "@/server/ingest";
import type { AtlLive } from "@/store/datasets";
import { categoryDefaults, pickValue, same, undoCompetitors, whenDhaka, type BusinessOption, type BusinessPick, type NameChoice, type RowDraft } from "./logic";

// Pure helpers for the ATL card: file lines, the decide-once name rows, first-setup counts and the live month chips.
// Safe for the browser: types only from the server.

/** "1 file", "3 files". */
export const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export type AtlStatus = "ready" | "needs" | "blocked";
export type AtlLine = { index: number; category: string; status: AtlStatus; rows: number; month: string | null; newNames: number; reason: string | null; note: string | null };

export function atlLines(previews: FilePreview[], fileNames: string[]): AtlLine[] {
  return previews.map((p, i) => ({
    index: i,
    category: p.atlCategory?.name ?? p.newCategory?.title ?? fileNames[i] ?? p.fileName,
    status: p.status,
    rows: p.rowCount,
    month: p.latestMonth,
    newNames: p.status === "needs" && p.atlCategory ? p.newCompetitors.length : 0,
    reason: p.status === "blocked" ? (p.errors[0] ?? p.blockReason) : null,
    note: p.status === "ready" ? (p.warnings[0] ?? null) : null,
  }));
}

export function statusCounts(lines: AtlLine[]): { ready: number; needs: number; blocked: number } {
  const n = (s: AtlStatus) => lines.filter((l) => l.status === s).length;
  return { ready: n("ready"), needs: n("needs"), blocked: n("blocked") };
}

export function footNote(lines: AtlLine[], liveMonth: (category: string) => string | null): string {
  if (lines.some((l) => l.status === "needs")) return "Ready files can go live now. The rest keep last month's data until sorted.";
  const blocked = lines.filter((l) => l.status === "blocked");
  if (blocked.length === 0) return "";
  const names = blocked.map((l) => l.category);
  const left = `${names.join(", ")} will be left out.`;
  const months = names.map(liveMonth);
  const one = months[0];
  if (!one || months.some((m) => m !== one)) return left;
  return `${left} ${names.length === 1 ? "Its" : "Their"} ${one} data stays live.`;
}

export type NameRow = { key: string; name: string; categories: string[]; options: { value: string; label: string }[] };

/** Files whose category is known and that wait on names. */
const askingNames = (previews: FilePreview[]) => previews.filter((p) => p.status === "needs" && p.atlCategory);

export function nameRows(previews: FilePreview[]): NameRow[] {
  const rows = new Map<string, NameRow>();
  for (const p of askingNames(previews)) {
    for (const name of p.newCompetitors) {
      const key = normName(name);
      let row = rows.get(key);
      if (!row) rows.set(key, (row = { key, name, categories: [], options: [] }));
      if (!row.categories.includes(p.atlCategory!.name)) row.categories.push(p.atlCategory!.name);
      for (const o of p.atlListNames) if (!row.options.some((x) => same(x.value, o))) row.options.push({ value: o, label: o });
    }
  }
  return [...rows.values()];
}

/** Merges the box's answers into each file's earlier decisions: new answers replace by name, answers for names the file never had are dropped. */
export function applyNames(drafts: RowDraft[], previews: FilePreview[], choices: NameChoice[]): RowDraft[] {
  return drafts.map((d, i) => {
    const offered = previews[i]?.newCompetitors ?? [];
    const prior = d.names;
    const mine = choices.filter((c) => offered.some((n) => same(n, c.name)) || prior.some((p) => same(p.name, c.name)));
    const kept = prior.map((p) => mine.find((c) => same(c.name, p.name)) ?? p);
    const added = mine.filter((c) => !prior.some((p) => same(p.name, c.name)));
    return { ...d, names: [...kept, ...added] };
  });
}

/** How many files have new brand names to decide (the count in the names box title). */
export const namesFileCount = (previews: FilePreview[]): number => askingNames(previews).filter((p) => p.newCompetitors.length > 0).length;

const setupFile = (p: FilePreview | undefined, d: RowDraft | undefined) => !!p?.newCategory || !!d?.atl;

export function isSetup(previews: FilePreview[], drafts: RowDraft[]): boolean {
  return previews.some((p) => p.newCategory) || drafts.some((d) => d.atl);
}

export type SetupCounts = { categories: number; newBusinesses: number; needBusiness: number; brands: number; ours: number; competitors: number };

export function setupCounts(previews: FilePreview[], drafts: RowDraft[]): SetupCounts {
  const out: SetupCounts = { categories: 0, newBusinesses: 0, needBusiness: 0, brands: 0, ours: 0, competitors: 0 };
  const newBiz = new Set<string>();
  previews.forEach((p, i) => {
    const d = drafts[i];
    if (!setupFile(p, d)) return;
    out.categories++;
    const biz = d?.atl ? pickValue(d.atl.business) : null;
    if (!biz) out.needBusiness++;
    else if (biz.startsWith("new:")) newBiz.add(normName(biz.slice(4)));
    out.brands += fileBrandNames(p, d, d?.atl?.ownBrands ?? []).length;
    out.ours += d?.atl?.ownBrands.length ?? 0;
    out.competitors += p.newCompetitors.length;
  });
  out.newBusinesses = newBiz.size;
  return out;
}

/** Add all on the brands view: each setup file's offered names join the ones taken before (once each), and its new brands are ticked. */
export function addAllSetup(drafts: RowDraft[], previews: FilePreview[]): RowDraft[] {
  return drafts.map((d, i) => {
    const p = previews[i];
    if (!p || !setupFile(p, d)) return d;
    const competitors = [...d.competitors];
    for (const n of p.newCompetitors) if (!oddNameReason(n) && !competitors.some((c) => same(c, n))) competitors.push(n);
    return { ...d, competitors, brands: d.brands.map((b) => (oddNameReason(b.name) ? b : { ...b, ticked: true })), addedAll: true };
  });
}

export const readyIndexes = (previews: FilePreview[]): number[] => previews.flatMap((p, i) => (p.status === "ready" ? [i] : []));

/** One new TV category in the categories table. competitors: the file's brands that are not ours. */
export type SetupRow = { index: number; name: string; business: BusinessPick; ownBrands: string[]; fileBrands: string[]; competitors: number };

/** Names once each (first spelling), never blank, Others, Total or All. */
const brandNames = (names: string[]) =>
  names.filter((n, i) => n.trim() !== "" && !isNotName(n) && names.findIndex((x) => same(x, n)) === i);

/** A setup file's brands, ours and competitors: the file's own list before the server took the category, then ours plus every name offered or added. */
function fileBrandNames(p: FilePreview, d: RowDraft | undefined, ownBrands: string[]): string[] {
  return brandNames(p.newCategory ? p.newCategory.brands : [...ownBrands, ...p.newCompetitors, ...(d?.competitors ?? [])]);
}

export const competitorCount = (fileBrands: string[], ownBrands: string[]) => fileBrands.filter((b) => !ownBrands.some((o) => same(o, b))).length;

/**
 * The table's rows: the answers given, else the guesses. Once the server took the category it no longer lists the
 * file's brands, so they are our brands plus every name offered or already added.
 */
export function setupTableRows(previews: FilePreview[], drafts: RowDraft[], businesses: BusinessOption[]): SetupRow[] {
  return previews.flatMap((p, index) => {
    const d = drafts[index];
    if (!setupFile(p, d)) return [];
    const guess = p.newCategory ? categoryDefaults(p.newCategory, businesses) : null;
    const business = d?.atl?.business ?? guess?.business ?? { value: "", newName: "" };
    const ownBrands = d?.atl?.ownBrands ?? guess?.ownBrands ?? [];
    const fileBrands = fileBrandNames(p, d, ownBrands);
    const name = p.newCategory?.title ?? d?.atl?.title ?? p.fileName;
    return [{ index, name, business, ownBrands, fileBrands, competitors: competitorCount(fileBrands, ownBrands) }];
  });
}

/** The drafts with the guesses filled in where nothing is confirmed yet: for the counts and chips, never sent. */
export function guessedDrafts(previews: FilePreview[], drafts: RowDraft[], businesses: BusinessOption[]): RowDraft[] {
  return drafts.map((d, i) => {
    const cat = previews[i]?.newCategory;
    return cat && !d.atl ? { ...d, atl: { title: cat.title, ...categoryDefaults(cat, businesses) } } : d;
  });
}

const setupIndexes = (previews: FilePreview[], drafts: RowDraft[]) => previews.flatMap((p, i) => (setupFile(p, drafts[i]) ? [i] : []));

/** Step 1 is done: every new category has a business and an own brand, and the server took it. */
export function categoriesDone(drafts: RowDraft[], previews: FilePreview[]): boolean {
  const files = setupIndexes(previews, drafts);
  return files.length > 0 && files.every((i) => {
    const atl = drafts[i]?.atl;
    return !!atl && !!pickValue(atl.business) && atl.ownBrands.length > 0 && !previews[i].newCategory && !!previews[i].atlCategory;
  });
}

/**
 * Step 2 is done: Add all was pressed for every new category, it took every name the category offers (the server stops
 * offering them once read again) and our new brands are ticked.
 */
export function brandsDone(drafts: RowDraft[], previews: FilePreview[]): boolean {
  if (!categoriesDone(drafts, previews)) return false;
  return setupIndexes(previews, drafts).every((i) => {
    const d = drafts[i], p = previews[i];
    // Odd names are never taken by Add all and never block: a problem warns, it does not stop Publish.
    const offered = p.newCompetitors.filter((n) => !oddNameReason(n));
    const brands = d.brands.filter((b) => !oddNameReason(b.name));
    const onlyOdd = offered.length === 0 && brands.length === 0 && (p.newCompetitors.length > 0 || d.brands.length > 0);
    return (d.addedAll || onlyOdd) && brands.every((b) => b.ticked) && offered.every((n) => d.competitors.some((c) => same(c, n)));
  });
}

/** The odd names Add all leaves out (odd competitors not taken, odd brands not ticked), each name once. */
export function oddLeftOut(previews: FilePreview[], drafts: RowDraft[]): number {
  let total = 0;
  previews.forEach((p, i) => {
    const d = drafts[i];
    if (!setupFile(p, d) || !p.atlCategory) return;
    const left = new Set<string>();
    for (const n of p.newCompetitors) if (oddNameReason(n) && !(d?.competitors ?? []).some((c) => same(c, n))) left.add(normName(n));
    for (const b of d?.brands ?? []) if (oddNameReason(b.name) && !b.ticked) left.add(normName(b.name));
    total += left.size;
  });
  return total;
}

/** The odd competitor names in the brands view's rows that nobody took: the ones the Add all number leaves out. */
export const oddInRows = (rows: { names: string[]; taken?: string[] }[]): number =>
  rows.reduce((n, r) => n + r.names.filter((x) => oddNameReason(x) && !r.taken?.some((t) => same(t, x))).length, 0);

/** Take one odd name by itself: it joins the file's competitors (once) for the category with this name. */
export function addOneCompetitor(drafts: RowDraft[], previews: FilePreview[], category: string, name: string): RowDraft[] {
  return drafts.map((d, i) => {
    if (previews[i]?.atlCategory?.name !== category || d.competitors.some((c) => same(c, name))) return d;
    return { ...d, competitors: [...d.competitors, name] };
  });
}

export const NOT_TAKEN = "This category was not taken. Check its business.";

/**
 * Confirmed categories the server did not take (it still asks for the category): NOT_TAKEN. Its ask for the category
 * itself ("Add the new ATL category.") says nothing here. A blocked file is left out: it shows under Other files.
 */
export function refusedCategories(drafts: RowDraft[], previews: FilePreview[]): { index: number; name: string; reason: string }[] {
  return previews.flatMap((p, index) => {
    const atl = drafts[index]?.atl;
    if (!atl || p.status === "blocked" || (p.atlCategory && !p.newCategory)) return [];
    return [{ index, name: p.newCategory?.title ?? atl.title, reason: NOT_TAKEN }];
  });
}

/**
 * Under Other files in a setup batch, to sort or remove: every blocked file (a setup file too, e.g. two files for one
 * new category), and the files with no new category that wait on you.
 */
export function otherFiles(lines: AtlLine[], previews: FilePreview[], drafts: RowDraft[]): AtlLine[] {
  return lines.filter((l) => l.status === "blocked" || (l.status !== "ready" && !setupFile(previews[l.index], drafts[l.index])));
}

/** The brands view's rows: each new category, our brands, and every competitor name it offers or Add all took. */
export function setupBrandRows(previews: FilePreview[], drafts: RowDraft[]): { category: string; ours: string[]; names: string[]; taken: string[] }[] {
  return previews.flatMap((p, i) => {
    const d = drafts[i];
    if (!setupFile(p, d) || !p.atlCategory) return [];
    const ours = p.atlCategory.ownBrands;
    const names = brandNames([...p.newCompetitors, ...(d?.competitors ?? [])]).filter((n) => !ours.some((o) => same(o, n)));
    return [{ category: p.atlCategory.name, ours, names, taken: names.filter((n) => (d?.competitors ?? []).some((c) => same(c, n))) }];
  });
}

/** Confirm in the table: each row's draft gets its category with the file's own title; a name now ours is no longer a competitor. */
export function confirmCategories(drafts: RowDraft[], previews: FilePreview[], next: { index: number; business: BusinessPick; ownBrands: string[] }[]): RowDraft[] {
  return drafts.map((d, i) => {
    const row = next.find((n) => n.index === i);
    if (!row) return d;
    const title = previews[i]?.newCategory?.title ?? d.atl?.title ?? previews[i]?.fileName ?? "";
    const competitors = d.competitors.filter((c) => !row.ownBrands.some((o) => same(o, c)));
    return { ...d, atl: { title, business: row.business, ownBrands: row.ownBrands }, competitors };
  });
}

/** The brands view's "N new brands": our brands and the competitor names of every row. */
export const brandsTotal = (rows: { ours: string[]; names: string[] }[]) => rows.reduce((n, r) => n + r.ours.length + r.names.length, 0);

/** Undo in the brands view: no competitors, the brands Add all ticked are unticked again, and Add all is not pressed. */
export function undoSetup(drafts: RowDraft[], previews: FilePreview[]): RowDraft[] {
  return undoCompetitors(drafts).map((d, i) =>
    setupFile(previews[i], d) ? { ...d, brands: d.brands.map((b) => ({ ...b, ticked: false })), addedAll: false } : d);
}

export type AtlChip = { slug: string; name: string; month: string; fresh: boolean };

/** One publish inserts all its versions within moments; a gap over this between two versions ends the last batch. */
const BATCH_GAP_MS = 60_000;

export function atlChips(live: AtlLive[], atl: readonly { slug: string; name: string; businessSlug: string }[], scope: BusinessScope): AtlChip[] {
  const shown = live.flatMap((v) => {
    if (!v.datasetKey.startsWith("atl:")) return [];
    const slug = v.datasetKey.slice("atl:".length);
    const at = atl.findIndex((a) => a.slug === slug);
    const newestMonth = v.months.length ? v.months.reduce((a, b) => (b > a ? b : a)) : null;
    if (at < 0 || !newestMonth || !inScope(scope, datasetBusiness(v.datasetKey, atl))) return [];
    return [{ at, chip: { slug, name: atl[at].name, month: monthLabel(newestMonth) }, createdAt: v.createdAt.getTime() }];
  });
  if (shown.length === 0) return [];
  // The last batch is a chain from the newest version: each one at most BATCH_GAP_MS before the one newer than it.
  const times = shown.map((s) => s.createdAt).sort((a, b) => b - a);
  let floor = times[0];
  for (const t of times) {
    if (floor - t > BATCH_GAP_MS) break;
    floor = t;
  }
  return shown
    .sort((a, b) => a.at - b.at)
    .map((s) => ({ ...s.chip, fresh: s.createdAt >= floor }));
}

const dhakaDay = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: "Asia/Dhaka" });

export function lastUploadLine(chips: AtlChip[], live: AtlLive[], now: Date = new Date()): string | null {
  if (chips.length === 0) return null;
  const slugs = new Set(chips.map((c) => `atl:${c.slug}`));
  const times = live.filter((v) => slugs.has(v.datasetKey)).map((v) => v.createdAt.getTime());
  if (times.length === 0) return null;
  const n = chips.filter((c) => c.fresh).length;
  const last = new Date(Math.max(...times));
  const when = dhakaDay(last) === dhakaDay(now)
    ? `today ${last.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Asia/Dhaka" })}`
    : whenDhaka(last);
  return `Last upload: ${n} ${n === 1 ? "file" : "files"}, ${when}. See Upload History for the files.`;
}

/** What the server hands the ATL card: chips and last upload for the person's scope, and the business names only for someone who can enter. */
export function atlCardData(
  live: AtlLive[], atl: readonly { slug: string; name: string; businessSlug: string }[], scope: BusinessScope,
  canEnter: boolean, businesses: { slug: string; name: string }[],
): { chips: AtlChip[]; lastUpload: string | null; businesses: { slug: string; name: string }[] } {
  const chips = atlChips(live, atl, scope);
  return { chips, lastUpload: lastUploadLine(chips, live), businesses: canEnter ? businesses : [] };
}

/** Files that will be ready once the names are decided: ready now, plus those waiting only on new brand names. */
export const readyAfterNames = (previews: FilePreview[]): number =>
  previews.filter((p) => p.status === "ready" || (p.status === "needs" && !!p.atlCategory && p.newCompetitors.length > 0)).length;
