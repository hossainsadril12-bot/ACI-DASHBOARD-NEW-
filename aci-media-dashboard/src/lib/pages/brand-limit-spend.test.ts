import { describe, expect, it } from "vitest";
import { YOUR_BUSINESSES, type BusinessScope } from "@/lib/business-scope";
import type { BillboardRow } from "@/lib/ingest/readers/billboard";
import type { BillingData } from "@/lib/ingest/readers/billing";
import type { CalendarData, CalendarRow } from "@/lib/ingest/readers/calendar";
import type { FyRow } from "@/lib/ingest/readers/fy";
import { FY_MEDIA } from "@/lib/manual/rules";
import { BL, RAW, billingOverview, billingSheet, vendorStatement } from "./billing";
import { calendarView } from "./calendar";
import { fySpendView } from "./fy-spend";
import { homeView } from "./home";
import { oohBills } from "./ooh-bills";

// One person: Toiletries limited to Savlon (id 1); Hygiene with all its brands. Lux (2) is the other Toiletries brand;
// Angel (3) is Hygiene's; "Ghost" is on no list.
const BIZ = [{ slug: "toiletries", name: "Toiletries" }, { slug: "hygiene", name: "Hygiene" }];
const BRANDS = [{ id: 1, name: "Savlon", businessSlug: "toiletries" }, { id: 2, name: "Lux", businessSlug: "toiletries" }, { id: 3, name: "Angel", businessSlug: "hygiene" }];
const businessOf = (n: string) => BIZ.find((b) => b.name.toLowerCase() === n.trim().toLowerCase()) ?? null;
const brandOf = (n: string) => BRANDS.find((b) => b.name.toLowerCase() === n.trim().toLowerCase()) ?? null;
const SAVLON_ONLY: BusinessScope = { slugs: ["toiletries", "hygiene"], name: YOUR_BUSINESSES, brands: { toiletries: [1] } };
/** The same person with Toiletries picked in the Business filter. */
const SAVLON_ONE: BusinessScope = { slug: "toiletries", name: "Toiletries", brands: { toiletries: [1] } };
/** The positive control: the same businesses, no brand limit. */
const BOTH: BusinessScope = { slugs: ["toiletries", "hygiene"], name: YOUR_BUSINESSES };

const z = (...v: number[]) => [...v, ...Array(12 - v.length).fill(0)];
const FY: FyRow[] = [
  { biz: "Toiletries", b: "Savlon", med: "TV", m: z(1, 2), py: 10 },
  { biz: "Toiletries", b: "Lux", med: "TV", m: z(4), py: 5 },
  { biz: "Toiletries", b: "Ghost", med: "Print", m: z(8), py: 0 },
  { biz: "Hygiene", b: "Angel", med: "OOH", m: z(0, 1), py: 2 },
];
const fy = (business: BusinessScope) => fySpendView({ rows: FY, fyStart: 2026, businessOf, brandOf, business, media: "All" });

describe("3.2 FY Media Spend with a brand limit", () => {
  it("shows only their brands in a limited business and every brand in the other; totals add only those", () => {
    const v = fy(SAVLON_ONLY);
    expect(v.groups.map((g) => [g.name, g.lines.map((l) => l.name)])).toEqual([["Toiletries", ["Savlon"]], ["Hygiene", ["Angel"]]]);
    expect(v.groups[0].total.fytd).toBe(3);
    expect(v.grandTotal.fytd).toBe(4);
    expect(v.cards.find((c) => c.medium === "TV")!.fytd).toBe(3);
    expect(v.cards.find((c) => c.medium === "Print")!.fytd).toBe(0);
  });
  it("keeps the limit when they pick their one business", () => {
    const v = fy(SAVLON_ONE);
    expect(v.groups.map((g) => g.lines.map((l) => l.name))).toEqual([["Savlon"]]);
    expect(v.grandTotal.fytd).toBe(3);
  });
  it("positive control: without a limit Lux and the unknown brand show", () => {
    expect(fy(BOTH).groups[0].lines.map((l) => l.name)).toEqual(["Ghost", "Lux", "Savlon"]);
  });
});

describe("1 Home spend with a brand limit", () => {
  it("adds only their brands and lists only their brand rows", () => {
    const h = homeView({ fy: { rows: FY, fyStart: 2026 }, atl: [], digital: [], catalog: { businesses: BIZ, atl: [], businessOf, brandOf }, business: SAVLON_ONLY, rate: 120 });
    expect(h.fy!.spendToDate).toBe(4);
    expect(h.fy!.brands.map((b) => b.brand)).toEqual(["Savlon", "Angel"]);
  });
});

const crow = (biz: string, b: string, ...v: number[]): CalendarRow => ({ biz, b, v, t: v.reduce((a, x) => a + x, 0) });
const CAL: CalendarData = {
  months: [{
    m: "2026-07", label: "Jul'26",
    rows: [crow("Toiletries", "Savlon", 1, 0, 0, 0), crow("Toiletries", "Lux", 5, 0, 0, 0), crow("Hygiene", "Angel", 0, 0, 0, 2)],
    notes: { tvCount: "Savlon: 3 ; Lux: 7 ; Angel: 2" },
  }],
};
const cal = (business: BusinessScope) => calendarView({
  data: CAL, fyStart: 2026, today: "2026-07", businessOf, brandOf, business,
  params: { view: "gantt", media: [...FY_MEDIA], inactive: false, sheet: null },
});

