import type { BillingData } from "@/lib/ingest/readers/billing";
import { monthLabel } from "@/lib/ingest/cells";
import { fyMonthLabels, fyMonths, fyName } from "@/lib/fy";
import { normName } from "@/lib/names-normal";
import { formatBdt } from "@/lib/pages/channel";
import { formatMn } from "@/lib/pages/fy-spend";
import { r6, sum, tidy } from "@/lib/pages/numbers";

// 5.1 Billing Overview and 5.2 Vendor Statement: the billing dataset's cleaned lines (`bl`) as the pages' numbers.
// 5.3 Media Billing Data Sheet: the raw sheet (`br`) as it is. Pure; the pages only render this. Units: cards,
// charts, the 5.1 tables and the All vendors list are BDT Mn; the 5.2 statement and the 5.3 sheet are BDT.
// Values stay unrounded; rounding happens in the text helpers or the page.

/** The `bl` columns, as readBilling writes each cleaned, de-duplicated line. Amounts are whole BDT. */
export const BL = {
  VENDOR: 0,
  BIZ_GROUP: 1, // his fixed Toiletries / Hygiene / Salt / Others grouping; not used (the catalog decides)
  BIZ: 2, // the sheet's Business text
  BRAND: 3,
  MONTH: 4, // "YYYY-MM", or null when the month text can't be read
  MEDIA: 5, // media group: TV, Digital, Print, Branding/OOH, Research, Radio, Other
  MEDIA_RAW: 6,
  PO: 7,
  INVOICE: 8,
  PO_AMOUNT: 9, // incl. VAT, each PO counted once
  BILLED: 10,
  UNBILLED: 11,
  ASF: 12,
  VAT: 13,
  REMIT_TAX: 14,
  NET_BILL: 15,
  SPLIT: 16, // 0 normal, 1 one bill split over brands, 2 one PO billed through several invoices
  MONTH_TEXT: 17, // the sheet's Month text
  NOTE: 18, // remarks and location
} as const;

type Cell = BillingData["bl"][number][number];
type Line = Cell[];
export type BusinessOf = (name: string) => { slug: string; name: string } | null;
export type BrandOf = (name: string) => { name: string } | null;
export type Business = { slug: string; name: string } | null;
export type FyChoice = number | "all";
/** `fy` null and `vendor` null mean "the default". */
export type BillingParams = { fy: FyChoice | null; vendor: string | null };
export type BillingInput = { bl: Line[]; businessOf: BusinessOf; brandOf: BrandOf; business: Business; params: BillingParams };

export const ZERO = "–";
const MAX_VENDOR = 120;

// ---- Address parameters --------------------------------------------------------------------------------------------

type SearchParams = Record<string, string | string[] | undefined>;
const str = (sp: SearchParams, k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : "");

/** The 5.1 and 5.2 address parameters, allowlisted by shape: strings only; `fy` is "all" or a 4-digit start year.
 *  The views then check that the FY and the vendor are in view. */
export function parseBillingParams(sp: SearchParams): BillingParams {
  const vendor = tidy(str(sp, "vendor"));
  return { fy: parseFy(sp), vendor: vendor && vendor.length <= MAX_VENDOR ? vendor : null };
}

const MAX_SEARCH = 100;
/** The `q` search text: a trimmed string of 1 to 100 characters, else none. */
export function parseSearch(sp: SearchParams): string | null {
  const q = str(sp, "q").trim();
  return q && q.length <= MAX_SEARCH ? q : null;
}
/** The asked FY: "all" or a 4-digit start year, else none (the default). */
export function parseFy(sp: SearchParams): FyChoice | null {
  const fy = str(sp, "fy");
  return fy === "all" ? "all" : /^\d{4}$/.test(fy) ? Number(fy) : null;
}
/** A "1" switch such as `unbilled=1` or `all=1`. */
export const parseFlag = (sp: SearchParams, k: string): boolean => str(sp, k) === "1";
/** Plain, case-insensitive substring search over the given texts; never a pattern. No search keeps everything. */
export function matchesSearch(q: string | null, texts: string[]): boolean {
  if (!q) return true;
  const needle = q.toLowerCase();
  return texts.some((t) => t.toLowerCase().includes(needle));
}
/** "k=v&k=v" with each value encoded. */
export const query = (pairs: [string, string][]): string => pairs.map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join("&");

