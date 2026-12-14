import { rowInScope } from "@/lib/business-scope";
import { DEFAULT_BILL_COLORS, type BillboardData, type BillboardRow } from "@/lib/ingest/readers/billboard";
import { dayLabel } from "@/lib/month";
import { fyLabel, fyOfMonth, fyOptions, type BrandOf, type Business, type BusinessOf, type CardText } from "@/lib/pages/billing";
import {
  matchesSearch, parseFlag, parseFy, parseSearch, plural, query, resolveFy, type FyChoice, type SearchParams,
} from "@/lib/pages/billing-params";
import { formatMn } from "@/lib/pages/fy-spend";
import { r6, sum, tidy } from "@/lib/pages/numbers";

// 5.4 OOH Media Bill Details: the billboard bills (`readBillboard`, or Manual Entry's edits) as the page's numbers.
// Pure; the page only renders this. Units: cards and charts are BDT Mn; the statement is BDT. A bill's FY is its
// submit date's. Cards and charts follow the FY and Business only; the status chip and the search narrow the statement.

export const PAID = "Payment Done";
export const OOH_ROWS = 60;
const MAX_STATUS = 60;

/** `status` is "all", "open" or a legend status; the view checks it against the legend. */
export type OohParams = { fy: FyChoice | null; q: string | null; status: string | null; all: boolean };
export function parseOohParams(sp: SearchParams): OohParams {
  const status = typeof sp.status === "string" ? sp.status.trim() : "";
  return { fy: parseFy(sp), q: parseSearch(sp), status: status && status.length <= MAX_STATUS ? status : null, all: parseFlag(sp, "all") };
}
/** The 5.4 address: fy, then the search, the status (left out when All) and all=1. */
export function oohHref(p: { fy: FyChoice; q?: string | null; status?: string | null; all?: boolean }): string {
  const pairs: [string, string][] = [["fy", String(p.fy)]];
  if (p.q) pairs.push(["q", p.q]);
  if (p.status && p.status !== "all") pairs.push(["status", p.status]);
  if (p.all) pairs.push(["all", "1"]);
  return `/billing/ooh?${query(pairs)}`;
}

/** A date as "1 Jan 2025"; his original text (shown grey) when it could not be read; blank when there is none. */
/** `iso` is the readable date as "YYYY-MM-DD" (for the download); null for his text or a blank. */
export type OohDate = { text: string; unread: boolean; iso: string | null };
export type OohRow = {
  sl: number; vendor: string; po: string; bill: string; poAmount: number; billAmount: number; diff: number;
  start: OohDate; end: OohDate; check: boolean; business: string; brand: string; submit: OohDate; payReq: OohDate;
  billNote: string; cheque: string; location: string; comments: string; status: string; paid: boolean;
  /** The status colour, "#rrggbb". */
  color: string;
};
export type OohCards = {
  bills: number; open: number;
  /** BDT Mn. */
  po: number; billed: number; paid: number; awaiting: number; balance: number;
  /** The statuses of the bills not yet paid: legend order, then any other in first-seen order. */
  awaitingStatuses: string[];
};
export type OohChip = { value: string; label: string; count: number; active: boolean };
export type OohView = {
  fy: FyChoice;
  fyLabel: string;
  fyOptions: { value: string; label: string }[];
  q: string;
  status: string;
  all: boolean;
  cards: OohCards;
  /** BDT Mn; one per legend status, in legend order, with its colour ("#rrggbb"). */
  byStatus: { status: string; amount: number; count: number; label: string; color: string }[];
  /** BDT Mn; largest total first. */
  byVendor: { name: string; paid: number; awaiting: number; total: number }[];
  chips: OohChip[];
  /** The bills shown, newest first. */
  rows: OohRow[];
  /** BDT; every bill matching the filters, chip and search. */
  total: { bills: number; poAmount: number; billAmount: number; diff: number };
  shown: number;
  matched: number;
  empty: boolean;
};
export type OohInput = { data: BillboardData; businessOf: BusinessOf; brandOf: BrandOf; business: Business; params: OohParams };

const mn = (bdt: number) => r6(bdt / 1e6);
const byName = new Intl.Collator("en");
const cellText = (c: unknown): string => (c == null ? "" : tidy(String(c)));
const isPaid = (b: BillboardRow) => b.status === PAID;

const HEX = /^#[0-9a-f]{6}$/i;
export const UNMARKED_COLOR = "#ffffff";
export const OTHER_STATUS_COLOR = "#6b7280";
/** A status's colour as "#rrggbb": his legend's colour kept with the data when it is plain hex, else his standard
 *  colour for that status, white for Unmarked, gray for any other. The page puts it in an inline style, so nothing
 *  but a checked hex value leaves here. */