describe("3.1 Activity Calendar with a brand limit", () => {
  it("shows only their brands, adds only those, and keeps only their TV count notes", () => {
    const v = cal(SAVLON_ONLY);
    expect(v.gantt.groups.map((g) => [g.name, g.brands.map((b) => b.name)])).toEqual([["Toiletries", ["Savlon"]], ["Hygiene", ["Angel"]]]);
    expect(v.cards!.fytd).toBe(3);
    expect(v.sheet.notes!.tvByBrand).toEqual([{ brand: "Savlon", count: 3 }, { brand: "Angel", count: 2 }]);
  });
  it("positive control: without a limit Lux shows", () => {
    const v = cal(BOTH);
    expect(v.gantt.groups[0].brands.map((b) => b.name)).toEqual(["Savlon", "Lux"]);
    expect(v.sheet.notes!.tvByBrand.map((x) => x.brand)).toContain("Lux");
  });
});

type Cell = BillingData["bl"][number][number];
function bl(vendor: string, biz: string, brand: string, billed: number): Cell[] {
  const r: Cell[] = Array(19).fill(null);
  r[BL.VENDOR] = vendor; r[BL.BIZ_GROUP] = "Others"; r[BL.BIZ] = biz; r[BL.BRAND] = brand; r[BL.MONTH] = "2026-08"; r[BL.MONTH_TEXT] = "Aug'26";
  r[BL.MEDIA] = "TV"; r[BL.MEDIA_RAW] = "TVC"; r[BL.PO] = `PO-${vendor}-${brand}`; r[BL.INVOICE] = `I-${brand}`;
  r[BL.PO_AMOUNT] = billed; r[BL.BILLED] = billed; r[BL.UNBILLED] = 0; r[BL.ASF] = 0; r[BL.VAT] = 0;
  r[BL.REMIT_TAX] = 0; r[BL.NET_BILL] = 0; r[BL.SPLIT] = 0; r[BL.NOTE] = "";
  return r;
}
// A line with no brand (Beta, Toiletries) is hidden under the limit.
const LINES = [bl("Alpha", "Toiletries", "Savlon", 1e6), bl("Alpha", "Toiletries", "Lux", 2e6), bl("Beta", "Toiletries", "", 4e6), bl("Beta", "Hygiene", "Angel", 8e6)];
const P = { fy: null, vendor: null };

type RawCell = BillingData["br"]["r"][number][number];
function raw(biz: string, brand: string, billed: number): RawCell[] {
  const r: RawCell[] = Array(24).fill(null);
  r[RAW.VENDOR] = "Alpha"; r[RAW.BIZ] = biz; r[RAW.BRAND] = brand; r[RAW.MONTH] = "2026-08"; r[RAW.MONTH_TEXT] = "Aug'26"; r[RAW.BILLED] = billed;
  return r;
}
const SHEET = { h: [], r: [raw("Toiletries", "Savlon", 1), raw("Toiletries", "Lux", 2), raw("Toiletries", "", 4), raw("Hygiene", "Angel", 8)] };

const bill = (sl: number, biz: string, b: string, ba: number): BillboardRow => ({
  sl0: null, v: `V${sl}`, po: "", bill: `B${sl}`, poa: ba, ba, diff: 0, st: null, en: null, sb: "2026-09-05", pr: null, stR: null, enR: null,
  biz, bz: biz, b, billc: null, chq: null, loc: "", cm: "", show: "", status: "Payment Done", sl,
});
const BILLS = { legend: ["Payment Done"], rows: [bill(1, "Toiletries", "Savlon", 1e6), bill(2, "Toiletries", "Lux", 2e6), bill(3, "Toiletries", "", 4e6), bill(4, "Hygiene", "Angel", 8e6)] };

describe("5.x Billing with a brand limit", () => {
  it("5.1 overview adds only their lines; a line with no brand is hidden", () => {
    expect(billingOverview({ bl: LINES, businessOf, brandOf, business: SAVLON_ONLY, params: P }).cards.billed).toBe(9);
    expect(billingOverview({ bl: LINES, businessOf, brandOf, business: BOTH, params: P }).cards.billed).toBe(15);
  });
  it("5.2 vendors add only their lines", () => {
    expect(vendorStatement({ bl: LINES, businessOf, brandOf, business: SAVLON_ONLY, params: P }).vendors.map((v) => [v.name, v.billed])).toEqual([["Beta", 8], ["Alpha", 1]]);
    expect(vendorStatement({ bl: LINES, businessOf, brandOf, business: SAVLON_ONE, params: P }).vendors.map((v) => [v.name, v.billed])).toEqual([["Alpha", 1]]);
  });
  it("5.3 sheet lists only their rows", () => {
    const v = billingSheet({ br: SHEET, businessOf, brandOf, business: SAVLON_ONLY, params: { fy: null, q: null, unbilled: false, all: false } });
    expect(v.raw.map((r) => r[RAW.BRAND])).toEqual(["Savlon", "Angel"]);
    const all = billingSheet({ br: SHEET, businessOf, brandOf, business: BOTH, params: { fy: null, q: null, unbilled: false, all: false } });
    expect(all.raw.map((r) => r[RAW.BRAND])).toEqual(["Savlon", "Lux", "", "Angel"]);
  });
  it("5.4 OOH bills count and add only their bills", () => {
    const v = oohBills({ data: BILLS, businessOf, brandOf, business: SAVLON_ONLY, params: { fy: null, q: null, status: null, all: false } });
    expect(v.rows.map((r) => r.sl).sort()).toEqual([1, 4]);
    expect(v.cards.bills).toBe(2);
    expect(v.cards.billed).toBe(9);
    expect(oohBills({ data: BILLS, businessOf, brandOf, business: BOTH, params: { fy: null, q: null, status: null, all: false } }).cards.bills).toBe(4);
  });
});