/** A billing page address: fy, then the vendor, encoded. */
export function billingHref(path: "/billing/overview" | "/billing/vendors", p: { fy: FyChoice; vendor?: string | null }): string {
  const pairs: [string, string][] = [["fy", String(p.fy)]];
  if (p.vendor) pairs.push(["vendor", p.vendor]);
  return `${path}?${query(pairs)}`;
}

// ---- FY ------------------------------------------------------------------------------------------------------------

/** The start year of the FY (July to June) a "YYYY-MM" month falls in. */
export const fyOfMonth = (m: string): number => (Number(m.slice(5, 7)) >= 7 ? Number(m.slice(0, 4)) : Number(m.slice(0, 4)) - 1);
const monthOf = (l: Line): string | null => (typeof l[BL.MONTH] === "string" && l[BL.MONTH] ? (l[BL.MONTH] as string) : null);

/** Every FY the lines have a month in, newest first. */
export function billingFys(bl: Line[]): number[] {
  const ys = new Set<number>();
  for (const l of bl) { const m = monthOf(l); if (m) ys.add(fyOfMonth(m)); }
  return [...ys].sort((a, b) => b - a);
}

export const fyLabel = (fy: FyChoice): string => (fy === "all" ? "All years" : `FY ${fyName(fy)}`);
export const fyOptions = (years: number[]): { value: string; label: string }[] =>
  [{ value: "all", label: fyLabel("all") }, ...years.map((y) => ({ value: String(y), label: fyLabel(y) }))];

/** The asked FY when it is "all" or in the data; else the newest FY in the data (All years when there is none). */
export function resolveFy(asked: FyChoice | null, years: number[]): FyChoice {
  if (asked === "all" || (asked !== null && years.includes(asked))) return asked;
  return years[0] ?? "all";
}

// ---- Lines in view -------------------------------------------------------------------------------------------------

const text = (c: Cell): string => (c == null ? "" : tidy(String(c)));
const amount = (c: Cell): number => (typeof c === "number" && isFinite(c) ? c : 0);

type Placed = {
  vendor: string; bizKey: string; bizName: string; brand: string; month: string | null; monthText: string; media: string; mediaRaw: string;
  po: string; invoice: string; poAmount: number; billed: number; unbilled: number; asf: number; vat: number;
};

/** The lines in the Business filter and the FY, each with its catalog business and brand. */
function inView(input: BillingInput) {
  const years = billingFys(input.bl);
  const fy = resolveFy(input.params.fy, years);
  const lines: Placed[] = [];
  for (const l of input.bl) {
    const rawBiz = text(l[BL.BIZ]);
    const biz = input.businessOf(rawBiz);
    if (input.business && biz?.slug !== input.business.slug) continue;
    const month = monthOf(l);
    if (fy !== "all" && (!month || fyOfMonth(month) !== fy)) continue;
    const rawBrand = text(l[BL.BRAND]);
    lines.push({
      vendor: text(l[BL.VENDOR]), bizKey: biz ? `list:${biz.slug}` : `own:${normName(rawBiz)}`, bizName: biz?.name ?? rawBiz,
      brand: rawBrand ? input.brandOf(rawBrand)?.name ?? rawBrand : "", month, monthText: text(l[BL.MONTH_TEXT]),
      media: text(l[BL.MEDIA]) || "Other", mediaRaw: text(l[BL.MEDIA_RAW]), po: text(l[BL.PO]), invoice: text(l[BL.INVOICE]),
      poAmount: amount(l[BL.PO_AMOUNT]), billed: amount(l[BL.BILLED]), unbilled: amount(l[BL.UNBILLED]), asf: amount(l[BL.ASF]), vat: amount(l[BL.VAT]),
    });
  }
  return { years, fy, lines };
}