function statusColor(status: string, colors: Record<string, string> | undefined): string {
  const own: unknown = colors && Object.hasOwn(colors, status) ? colors[status] : null;
  if (typeof own === "string" && HEX.test(own)) return own.toLowerCase();
  if (Object.hasOwn(DEFAULT_BILL_COLORS, status)) return DEFAULT_BILL_COLORS[status];
  return status === "Unmarked" ? UNMARKED_COLOR : OTHER_STATUS_COLOR;
}
function shownDate(iso: string | null, raw: string | null): OohDate {
  if (iso) return { text: dayLabel(new Date(`${iso}T00:00:00Z`)), unread: false, iso };
  return raw ? { text: raw, unread: true, iso: null } : { text: "", unread: false, iso: null };
}

export function oohBills(input: OohInput): OohView {
  const { data, params } = input;
  const ys = new Set<number>();
  for (const b of data.rows) if (b.sb) ys.add(fyOfMonth(b.sb.slice(0, 7)));
  const years = [...ys].sort((a, b) => b - a);
  const fy = resolveFy(params.fy, years);
  const legend = data.legend;
  const status = params.status === "open" || (params.status !== null && legend.includes(params.status)) ? params.status : "all";

  // The bills in the FY and the Business filter: what the cards, charts and chip counts add.
  const inView = data.rows.filter((b) => {
    const rawBrand = cellText(b.b);
    if (!rowInScope(input.business, input.businessOf(cellText(b.biz))?.slug, rawBrand ? input.brandOf(rawBrand)?.id : null)) return false;
    return fy === "all" || (!!b.sb && fyOfMonth(b.sb.slice(0, 7)) === fy);
  });
  const open = inView.filter((b) => !isPaid(b));
  const amount = (bs: BillboardRow[]) => sum(bs.map((b) => b.ba));
  const others = [...new Set(open.map((b) => b.status))].filter((s) => !legend.includes(s));
  const cards: OohCards = {
    bills: inView.length, open: open.length,
    po: mn(sum(inView.map((b) => b.poa))), billed: mn(amount(inView)), paid: mn(amount(inView.filter(isPaid))), awaiting: mn(amount(open)),
    balance: mn(sum(inView.map((b) => b.diff))),
    awaitingStatuses: [...legend.filter((s) => open.some((b) => b.status === s)), ...others],
  };
  const byStatus = legend.map((s) => {
    const g = inView.filter((b) => b.status === s);
    return { status: s, amount: mn(amount(g)), count: g.length, label: `${formatMn(mn(amount(g)))} · ${g.length}`, color: statusColor(s, data.legendColors) };
  });
  const vendors = new Map<string, { paid: number; awaiting: number }>();
  for (const b of inView) {
    const name = cellText(b.v), v = vendors.get(name) ?? { paid: 0, awaiting: 0 };
    if (isPaid(b)) v.paid += b.ba; else v.awaiting += b.ba;
    vendors.set(name, v);
  }
  const byVendor = [...vendors].map(([name, v]) => ({ name, paid: mn(v.paid), awaiting: mn(v.awaiting), total: mn(v.paid + v.awaiting) }))
    .sort((a, b) => b.total - a.total || byName.compare(a.name, b.name));
  const count = (s: string) => (s === "all" ? inView.length : s === "open" ? open.length : inView.filter((b) => b.status === s).length);
  const chips: OohChip[] = [
    { value: "all", label: "All", count: count("all"), active: status === "all" },
    { value: "open", label: "Not yet paid", count: count("open"), active: status === "open" },
    ...legend.map((s) => ({ value: s, label: `${s} (${count(s)})`, count: count(s), active: status === s })),
  ];

  const matched = inView
    .filter((b) => (status === "all" ? true : status === "open" ? !isPaid(b) : b.status === status))
    .map((b) => {
      const rawBrand = cellText(b.b), rawBiz = cellText(b.biz);
      return { b, rawBrand, brand: rawBrand ? input.brandOf(rawBrand)?.name ?? rawBrand : "", business: input.businessOf(rawBiz)?.name ?? rawBiz };
    })
    .filter((x) => matchesSearch(params.q, [x.b.v, x.b.po, x.b.bill, x.rawBrand, x.brand, x.b.loc, x.b.cm].map(cellText)))
    .sort((x, y) => y.b.sl - x.b.sl);
  const page = params.all ? matched : matched.slice(0, OOH_ROWS);
  const rows: OohRow[] = page.map(({ b, brand, business }) => ({
    sl: b.sl, vendor: cellText(b.v), po: cellText(b.po), bill: cellText(b.bill), poAmount: b.poa, billAmount: b.ba, diff: b.diff,
    start: shownDate(b.st, b.stR), end: shownDate(b.en, b.enR), check: !!(b.st && b.en && b.en < b.st), business, brand,
    submit: shownDate(b.sb, b.sbR ?? null), payReq: shownDate(b.pr, b.prR ?? null), billNote: cellText(b.billc), cheque: cellText(b.chq),
    location: cellText(b.loc), comments: cellText(b.cm), status: b.status, paid: isPaid(b), color: statusColor(b.status, data.legendColors),
  }));
  const ms = matched.map((x) => x.b);
  return {
    fy,
    fyLabel: fyLabel(fy),
    fyOptions: fyOptions(years),
    q: params.q ?? "",
    status,
    all: params.all,
    cards,
    byStatus,
    byVendor,
    chips,
    rows,
    total: { bills: ms.length, poAmount: sum(ms.map((b) => b.poa)), billAmount: amount(ms), diff: sum(ms.map((b) => b.diff)) },
    shown: page.length,
    matched: ms.length,
    empty: ms.length === 0,
  };
}