type Sums = { poAmount: number; billed: number; unbilled: number; asf: number; vat: number };
const sums = (ls: Placed[]): Sums => ({
  poAmount: sum(ls.map((l) => l.poAmount)), billed: sum(ls.map((l) => l.billed)), unbilled: sum(ls.map((l) => l.unbilled)),
  asf: sum(ls.map((l) => l.asf)), vat: sum(ls.map((l) => l.vat)),
});
const mn = (bdt: number) => r6(bdt / 1e6);
/** Billed as a whole % of PO value; null when there is no PO value to compare with. */
const billedPct = (billed: number, po: number): number | null => (po > 0 ? Math.round((billed / po) * 100) : null);
const distinct = <T>(xs: T[]) => new Set(xs).size;
/** Distinct PO numbers; a blank PO is not counted. */
const poCount = (ls: Placed[]) => distinct(ls.filter((l) => l.po).map((l) => l.po));
/** Distinct PO and invoice pairs; a line with a blank PO is not counted, as in the PO count. */
const pairCount = (ls: Placed[]) => distinct(ls.filter((l) => l.po).map((l) => `${l.po}|${l.invoice}`));

/** Groups in first-seen order. */
function groupBy<T>(xs: T[], key: (x: T) => string): Map<string, T[]> {
  const m = new Map<string, T[]>();
  for (const x of xs) { const k = key(x); if (!m.has(k)) m.set(k, []); m.get(k)!.push(x); }
  return m;
}

export type GroupRow = { name: string; po: number; billed: number; unbilled: number; pct: number | null };
/** One table row per group, largest PO value first (equal values keep first-seen order). BDT Mn. */
function groupRows(ls: Placed[], key: (l: Placed) => string, name: (l: Placed) => string): GroupRow[] {
  return [...groupBy(ls, key).values()]
    .map((g) => { const s = sums(g); return { name: name(g[0]), po: mn(s.poAmount), billed: mn(s.billed), unbilled: mn(s.unbilled), pct: billedPct(s.billed, s.poAmount) }; })
    .sort((a, b) => b.po - a.po);
}

// ---- 5.1 Billing Overview ------------------------------------------------------------------------------------------

export type ChartColumn = { label: string; po: number; billed: number; unbilled: number; total: number; poNote: string };
export type OverviewView = {
  fy: FyChoice;
  fyLabel: string;
  fyOptions: { value: string; label: string }[];
  /** BDT Mn, except the counts and the whole Billed %. */
  cards: { po: number; billed: number; unbilled: number; asf: number; vat: number; pos: number; invoices: number; openLines: number; billedPct: number | null };
  /** BDT Mn. A column stacks his Billed and Unbilled cells; `total` (their sum) is the label above it. His Unbilled
   *  cells are not always PO minus Bill, so the PO value is told apart in `poNote`, for the tooltip. */
  chart: { title: string; columns: ChartColumn[] };
  /** BDT Mn; media with unbilled above 0, largest first. */
  unbilledByMedia: { name: string; unbilled: number; billed: number }[];
  byMedia: GroupRow[];
  byBusiness: GroupRow[];
  empty: boolean;
};

export const overviewChartTitle = (fy: FyChoice): string =>
  fy === "all" ? "Billed vs unbilled by financial year" : `Billed vs unbilled by month · ${fyLabel(fy)}`;

export function billingOverview(input: BillingInput): OverviewView {
  const { years, fy, lines } = inView(input);
  const s = sums(lines);
  const column = (label: string, ls: Placed[]): ChartColumn => {
    const c = sums(ls);
    return { label, po: mn(c.poAmount), billed: mn(c.billed), unbilled: mn(c.unbilled), total: mn(c.billed + c.unbilled), poNote: `PO value ${formatMn(mn(c.poAmount))}` };
  };
  // A line without a readable month is in the cards and tables but in no chart column.
  const columns = fy === "all"
    ? [...years].reverse().map((y) => column(fyLabel(y), lines.filter((l) => l.month && fyOfMonth(l.month) === y)))
    : fyMonths(fy).map((m, i) => column(fyMonthLabels(fy)[i], lines.filter((l) => l.month === m)));
  const byMedia = groupRows(lines, (l) => l.media, (l) => l.media);
  return {
    fy,
    fyLabel: fyLabel(fy),
    fyOptions: fyOptions(years),
    cards: {
      po: mn(s.poAmount), billed: mn(s.billed), unbilled: mn(s.unbilled), asf: mn(s.asf), vat: mn(s.vat),
      pos: poCount(lines), invoices: pairCount(lines),
      openLines: lines.filter((l) => l.unbilled > 0).length, billedPct: billedPct(s.billed, s.poAmount),
    },
    chart: { title: overviewChartTitle(fy), columns },
    unbilledByMedia: byMedia.filter((r) => r.unbilled > 0).sort((a, b) => b.unbilled - a.unbilled).map((r) => ({ name: r.name, unbilled: r.unbilled, billed: r.billed })),
    byMedia,
    byBusiness: groupRows(lines, (l) => l.bizKey, (l) => l.bizName || ZERO),
    empty: lines.length === 0,
  };
}

// ---- 5.2 Vendor Statement ------------------------------------------------------------------------------------------

export type VendorRow = { name: string; lines: number; po: number; billed: number; unbilled: number; pct: number | null };
/** Amounts in BDT; `running` is the unbilled balance after this line. */
export type StatementLine = {
  month: string; po: string; invoice: string; business: string; brands: string; media: string;
  poAmount: number; billed: number; unbilled: number; asf: number; vat: number; running: number;
};
export type VendorCards = { po: number; billed: number; unbilled: number; billedPct: number | null; lines: number; openLines: number; share: number | null; rank: number; of: number };
export type VendorView = {
  fy: FyChoice;
  fyLabel: string;
  fyOptions: { value: string; label: string }[];
  /** Vendors in view, largest PO value first. BDT Mn. */
  vendors: VendorRow[];
  vendor: string | null;
  /** BDT Mn, except the counts and whole percents. */
  cards: VendorCards | null;
  statement: { title: string; lines: StatementLine[]; total: Sums } | null;
  empty: boolean;
};

const MAX_BRANDS = 3;
/** Up to three names, then "+N" for the rest: "A, B, C +2". */
const brandList = (names: string[]) => names.slice(0, MAX_BRANDS).join(", ") + (names.length > MAX_BRANDS ? ` +${names.length - MAX_BRANDS}` : "");
const byInvoice = new Intl.Collator("en", { numeric: true, sensitivity: "base" });
/** Vendor names in a fixed English order, whatever the server's locale. */
const byName = new Intl.Collator("en");

/** One line per PO, invoice and month, sorted by month (unreadable months last), then invoice, then PO. */
function statementLines(ls: Placed[]): StatementLine[] {
  const merged = [...groupBy(ls, (l) => `${l.po}|${l.invoice}|${l.month ?? `?${l.monthText}`}`).values()].map((g) => {
    const first = g[0];
    return {
      at: first.month,
      line: {
        month: first.month ? monthLabel(first.month) : first.monthText || ZERO,
        po: first.po, invoice: first.invoice,
        business: [...new Set(g.map((l) => l.bizName).filter(Boolean))].join(", ") || ZERO,
        brands: brandList([...new Set(g.map((l) => l.brand).filter(Boolean))]),
        media: first.mediaRaw,
        ...sums(g),
      },
    };
  });
  merged.sort((a, b) =>
    (a.at === b.at ? 0 : a.at === null ? 1 : b.at === null ? -1 : a.at < b.at ? -1 : 1)
    || byInvoice.compare(a.line.invoice, b.line.invoice) || byInvoice.compare(a.line.po, b.line.po));
  let running = 0;
  return merged.map(({ line }) => { running += line.unbilled; return { ...line, running }; });
}