// ---- Page text: the copy the components print, kept here so it is tested once. ----

export const OOH_HEADINGS: readonly string[] = [
  "SL", "Name of the Media/ Vendor", "Purchase Order", "Bill No", "PO Amount", "Bill Amount", "Bill Difference", "Start Date", "End Date", "Business", "Brand",
  "Submit Date", "Payment Request Date", "Bill", "Cheque", "Location", "Comments", "Status",
];
export const OOH_EMPTY = "No bills for these filters.";
export const OOH_NOTE = 'Dates his sheet holds as text are shown as written, in grey. A "check" tag marks a bill whose End date is before its Start date.';
export const OOH_STATUS_CAPTION = "BDT Mn · status from the colour legend in the sheet";
export const OOH_VENDOR_CAPTION = "BDT Mn · dark = paid, light = awaiting payment";
/** The 5.4 subline, with the active version's date (an upload or a Manual Entry save) when there is one. */
export const oohSubline = (asOf: Date | null): string =>
  `OOH / billboard bills and their payment status${asOf ? ` · status as of ${dayLabel(asOf)}` : ""} · BDT`;
export const CHECK_TIP = "End date is before start date in the sheet";
export const oohCaption = (v: OohView): string => `Same columns as the sheet · newest first · ${v.shown} of ${v.matched} bills`;
/** The paging button: "Show all N bills", "Show first 60", or none when every bill fits. */
export const oohMoreText = (v: OohView): string | null =>
  v.matched <= OOH_ROWS ? null : v.all ? `Show first ${OOH_ROWS}` : `Show all ${v.matched} bills`;
export const oohTotalLabel = (n: number): string => `Total (${plural(n, "bill", "bills")})`;

/** The vendor chart shows every vendor up to OOH_VENDOR_ALL, so its card grows and no vendor is cut; past that, the
 *  OOH_VENDOR_TOP largest and one "Other vendors (n)" bar adding the rest. */
export const OOH_VENDOR_ALL = 15;
export const OOH_VENDOR_TOP = 12;
export type VendorBar = OohView["byVendor"][number] & { others?: number };
export function vendorBars(list: OohView["byVendor"]): VendorBar[] {
  if (list.length <= OOH_VENDOR_ALL) return list;
  const rest = list.slice(OOH_VENDOR_TOP);
  const paid = r6(sum(rest.map((v) => v.paid))), awaiting = r6(sum(rest.map((v) => v.awaiting)));
  return [
    ...list.slice(0, OOH_VENDOR_TOP),
    { name: `Other vendors (${rest.length})`, paid, awaiting, total: r6(sum(rest.map((v) => v.total))), others: rest.length },
  ];
}

export function oohCards(v: OohView): CardText[] {
  const c = v.cards;
  return [
    { key: "bills", label: "Bills", text: String(c.bills), note: `${c.open} not yet paid` },
    { key: "po", label: "PO amount", mn: c.po, note: "for these bills" },
    { key: "bill", label: "Bill amount", mn: c.billed, note: `Paid ${formatMn(c.paid)}` },
    { key: "awaiting", label: "Awaiting payment", mn: c.awaiting, note: c.open ? `${plural(c.open, "bill", "bills")} · ${c.awaitingStatuses.join(", ")}` : "none" },
    { key: "balance", label: "PO balance after these bills", mn: c.balance, note: "Bill Difference column" },
  ];
}