export function vendorStatement(input: BillingInput): VendorView {
  const { years, fy, lines } = inView(input);
  const base = { fy, fyLabel: fyLabel(fy), fyOptions: fyOptions(years) };
  const groups = groupBy(lines, (l) => l.vendor);
  const vendors: VendorRow[] = [...groups].map(([name, g]) => {
    const s = sums(g);
    return { name, lines: pairCount(g), po: mn(s.poAmount), billed: mn(s.billed), unbilled: mn(s.unbilled), pct: billedPct(s.billed, s.poAmount) };
  }).sort((a, b) => b.po - a.po || byName.compare(a.name, b.name));
  if (!vendors.length) return { ...base, vendors, vendor: null, cards: null, statement: null, empty: true };

  const asked = input.params.vendor;
  const vendor = asked && groups.has(asked) ? asked : vendors[0].name;
  const mine = groups.get(vendor)!;
  const total = sums(mine), all = sums(lines).poAmount;
  const st = statementLines(mine);
  return {
    ...base,
    vendors,
    vendor,
    cards: {
      po: mn(total.poAmount), billed: mn(total.billed), unbilled: mn(total.unbilled), billedPct: billedPct(total.billed, total.poAmount),
      lines: pairCount(mine), openLines: st.filter((l) => l.unbilled > 0).length,
      share: all > 0 ? Math.round((total.poAmount / all) * 100) : null,
      rank: vendors.findIndex((v) => v.name === vendor) + 1, of: vendors.length,
    },
    statement: { title: `${vendor} · statement${fy === "all" ? "" : ` · ${fyLabel(fy)}`}`, lines: st, total },
    empty: false,
  };
}

// ---- 5.3 Media Billing Data Sheet ----------------------------------------------------------------------------------

/** The `br.r` columns: his 22 Master columns as readBilling keeps them, then the reader's two hidden fields. */
export const RAW = {
  SL: 0, VENDOR: 1, BIZ: 2, BRAND: 3, MONTH_TEXT: 4, MEDIA: 5, PO: 6, PO_EX_VAT: 7, PO_AMOUNT: 8, INVOICE: 9, BILLED: 10, NET_BILL: 11,
  ASF: 12, REMIT_TAX: 13, ADD_COST: 14, VAT: 15, UNBILLED: 16, CHALAN: 17, BILL_QTY: 18, CHEQUE: 19, REMARKS: 20, LOCATION: 21,
  BIZ_GROUP: 22, // his fixed grouping; not used (the catalog decides)
  MONTH: 23, // "YYYY-MM", or null when the month text can't be read
} as const;
const SHEET_COLS = 22;
/** The 9 amount columns: right-aligned, grouped, and totalled. */
export const SHEET_NUMBER_COLUMNS: readonly number[] = [RAW.PO_EX_VAT, RAW.PO_AMOUNT, RAW.BILLED, RAW.NET_BILL, RAW.ASF, RAW.REMIT_TAX, RAW.ADD_COST, RAW.VAT, RAW.UNBILLED];
export const SHEET_ROWS = 100;

export type SheetKind = "number" | "percent" | "wrap" | "text";
const sheetKind = (i: number): SheetKind =>
  SHEET_NUMBER_COLUMNS.includes(i) ? "number" : i === RAW.BILL_QTY ? "percent" : i === RAW.REMARKS || i === RAW.LOCATION ? "wrap" : "text";

export type SheetParams = { fy: FyChoice | null; q: string | null; unbilled: boolean; all: boolean };
export function parseSheetParams(sp: SearchParams): SheetParams {
  return { fy: parseFy(sp), q: parseSearch(sp), unbilled: parseFlag(sp, "unbilled"), all: parseFlag(sp, "all") };
}
/** The 5.3 address: fy, then the search, unbilled=1 and all=1 when set. */
export function sheetHref(p: { fy: FyChoice; q?: string | null; unbilled?: boolean; all?: boolean }): string {
  const pairs: [string, string][] = [["fy", String(p.fy)]];
  if (p.q) pairs.push(["q", p.q]);
  if (p.unbilled) pairs.push(["unbilled", "1"]);
  if (p.all) pairs.push(["all", "1"]);
  return `/billing/sheet?${query(pairs)}`;
}

type RawCell = BillingData["br"]["r"][number][number];
/** A number without "-0"; up to 2 decimals unless `fixed` asks for exactly that many. */
function grouped(n: number, max: number, fixed = false): string {
  const t = n.toLocaleString("en-US", { minimumFractionDigits: fixed ? max : 0, maximumFractionDigits: max });
  return /^-[0.,]+$/.test(t) ? t.slice(1) : t;
}
/** One sheet cell as shown: amounts grouped with up to 2 decimals, Bill qty as a 1-decimal percent, text as his text,
 *  empty cells blank. Text in an amount column (his "-") stays as it is. */
export function sheetCell(c: RawCell, kind: SheetKind): string {
  if (c == null) return "";
  if (typeof c !== "number") return String(c);
  if (kind === "number") return grouped(c, 2);
  if (kind === "percent") return `${grouped(c * 100, 1, true)}%`;
  return String(c);
}

export type SheetView = {
  fy: FyChoice;
  fyLabel: string;
  fyOptions: { value: string; label: string }[];
  q: string;
  unbilled: boolean;
  all: boolean;
  columns: { heading: string; kind: SheetKind }[];
  /** The lines shown, 22 cell texts each, in the sheet's order. */
  rows: string[][];
  /** One per column: the sum of the numeric cells of every matching line under the 9 amount columns, else null. BDT. */
  totals: (number | null)[];
  shown: number;
  matched: number;
  empty: boolean;
};
export type SheetInput = { br: BillingData["br"]; businessOf: BusinessOf; brandOf: BrandOf; business: Business; params: SheetParams };

const monthOfRaw = (r: RawCell[]): string | null => (typeof r[RAW.MONTH] === "string" && r[RAW.MONTH] ? (r[RAW.MONTH] as string) : null);

export function billingSheet(input: SheetInput): SheetView {
  const { br, params } = input;
  const ys = new Set<number>();
  for (const r of br.r) { const m = monthOfRaw(r); if (m) ys.add(fyOfMonth(m)); }
  const years = [...ys].sort((a, b) => b - a);
  const fy = resolveFy(params.fy, years);
  const columns = Array.from({ length: SHEET_COLS }, (_, i) => ({ heading: br.h[i] ?? "", kind: sheetKind(i) }));

  const matched: RawCell[][] = [];
  for (const r of br.r) {
    const rawBiz = text(r[RAW.BIZ]);
    const biz = input.businessOf(rawBiz);
    if (input.business && biz?.slug !== input.business.slug) continue;
    const month = monthOfRaw(r);
    if (fy !== "all" && (!month || fyOfMonth(month) !== fy)) continue;
    const u = r[RAW.UNBILLED];
    if (params.unbilled && !(typeof u === "number" && u > 0)) continue;
    const rawBrand = text(r[RAW.BRAND]);
    const brand = rawBrand ? input.brandOf(rawBrand)?.name ?? rawBrand : "";
    const shown = r.slice(0, SHEET_COLS);
    shown[RAW.BIZ] = biz?.name ?? rawBiz;
    shown[RAW.BRAND] = brand;
    const searched = [RAW.VENDOR, RAW.MEDIA, RAW.PO, RAW.INVOICE, RAW.REMARKS, RAW.LOCATION].map((i) => text(r[i]));
    if (!matchesSearch(params.q, [...searched, rawBrand, brand])) continue;
    matched.push(shown);
  }
  const totals = columns.map((c, i) => (c.kind === "number" ? sum(matched.map((r) => (typeof r[i] === "number" && isFinite(r[i]) ? (r[i] as number) : 0))) : null));
  const page = params.all ? matched : matched.slice(0, SHEET_ROWS);
  return {
    fy,
    fyLabel: fyLabel(fy),
    fyOptions: fyOptions(years),
    q: params.q ?? "",
    unbilled: params.unbilled,
    all: params.all,
    columns,
    rows: page.map((r) => r.map((c, i) => sheetCell(c, columns[i].kind))),
    totals,
    shown: page.length,
    matched: matched.length,
    empty: matched.length === 0,
  };
}

export const SHEET_TOTALS_LABEL = "Column totals (as in the sheet)";
export const SHEET_NOTE = "Column totals add the sheet as it is. Where one bill covers several brands, or one PO is billed in parts, the sheet repeats the amount on each row; 5.1 and 5.2 count those once.";
export const sheetCaption = (v: SheetView): string => `Same order as the sheet · ${v.shown} of ${v.matched} lines shown`;
/** The paging button: "Show all N lines", "Show first 100", or none when every line fits. */
export const sheetMoreText = (v: SheetView): string | null =>
  v.matched <= SHEET_ROWS ? null : v.all ? `Show first ${SHEET_ROWS}` : `Show all ${v.matched} lines`;

// ---- Page text: the copy the components print, kept here so it is tested once. ----

export const BILLING_NOTE = "One bill covering several brands is split equally across them, and one PO billed through several invoices counts its PO value once.";
export const NO_UNBILLED = "No unbilled balance.";
export const TABLE_EMPTY = "No billing lines for these filters.";
export const VENDOR_EMPTY = "No vendor activity for these filters.";

/** "1 line", "2 lines". */
export const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
/** A whole percent, or the dash when there is no base. */
export const pctText = (p: number | null): string => (p === null ? ZERO : `${p}%`);
/** A BDT Mn figure with no unit; same rounding as formatMn. */
const mnNum = (n: number) => formatMn(n).replace(/ BDT Mn$/, "");

export type CardText = { key: string; label: string; mn?: number; text?: string; note: string };

export function overviewCards(v: OverviewView): CardText[] {
  const c = v.cards;
  return [
    { key: "po", label: "PO value", mn: c.po, note: `${plural(c.pos, "PO", "POs")} · ${plural(c.invoices, "invoice", "invoices")}` },
    { key: "billed", label: "Billed", mn: c.billed, note: `${pctText(c.billedPct)} of PO value` },
    { key: "unbilled", label: "Unbilled balance", mn: c.unbilled, note: `${plural(c.openLines, "line", "lines")} still open` },
    { key: "asf", label: "ASF + VAT on bills", mn: r6(c.asf + c.vat), note: `ASF ${mnNum(c.asf)} · VAT ${mnNum(c.vat)}` },
  ];
}

export function vendorCards(c: VendorCards): CardText[] {
  return [
    { key: "po", label: "PO value", mn: c.po, note: `${plural(c.lines, "PO / invoice line", "PO / invoice lines")}` },
    { key: "billed", label: "Billed", mn: c.billed, note: `${pctText(c.billedPct)} of PO value` },
    { key: "unbilled", label: "Unbilled balance", mn: c.unbilled, note: `${plural(c.openLines, "line", "lines")} open` },
    { key: "share", label: "Share of all POs", text: pctText(c.share), note: `rank ${c.rank} of ${plural(c.of, "vendor", "vendors")}` },
  ];
}

/** A statement amount in whole BDT; with `dashZero`, one that rounds to 0 is the dash (Unbilled, ASF and VAT). */
export function statementCell(n: number, dashZero = false): string {
  return dashZero && Math.round(n) === 0 ? ZERO : formatBdt(n);
}
