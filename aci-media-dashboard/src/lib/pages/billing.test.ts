import { describe, expect, it } from "vitest";
import { readBilling, type BillingData } from "@/lib/ingest/readers/billing";
import { clientFile, hasClientFiles } from "@/lib/ingest/test-workbooks";
import { openWorkbook } from "@/lib/ingest/workbook";
import { formatBdt } from "@/lib/pages/channel";
import {
  BL, BILLING_NOTE, NO_UNBILLED, TABLE_EMPTY, VENDOR_EMPTY, billingFys, chartColumnText, billingHref, billingOverview, fyLabel, fyOfMonth, fyOptions, overviewCards, overviewChartTitle,
  parseBillingParams, statementCell, vendorCards, vendorStatement, type BillingParams,
} from "./billing";
import type { BusinessScope } from "@/lib/business-scope";

type Cell = BillingData["bl"][number][number];
type LineSpec = {
  vendor: string; biz: string; brand: string; month: string | null; media: string; mediaRaw: string; po: string; inv: string;
  poAmt: number; billed: number; unbilled: number; asf: number; vat: number; monthText: string;
};

/** One `bl` line as the reader writes it, put together from the named columns. */
function L(o: Partial<LineSpec>): Cell[] {
  const s: LineSpec = {
    vendor: "Alpha Media", biz: "Toiletries", brand: "Savlon Soap", month: "2026-08", media: "TV", mediaRaw: "TVC", po: "P1", inv: "I1",
    poAmt: 0, billed: 0, unbilled: 0, asf: 0, vat: 0, monthText: "Aug'26", ...o,
  };
  const row: Cell[] = Array(19).fill(null);
  row[BL.VENDOR] = s.vendor; row[BL.BIZ_GROUP] = "Others"; row[BL.BIZ] = s.biz; row[BL.BRAND] = s.brand; row[BL.MONTH] = s.month;
  row[BL.MEDIA] = s.media; row[BL.MEDIA_RAW] = s.mediaRaw; row[BL.PO] = s.po; row[BL.INVOICE] = s.inv;
  row[BL.PO_AMOUNT] = s.poAmt; row[BL.BILLED] = s.billed; row[BL.UNBILLED] = s.unbilled; row[BL.ASF] = s.asf; row[BL.VAT] = s.vat;
  row[BL.REMIT_TAX] = 0; row[BL.NET_BILL] = 0; row[BL.SPLIT] = 0; row[BL.MONTH_TEXT] = s.monthText; row[BL.NOTE] = "";
  return row;
}

// FY 2026-27 holds lines 1 to 4; FY 2025-26 line 5; line 6's month can't be read.
const BLINES: Cell[][] = [
  L({ brand: "Savlon LA", po: "P1", inv: "I1", poAmt: 1_000_000, billed: 600_000, unbilled: 400_000, asf: 50_000, vat: 75_000 }),
  L({ brand: "Savlon Soap", po: "P1", inv: "I1", poAmt: 500_000, billed: 500_000 }),
  L({ biz: "Hygiene", brand: "Freedom", month: "2026-07", monthText: "Jul'26", media: "Digital", mediaRaw: "Digital", po: "P2", inv: "I2", poAmt: 2_000_000, billed: 2_000_000, asf: 100_000, vat: 300_000 }),
  // His sheet can disagree with itself: PO 3,000,000, billed 1,000,000, but the Unbilled cell says 1,900,000.
  L({ vendor: "Beta Ads", biz: "Foods", brand: "Mustard Oil", month: "2026-09", monthText: "Sep'26", media: "Print", mediaRaw: "Newspaper", po: "P3", inv: "I3", poAmt: 3_000_000, billed: 1_000_000, unbilled: 1_900_000, vat: 150_000 }),
  L({ vendor: "Beta Ads", biz: "ACI Salt", brand: "ACI Pure Salt", month: "2025-12", monthText: "Dec'25", media: "Radio", mediaRaw: "Radio", po: "P4", inv: "I4", poAmt: 800_000, billed: 800_000 }),
  L({ vendor: "Gamma", brand: "Septex", month: null, monthText: "Sometime", media: "Digital", mediaRaw: "Digital", po: "P5", inv: "I5", poAmt: 100_000, unbilled: 100_000 }),
];

const BIZ: Record<string, { slug: string; name: string }> = {
  toiletries: { slug: "toiletries", name: "Toiletries" },
  hygiene: { slug: "hygiene", name: "Hygiene" },
  salt: { slug: "salt", name: "Salt" },
  "aci salt": { slug: "salt", name: "Salt" },
};
const businessOf = (n: string) => BIZ[n.trim().toLowerCase()] ?? null;
const brandOf = (n: string) => (n.trim().toLowerCase() === "savlon la" ? { name: "Savlon Liquid Antiseptic" } : null);
const SALT = { slug: "salt", name: "Salt" };
const HYG = { slug: "hygiene", name: "Hygiene" };

const P = (p: Partial<BillingParams> = {}): BillingParams => ({ fy: null, vendor: null, ...p });
const overview = (p: Partial<BillingParams> = {}, more: { bl?: Cell[][]; business?: BusinessScope } = {}) =>
  billingOverview({ bl: more.bl ?? BLINES, businessOf, brandOf, business: more.business ?? null, params: P(p) });
const vendors = (p: Partial<BillingParams> = {}, more: { bl?: Cell[][]; business?: BusinessScope } = {}) =>
  vendorStatement({ bl: more.bl ?? BLINES, businessOf, brandOf, business: more.business ?? null, params: P(p) });
const mnOf = (bdt: number) => bdt / 1e6;

// ---- Address parameters ----------------------------------------------------------------------------------------

describe("parseBillingParams", () => {
  it("keeps a start year, all, and a tidy vendor name", () => {
    expect(parseBillingParams({ fy: "2026", vendor: "  Alpha   Media " })).toEqual({ fy: 2026, vendor: "Alpha Media" });
    expect(parseBillingParams({ fy: "all" })).toEqual({ fy: "all", vendor: null });
    expect(parseBillingParams({ vendor: "x".repeat(120) }).vendor).toBe("x".repeat(120)); // positive control for the length cap
  });
  it("falls back on anything else", () => {
    expect(parseBillingParams({})).toEqual({ fy: null, vendor: null });
    for (const fy of ["All", "26", "02026", "2026-27", "FY 2026-27", "", "2026 "]) expect(parseBillingParams({ fy }).fy, fy).toBeNull();
    expect(parseBillingParams({ fy: ["2026"], vendor: ["Alpha Media"] })).toEqual({ fy: null, vendor: null });
    expect(parseBillingParams({ vendor: "x".repeat(121) }).vendor).toBeNull();
    expect(parseBillingParams({ vendor: "   " }).vendor).toBeNull();
  });
});

describe("billingHref", () => {
  it("writes fy, then the vendor, encoded", () => {
    expect(billingHref("/billing/vendors", { fy: 2026, vendor: "Alpha & Co" })).toBe("/billing/vendors?fy=2026&vendor=Alpha%20%26%20Co");
    expect(billingHref("/billing/overview", { fy: "all" })).toBe("/billing/overview?fy=all");
  });
});

// ---- FY ----------------------------------------------------------------------------------------------------------

describe("FY list", () => {
  it("a month's FY runs Jul to Jun", () => {
    expect(["2026-06", "2026-07", "2026-12", "2027-01", "2027-06"].map(fyOfMonth)).toEqual([2025, 2026, 2026, 2026, 2026]);
  });
  it("is every FY in the lines, newest first, Jul to Jun", () => {
    expect(billingFys(BLINES)).toEqual([2026, 2025]);
    expect(billingFys([L({ month: "2027-06" }), L({ month: "2027-07" }), L({ month: null })])).toEqual([2027, 2026]);
    expect(billingFys([])).toEqual([]);
  });
  it("labels All years and each FY", () => {
    expect(fyLabel("all")).toBe("All years");
    expect(fyLabel(2026)).toBe("FY 2026-27");
    expect(fyOptions([2026, 2025])).toEqual([
      { value: "all", label: "All years" },
      { value: "2026", label: "FY 2026-27" },
      { value: "2025", label: "FY 2025-26" },
    ]);
  });
  it("defaults to the newest FY; an unknown FY falls back to it; all is All years", () => {
    expect(overview().fy).toBe(2026);
    expect(overview({ fy: 2019 }).fy).toBe(2026);
    expect(overview({ fy: 2025 }).fy).toBe(2025);
    expect(overview({ fy: "all" }).fy).toBe("all");
    expect(overview({ fy: "all" }).fyLabel).toBe("All years");
    expect(overview().fyLabel).toBe("FY 2026-27");
    expect(overview({}, { bl: [L({ month: null })] }).fy).toBe("all"); // no readable month: only All years exists
  });
  it("leaves a line with an unreadable month out of every FY, in All years only", () => {
    expect(overview({ fy: "all" }).cards.po).toBe(mnOf(7_400_000));
    expect(overview({ fy: 2026 }).cards.po).toBe(mnOf(6_500_000));
    expect(overview({ fy: 2025 }).cards.po).toBe(mnOf(800_000));
  });
});

// ---- 5.1 -----------------------------------------------------------------------------------------------------------

describe("billingOverview: cards", () => {
  it("adds the de-duplicated lines: PO value, Billed, Unbilled, ASF and VAT", () => {
    const v = overview();
    expect(v.cards).toEqual({
      po: mnOf(6_500_000), billed: mnOf(4_100_000), unbilled: mnOf(2_300_000), asf: mnOf(150_000), vat: mnOf(525_000),
      pos: 3, invoices: 3, openLines: 2, billedPct: 63,
    });
    expect(v.empty).toBe(false);
  });
  it("counts distinct POs, distinct PO and invoice pairs, and open statement lines", () => {
    const v = overview({}, { bl: [L({ po: "P1", inv: "I1" }), L({ po: "P1", inv: "I2", unbilled: 5 }), L({ po: "P1", inv: "I2", unbilled: 5 }), L({ po: "P2", inv: "I1", unbilled: -3 })] });
    // P1 / I2's two lines are one statement line.
    expect([v.cards.pos, v.cards.invoices, v.cards.openLines]).toEqual([2, 3, 1]);
  });
  it("open lines are statement lines as 5.2 merges them: per vendor, PO, invoice and month, whose unbilled shows as a whole taka", () => {
    const bl = [
      L({ po: "P1", inv: "I1", unbilled: 5 }),
      L({ po: "P1", inv: "I1", unbilled: 5 }), // same statement line
      L({ po: "P1", inv: "I1", month: "2026-09", monthText: "Sep'26", unbilled: 5 }), // another month: another line
      L({ vendor: "Beta Ads", po: "P1", inv: "I1", unbilled: 5 }), // another vendor: another line
      L({ po: "P3", inv: "I3", unbilled: 5 }), L({ po: "P3", inv: "I3", unbilled: -5 }), // merged to 0: not open
    ];
    const v = overview({}, { bl });
    expect(v.cards.openLines).toBe(3);
    const w = vendors({}, { bl });
    const byVendor = w.vendors.map((x) => vendors({ vendor: x.name }, { bl }).cards!.openLines);
    expect(byVendor.reduce((a, b) => a + b, 0)).toBe(3);
  });
  it("a line is open when its unbilled shows as a whole taka, the rule that shows the dash in the 5.2 Unbilled column", () => {
    const bl = [L({ po: "P1", inv: "I1", unbilled: 0.3 }), L({ po: "P2", inv: "I2", unbilled: 0.6 })];
    expect(overview({}, { bl }).cards.openLines).toBe(1);
    expect(vendors({}, { bl }).cards!.openLines).toBe(1);
    // The same rule as the dash: 0.3 shows "–", 0.6 shows 1.
    expect(vendors({}, { bl }).statement!.lines.map((l) => statementCell(l.unbilled, true))).toEqual(["–", "1"]);
  });
  it("leaves blank POs out of both the PO count and the invoice count", () => {
    const v = overview({}, { bl: [L({ po: "", inv: "I9" }), L({ po: "", inv: "I8" }), L({ po: "P1", inv: "I1" })] });
    expect([v.cards.pos, v.cards.invoices]).toEqual([1, 1]);
    // Positive control: a second named PO is counted in both.
    const w = overview({}, { bl: [L({ po: "", inv: "I9" }), L({ po: "P2", inv: "I9" }), L({ po: "P1", inv: "I1" })] });
    expect([w.cards.pos, w.cards.invoices]).toEqual([2, 2]);
  });
  it("gives no Billed % when there is no PO value", () => {
    expect(overview({}, { bl: [L({ billed: 10 })] }).cards.billedPct).toBeNull();
  });
  it("prints the cards as the spec words them", () => {
    expect(overviewCards(overview())).toEqual([
      { key: "po", label: "PO value", mn: mnOf(6_500_000), note: "3 POs · 3 invoices" },
      { key: "billed", label: "Billed", mn: mnOf(4_100_000), note: "63% of PO value" },
      { key: "unbilled", label: "Unbilled balance", mn: mnOf(2_300_000), note: "2 lines still open" },
      { key: "asf", label: "ASF + VAT on bills", mn: mnOf(675_000), note: "ASF 0.15 · VAT 0.53" },
    ]);
    expect(overviewCards(overview({}, { bl: [L({ billed: 10 })] }))[1].note).toBe("– of PO value");
    expect(overviewCards(overview({}, { bl: [L({ unbilled: 10 })] }))[0].note).toBe("1 PO · 1 invoice");
    expect(overviewCards(overview({}, { bl: [L({ unbilled: 10 })] }))[2].note).toBe("1 line still open");
  });
});

describe("billingOverview: Business filter", () => {
  it("keeps only lines whose business the catalog places in the chosen business", () => {
    const v = overview({ fy: "all" }, { business: SALT });
    expect(v.cards.po).toBe(mnOf(800_000)); // "ACI Salt" is Salt on the list
    expect(v.byBusiness.map((b) => b.name)).toEqual(["Salt"]);
  });
  it("shows zeros and empty tables when nothing matches", () => {
    const v = overview({ fy: 2025 }, { business: HYG });
    expect(v.empty).toBe(true);
    expect(v.cards).toEqual({ po: 0, billed: 0, unbilled: 0, asf: 0, vat: 0, pos: 0, invoices: 0, openLines: 0, billedPct: null });
    expect([v.byMedia, v.byBusiness, v.unbilledByMedia]).toEqual([[], [], []]);
    expect(v.chart.columns.every((c) => c.po === 0 && c.billed === 0 && c.unbilled === 0)).toBe(true);
  });
});

describe("billing: a set of businesses (a person limited to some)", () => {
  const MINE: BusinessScope = { slugs: ["salt", "hygiene"], name: "Your businesses" };
  it("overview keeps only lines in the set; a line whose business is not on the list is hidden", () => {
    const v = overview({ fy: "all" }, { business: MINE });
    expect(v.cards.po).toBe(mnOf(800_000 + 2_000_000));
    expect(v.byBusiness.map((b) => b.name).sort()).toEqual(["Hygiene", "Salt"]); // never Toiletries, never "Foods" (unknown)
    expect(overview({ fy: "all" }, { business: { slugs: ["salt"], name: "Your businesses" } }).byBusiness.map((b) => b.name)).toEqual(["Salt"]);
  });
  it("vendor statement: only the set's lines and vendors", () => {
    const v = vendors({ fy: "all" }, { business: { slugs: ["salt"], name: "Your businesses" } });
    expect(v.vendors.map((x) => x.name)).toEqual(["Beta Ads"]);
    expect(v.statement!.lines.map((l) => l.business)).toEqual(["Salt"]);
  });
  it("only an unknown business's lines: nothing shows", () => {
    const v = overview({ fy: "all" }, { bl: [L({ biz: "Foods", poAmt: 5 })], business: MINE });
    expect(v.empty).toBe(true);
    expect(v.cards.po).toBe(0);
  });
});

describe("billingOverview: charts", () => {
  it("one FY: Jul to the last month with lines, PO value with its billed and unbilled parts; no month after it", () => {
    const v = overview();
    expect(v.chart.title).toBe("Billed vs unbilled by month · FY 2026-27");
    expect(v.chart.columns).toEqual([
      { label: "Jul'26", lines: 1, po: mnOf(2_000_000), billed: mnOf(2_000_000), unbilled: 0, total: mnOf(2_000_000), poNote: "PO value 2.00 BDT Mn" },
      { label: "Aug'26", lines: 2, po: mnOf(1_500_000), billed: mnOf(1_100_000), unbilled: mnOf(400_000), total: mnOf(1_500_000), poNote: "PO value 1.50 BDT Mn" },
      { label: "Sep'26", lines: 1, po: mnOf(3_000_000), billed: mnOf(1_000_000), unbilled: mnOf(1_900_000), total: mnOf(2_900_000), poNote: "PO value 3.00 BDT Mn" },
    ]);
  });
  it("one FY: an earlier month without lines stays, and its tooltip and screen-reader text say No lines", () => {
    const v = overview({ fy: 2025 });
    expect(v.chart.columns.map((c) => [c.label, c.lines])).toEqual([["Jul'25", 0], ["Aug'25", 0], ["Sep'25", 0], ["Oct'25", 0], ["Nov'25", 0], ["Dec'25", 1]]);
    expect(chartColumnText(v.chart.columns[0])).toBe("Jul'25 · No lines");
    expect(chartColumnText(v.chart.columns[5])).toBe("Dec'25 · Billed 0.80 · Unbilled 0.00 · Total 0.80 BDT Mn · PO value 0.80 BDT Mn");
    const gap = overview({}, { bl: BLINES.filter((l) => l[BL.MONTH] !== "2026-08") }).chart.columns;
    expect(gap.map((c) => [c.label, c.lines])).toEqual([["Jul'26", 1], ["Aug'26", 0], ["Sep'26", 1]]);
    expect(chartColumnText(gap[1])).toBe("Aug'26 · No lines");
  });
  it("stacks his Billed and Unbilled cells: the label above is their sum, not the PO value, which goes in the note", () => {
    // Sep'26: his Unbilled cell (1,900,000) is not PO minus Bill (2,000,000), so the column is 2.9, the PO value 3.0.
    const sep = overview().chart.columns[2];
    expect(sep.total).toBe(mnOf(2_900_000));
    expect(sep.total).not.toBe(sep.po);
    expect(sep.poNote).toBe("PO value 3.00 BDT Mn");
  });
  it("All years: one column per FY in the data, oldest first; a line without a month is left out of the chart only", () => {
    const v = overview({ fy: "all" });
    expect(v.chart.title).toBe("Billed vs unbilled by financial year");
    expect(v.chart.columns).toEqual([
      { label: "FY 2025-26", lines: 1, po: mnOf(800_000), billed: mnOf(800_000), unbilled: 0, total: mnOf(800_000), poNote: "PO value 0.80 BDT Mn" },
      { label: "FY 2026-27", lines: 4, po: mnOf(6_500_000), billed: mnOf(4_100_000), unbilled: mnOf(2_300_000), total: mnOf(6_400_000), poNote: "PO value 6.50 BDT Mn" },
    ]);
    expect(v.cards.unbilled).toBe(mnOf(2_400_000)); // Gamma's 100,000 is in the card
  });
  it("unbilled balance by media: only media with unbilled above 0, largest first, with its billed", () => {
    expect(overview().unbilledByMedia).toEqual([
      { name: "Print", unbilled: mnOf(1_900_000), billed: mnOf(1_000_000) },
      { name: "TV", unbilled: mnOf(400_000), billed: mnOf(1_100_000) },
    ]);
  });
  it("chart titles", () => {
    expect(overviewChartTitle("all")).toBe("Billed vs unbilled by financial year");
    expect(overviewChartTitle(2025)).toBe("Billed vs unbilled by month · FY 2025-26");
  });
});

describe("billingOverview: tables use the one PO value definition", () => {
  it("by media: PO value is the sum of the PO amounts, not billed plus unbilled", () => {
    expect(overview().byMedia).toEqual([
      { name: "Print", po: mnOf(3_000_000), billed: mnOf(1_000_000), unbilled: mnOf(1_900_000), pct: 33 },
      { name: "Digital", po: mnOf(2_000_000), billed: mnOf(2_000_000), unbilled: 0, pct: 100 },
      { name: "TV", po: mnOf(1_500_000), billed: mnOf(1_100_000), unbilled: mnOf(400_000), pct: 73 },
    ]);
  });
  it("by business: the catalog name, or the file's own name when the business is not on the list", () => {
    expect(overview().byBusiness).toEqual([
      { name: "Foods", po: mnOf(3_000_000), billed: mnOf(1_000_000), unbilled: mnOf(1_900_000), pct: 33 },
      { name: "Hygiene", po: mnOf(2_000_000), billed: mnOf(2_000_000), unbilled: 0, pct: 100 },
      { name: "Toiletries", po: mnOf(1_500_000), billed: mnOf(1_100_000), unbilled: mnOf(400_000), pct: 73 },
    ]);
    const v = overview({ fy: "all" });
    expect(v.byBusiness.find((b) => b.name === "Salt")!.po).toBe(mnOf(800_000));
  });
  it("cards and tables add to the same PO value", () => {
    for (const fy of ["all", 2026, 2025] as const) {
      const v = overview({ fy });
      const add = (xs: { po: number }[]) => Math.round(xs.reduce((t, x) => t + x.po, 0) * 1e6);
      expect(add(v.byMedia), String(fy)).toBe(Math.round(v.cards.po * 1e6));
      expect(add(v.byBusiness), String(fy)).toBe(Math.round(v.cards.po * 1e6));
    }
  });
  it("a group with no PO value has no Billed %", () => {
    expect(overview({}, { bl: [L({ billed: 5 })] }).byMedia[0].pct).toBeNull();
  });
});

describe("5.1 copy", () => {
  it("is as the spec words it", () => {
    expect(BILLING_NOTE).toBe("One bill covering several brands is split equally across them, and one PO billed through several invoices counts its PO value once.");
    expect(NO_UNBILLED).toBe("No unbilled balance.");
    expect(TABLE_EMPTY).toBe("No billing lines for these filters.");
    expect(VENDOR_EMPTY).toBe("No vendor activity for these filters.");
  });
});

// ---- 5.2 -----------------------------------------------------------------------------------------------------------

describe("vendorStatement: vendor list", () => {
  it("lists the vendors in view, largest PO value first, with lines as distinct PO and invoice pairs", () => {
    expect(vendors().vendors).toEqual([
      { name: "Alpha Media", lines: 2, po: mnOf(3_500_000), billed: mnOf(3_100_000), unbilled: mnOf(400_000), pct: 89 },
      { name: "Beta Ads", lines: 1, po: mnOf(3_000_000), billed: mnOf(1_000_000), unbilled: mnOf(1_900_000), pct: 33 },
    ]);
  });
  it("orders by PO value, not by billed plus unbilled; equal PO values go by name with a fixed English collator", () => {
    const bl = [
      L({ vendor: "Zeta", po: "Z", inv: "Z", poAmt: 2_000_000 }),
      // Largest billed plus unbilled (3.0) but a PO value of only 1.0: it must not come first.
      L({ vendor: "Yankee", po: "Y", inv: "Y", poAmt: 1_000_000, billed: 1_500_000, unbilled: 1_500_000 }),
      L({ vendor: "beta", po: "B", inv: "B", poAmt: 1_000_000 }),
      L({ vendor: "Alpha", po: "A", inv: "A", poAmt: 1_000_000 }),
    ];
    // By code point "Yankee" would come before "beta"; the collator reads them as a person does.
    expect(vendors({}, { bl }).vendors.map((v) => v.name)).toEqual(["Zeta", "Alpha", "beta", "Yankee"]);
  });
  it("defaults to the largest vendor; a vendor in view is kept; one not in view falls back to the largest", () => {
    expect(vendors().vendor).toBe("Alpha Media");
    expect(vendors({ vendor: "Beta Ads" }).vendor).toBe("Beta Ads");
    expect(vendors({ vendor: "Gamma" }).vendor).toBe("Alpha Media"); // Gamma has no FY 2026-27 lines
    expect(vendors({ vendor: "Gamma", fy: "all" }).vendor).toBe("Gamma");
    expect(vendors({ vendor: "beta ads" }).vendor).toBe("Alpha Media");
  });
  it("ranks the vendor and gives its share of all POs in view", () => {
    expect(vendors().cards).toMatchObject({ rank: 1, of: 2, share: 54 });
    expect(vendors({ vendor: "Beta Ads" }).cards).toMatchObject({ rank: 2, of: 2, share: 46 });
  });
  it("is empty when nothing matches, and the vendor list is empty too", () => {
    const v = vendors({ fy: 2025 }, { business: HYG });
    expect(v).toMatchObject({ empty: true, vendor: null, cards: null, statement: null, vendors: [] });
  });
});

describe("vendorStatement: statement", () => {
  it("one line per PO, invoice and month, merged, sorted by month, with a running unbilled balance and totals", () => {
    const v = vendors();
    expect(v.statement!.title).toBe("Alpha Media · statement · FY 2026-27");
    expect(v.statement!.lines).toEqual([
      { month: "Jul'26", po: "P2", invoice: "I2", business: "Hygiene", brands: "Freedom", media: "Digital", poAmount: 2_000_000, billed: 2_000_000, unbilled: 0, asf: 100_000, vat: 300_000, running: 0 },
      { month: "Aug'26", po: "P1", invoice: "I1", business: "Toiletries", brands: "Savlon Liquid Antiseptic, Savlon Soap", media: "TVC", poAmount: 1_500_000, billed: 1_100_000, unbilled: 400_000, asf: 50_000, vat: 75_000, running: 400_000 },
    ]);
    expect(v.statement!.total).toEqual({ poAmount: 3_500_000, billed: 3_100_000, unbilled: 400_000, asf: 150_000, vat: 375_000 });
    expect(v.cards).toEqual({ po: mnOf(3_500_000), billed: mnOf(3_100_000), unbilled: mnOf(400_000), billedPct: 89, lines: 2, openLines: 1, share: 54, rank: 1, of: 2 });
  });
  it("All years leaves the FY out of the title; an unreadable month shows his text, last", () => {
    const v = vendors({ fy: "all", vendor: "Gamma" });
    expect(v.statement!.title).toBe("Gamma · statement");
    expect(v.statement!.lines.map((l) => l.month)).toEqual(["Sometime"]);
    const w = vendors({ fy: "all" }, { bl: [L({ month: null, monthText: "", po: "A", unbilled: 1 }), L({ month: "2026-07", po: "B", unbilled: 2 })] });
    expect(w.statement!.lines.map((l) => [l.month, l.po, l.running])).toEqual([["Jul'26", "B", 2], ["–", "A", 3]]);
  });
  it("sorts by month, then invoice number as a person reads it, and runs the balance in that order", () => {
    const bl = [
      L({ month: "2026-09", inv: "INV-10", po: "P9", unbilled: 10 }),
      L({ month: "2026-08", inv: "INV-2", po: "P8", unbilled: 1 }),
      L({ month: "2026-09", inv: "INV-9", po: "P9", unbilled: 100 }),
    ];
    expect(vendors({}, { bl }).statement!.lines.map((l) => [l.month, l.invoice, l.running])).toEqual([
      ["Aug'26", "INV-2", 1], ["Sep'26", "INV-9", 101], ["Sep'26", "INV-10", 111],
    ]);
  });
  it("shows up to three brands and +N for the rest; businesses joined; media from the first row", () => {
    const bl = ["B1", "B2", "B2", "B3", "B4", "B5"].map((brand, i) => L({ brand, biz: i < 3 ? "Toiletries" : "Hygiene", mediaRaw: i ? "Print" : "TVC", billed: 1 }));
    const line = vendors({}, { bl }).statement!.lines[0];
    expect(line).toMatchObject({ brands: "B1, B2, B3 +2", business: "Toiletries, Hygiene", media: "TVC", billed: 6 });
    expect(vendors({}, { bl: bl.slice(0, 4) }).statement!.lines[0].brands).toBe("B1, B2, B3");
  });
  it("leaves a blank business out of a line's business list when a named one is there", () => {
    const line = (bl: Cell[][]) => vendors({}, { bl }).statement!.lines[0].business;
    expect(line([L({ biz: "Toiletries", brand: "A" }), L({ biz: "", brand: "B" })])).toBe("Toiletries");
    expect(line([L({ biz: "", brand: "A" }), L({ biz: "Hygiene", brand: "B" }), L({ biz: "Toiletries", brand: "C" })])).toBe("Hygiene, Toiletries");
    expect(line([L({ biz: "", brand: "A" }), L({ biz: "  ", brand: "B" })])).toBe("–");
    // The By business table still shows the blank business as its own "–" row.
    expect(overview({}, { bl: [L({ biz: "", poAmt: 5 })] }).byBusiness.map((b) => b.name)).toEqual(["–"]);
  });
  it("counts the PO value card's lines as distinct PO and invoice pairs, and open lines as statement lines", () => {
    // P1 / I1 spans two months: two statement lines, one PO / invoice pair.
    const bl = [
      L({ po: "P1", inv: "I1", month: "2026-08", unbilled: 5 }),
      L({ po: "P1", inv: "I1", month: "2026-09", monthText: "Sep'26", unbilled: 7 }),
      L({ po: "P2", inv: "I2", month: "2026-08" }),
      L({ po: "", inv: "I3", month: "2026-08" }),
    ];
    const v = vendors({}, { bl });
    expect(v.statement!.lines.length).toBe(4);
    expect(v.cards).toMatchObject({ lines: 2, openLines: 2 });
    expect(v.vendors[0].lines).toBe(2); // the All vendors Lines column counts the same way
    expect(vendorCards(v.cards!)[0].note).toBe("2 PO / invoice lines");
  });
  it("prints the cards and statement cells as the spec words them", () => {
    expect(vendorCards(vendors().cards!)).toEqual([
      { key: "po", label: "PO value", mn: mnOf(3_500_000), note: "2 PO / invoice lines" },
      { key: "billed", label: "Billed", mn: mnOf(3_100_000), note: "89% of PO value" },
      { key: "unbilled", label: "Unbilled balance", mn: mnOf(400_000), note: "1 line open" },
      { key: "share", label: "Share of all POs", text: "54%", note: "rank 1 of 2 vendors" },
    ]);
    expect(statementCell(1_234_567.4)).toBe("1,234,567");
    expect(statementCell(0)).toBe("0");
    expect(statementCell(0, true)).toBe("–");
    expect(statementCell(-0.4, true)).toBe("–");
    expect(statementCell(-1500, true)).toBe("-1,500");
  });
});

// ---- His real file -------------------------------------------------------------------------------------------------

const FILE = "Dashboard_Media_Final_Fixed_26th_October_2026.xlsx";

/**
 * PO value, Billed, Unbilled, ASF and VAT straight from his Master sheet cells, with the upload de-duplication rule
 * written out again from the reader's documentation (src/lib/ingest/readers/billing.ts and content spec 6.1):
 *  - Rows with a blank vendor cell are skipped (reader line 33, `if (v[1] == null || !xstr(v[1])) continue`).
 *  - Split bill (reader lines 39 to 52): rows with the same PO number and invoice number (raw cells) whose PO amount
 *    (incl. VAT), bill amount and unbilled amount all agree are one bill split over brands; each row takes an equal
 *    share of every amount, unrounded, so the shares add back to his cell.
 *  - Multi-invoice PO (reader lines 54 to 75): for a PO (trimmed, not blank) with 2 or more invoices (trimmed) whose
 *    per-invoice PO amounts round to the same value P: when P > 0 and all its bills B are at most 102% of P, the
 *    unbilled U = max(P - B, 0) is shared over its rows by bill (equally when B is 0), and each row's PO amount becomes
 *    its bill plus its share.
 * Columns are found by his row-1 headings, not by the reader's indexes.
 */
function hisSums() {
  const ws = openWorkbook(new Uint8Array(clientFile(FILE))).sheet("Master")!;
  const head = (name: string) => {
    for (let c = 1; c <= 22; c++) if (String(ws.v(1, c) ?? "").trim() === name) return c;
    throw new Error(`no heading ${name}`);
  };
  const C = {
    vendor: head("Media/ Vendor"), po: head("PO Number"), poAmt: head("PO Amount (incl. VAT)"), inv: head("Invoice No"),
    bill: head("Bill Amount"), asf: head("ASF"), vat: head("VAT"), unbilled: head("Unbilled Amount"), month: head("Month"),
  };
  const raw = (r: number, c: number) => { const cl = ws.cell(r, c); return cl.date ? cl.date.toISOString().slice(0, 10) : cl.v; };
  const num = (v: unknown) => { const k = typeof v === "number" ? v : parseFloat(String(v)); return isFinite(k) ? k : 0; };
  const text = (v: unknown) => (v == null ? "" : String(v).trim());

  type Row = { key: string; vendor: string; po: string; inv: string; month: string; poAmt: number; bill: number; unbilled: number; asf: number; vat: number };
  const rows: Row[] = [];
  for (let r = 2; r <= ws.maxRow; r++) {
    if (!text(ws.v(r, C.vendor))) continue;
    rows.push({
      key: `${raw(r, C.po)}|${raw(r, C.inv)}`, vendor: text(ws.v(r, C.vendor)), po: text(raw(r, C.po)), inv: text(raw(r, C.inv)), month: text(raw(r, C.month)),
      poAmt: num(ws.v(r, C.poAmt)), bill: num(ws.v(r, C.bill)), unbilled: num(ws.v(r, C.unbilled)), asf: num(ws.v(r, C.asf)), vat: num(ws.v(r, C.vat)),
    });
  }
  // Split bills: equal shares, unrounded.
  const byKey = new Map<string, Row[]>();
  for (const r of rows) byKey.set(r.key, [...(byKey.get(r.key) ?? []), r]);
  const lines: Row[] = [];
  for (const g of byKey.values()) {
    const same = g.length > 1 && g.every((r) => r.poAmt === g[0].poAmt && r.bill === g[0].bill && r.unbilled === g[0].unbilled);
    const k = same ? 1 / g.length : 1;
    for (const r of g) lines.push({ ...r, poAmt: r.poAmt * k, bill: r.bill * k, unbilled: r.unbilled * k, asf: r.asf * k, vat: r.vat * k });
  }
  // Multi-invoice POs: PO value counted once, unbilled = PO value minus all its bills.
  const byPo = new Map<string, Map<string, Row[]>>();
  for (const r of lines) {
    if (!byPo.has(r.po)) byPo.set(r.po, new Map());
    const m = byPo.get(r.po)!;
    m.set(r.inv, [...(m.get(r.inv) ?? []), r]);
  }
  let spreadPos = 0;
  for (const [po, invs] of byPo) {
    if (!po || invs.size < 2) continue;
    const per = [...invs.values()].map((g) => g.reduce((t, r) => t + r.poAmt, 0));
    if (per.some((x) => Math.round(x) !== Math.round(per[0]))) continue;
    const all = [...invs.values()].flat(), P0 = per[0], B = all.reduce((t, r) => t + r.bill, 0);
    if (P0 <= 0 || B > P0 * 1.02) continue;
    const U = Math.max(P0 - B, 0);
    spreadPos++;
    for (const r of all) { const w = B ? r.bill / B : 1 / all.length; r.poAmt = r.bill + U * w; r.unbilled = U * w; }
  }
  const add = (f: (r: Row) => number) => lines.reduce((t, r) => t + f(r), 0);
  return { rows: rows.length, spreadPos, lines, po: add((r) => r.poAmt), billed: add((r) => r.bill), unbilled: add((r) => r.unbilled), asf: add((r) => r.asf), vat: add((r) => r.vat) };
}

describe.skipIf(!hasClientFiles)("billing builder with his real Dashboard Media Final file", () => {
  const bl = hasClientFiles ? readBilling(openWorkbook(new Uint8Array(clientFile(FILE)))).data.bl : [];
  const his = hasClientFiles ? hisSums() : null;

  it("runs on his file (positive control: his cells were read)", () => {
    expect(his!.rows).toBe(2956);
    expect(his!.spreadPos).toBeGreaterThan(0);
    expect(his!.po).toBeGreaterThan(1e9);
  });

  it("All years, no business: PO value, Billed, Unbilled, ASF and VAT equal the sums of his cells counted once", () => {
    const v = billingOverview({ bl, businessOf: () => null, brandOf: () => null, business: null, params: P({ fy: "all" }) });
    // The cards are BDT Mn kept to 6 decimals, so they hold his sums to the nearest taka (within half a taka).
    expect(v.cards.po).toBeCloseTo(his!.po / 1e6, 6);
    expect(v.cards.billed).toBeCloseTo(his!.billed / 1e6, 6);
    expect(v.cards.unbilled).toBeCloseTo(his!.unbilled / 1e6, 6);
    expect(v.cards.asf).toBeCloseTo(his!.asf / 1e6, 6);
    expect(v.cards.vat).toBeCloseTo(his!.vat / 1e6, 6);
    // The statement totals are BDT, unrounded: his plain sums to the cent.
    const all = vendorStatement({ bl, businessOf: () => null, brandOf: () => null, business: null, params: P({ fy: "all" }) }).vendors
      .map((x) => vendorStatement({ bl, businessOf: () => null, brandOf: () => null, business: null, params: P({ fy: "all", vendor: x.name }) }).statement!.total);
    const add = (k: "poAmount" | "billed" | "unbilled" | "asf" | "vat") => all.reduce((t, s) => t + s[k], 0);
    expect(add("poAmount")).toBeCloseTo(his!.po, 2);
    expect(add("billed")).toBeCloseTo(his!.billed, 2);
    expect(add("unbilled")).toBeCloseTo(his!.unbilled, 2);
    expect(add("asf")).toBeCloseTo(his!.asf, 2);
    expect(add("vat")).toBeCloseTo(his!.vat, 2);
    // His sheet disagrees with itself: on 183 de-duplicated lines PO amount minus Bill amount is not the Unbilled
    // Amount cell (e.g. PO 2204002237 / T-01268: 1,723,134 - 1,714,360 = 8,774, the cell says 8,775; PO 2202002375 / D339
    // is billed above its PO and the cell is negative). All years: PO value - Billed = 146,927,949 BDT, the Unbilled
    // cells add to 147,349,922 BDT. We follow the de-duplicated lines: Unbilled is the sum of his Unbilled cells.
    expect(Math.abs(his!.po - his!.billed - his!.unbilled)).toBeGreaterThan(1);
    // One PO value definition: the tables add to the card (each row kept to the nearest taka).
    expect(Math.abs(v.byMedia.reduce((t, r) => t + r.po, 0) * 1e6 - his!.po)).toBeLessThanOrEqual(0.5 * v.byMedia.length + 0.5);
    expect(Math.abs(v.byBusiness.reduce((t, r) => t + r.po, 0) * 1e6 - his!.po)).toBeLessThanOrEqual(0.5 * v.byBusiness.length + 0.5);
  });

  it("5.2 over All years: the vendors add to his PO value, and each statement's total is its vendor's PO value", () => {
    const base = { bl, businessOf: () => null, brandOf: () => null, business: null };
    const v = vendorStatement({ ...base, params: P({ fy: "all" }) });
    expect(v.vendors.length).toBe(35);
    // Each vendor's PO value is BDT Mn kept to the nearest taka.
    expect(Math.abs(v.vendors.reduce((t, r) => t + r.po, 0) * 1e6 - his!.po)).toBeLessThanOrEqual(0.5 * v.vendors.length);
    for (const name of v.vendors.slice(0, 3).map((x) => x.name)) {
      const s = vendorStatement({ ...base, params: P({ fy: "all", vendor: name }) });
      expect(s.vendor).toBe(name);
      expect(s.statement!.total.poAmount / 1e6).toBeCloseTo(s.cards!.po, 6); // the card is the total to the nearest taka
      expect(s.statement!.lines.at(-1)!.running).toBeCloseTo(s.statement!.total.unbilled, 2);
    }
  });

  it("5.2 Media Source Ltd: a bill split over brands shows his VAT cell once, and the VAT total is his cells counted once", () => {
    const base = { bl, businessOf: () => null, brandOf: () => null, business: null };
    const s = vendorStatement({ ...base, params: P({ fy: "all", vendor: "Media Source Ltd" }) });
    expect(s.vendor).toBe("Media Source Ltd");
    // His Master rows for PO 2308002655 / MS-10353 repeat VAT 457 on every brand row (sheet rows 426 and on).
    const ws = openWorkbook(new Uint8Array(clientFile(FILE))).sheet("Master")!;
    const col = (name: string) => { for (let c = 1; c <= 22; c++) if (String(ws.v(1, c) ?? "").trim() === name) return c; throw new Error(name); };
    const [cPo, cInv, cVat] = [col("PO Number"), col("Invoice No"), col("VAT")];
    const vats: number[] = [];
    for (let r = 2; r <= ws.maxRow; r++) if (String(ws.v(r, cPo)).trim() === "2308002655" && String(ws.v(r, cInv)).trim() === "MS-10353") vats.push(Number(ws.v(r, cVat)));
    expect(vats.length).toBeGreaterThan(1); // positive control: the bill is repeated on several rows
    expect(new Set(vats).size).toBe(1);
    const line = s.statement!.lines.find((l) => l.po === "2308002655" && l.invoice === "MS-10353")!;
    expect(statementCell(line.vat, true)).toBe(formatBdt(vats[0]));
    // The vendor's VAT total: his VAT cells, each split bill counted once (plain sums over his rows, no rounding).
    const hisVat = his!.lines.filter((r) => r.vendor === "Media Source Ltd").reduce((t, r) => t + r.vat, 0);
    expect(hisVat).toBeGreaterThan(0);
    expect(s.statement!.total.vat).toBeCloseTo(hisVat, 2);
    expect(statementCell(s.statement!.total.vat)).toBe(formatBdt(hisVat));
  });

  it("5.1 open lines over All years: his de-duplicated lines per vendor, PO, invoice and month whose unbilled shows as a whole taka", () => {
    const base = { bl, businessOf: () => null, brandOf: () => null, business: null };
    // Plain sums over his rows: merged per vendor, PO, invoice and month; open when Math.round(unbilled) > 0. His Month
    // cells spell one month more than one way ("Jun'23", "June'23"), so a single month is its first three letters and
    // year; any other spelling, such as a month range, is left raw and keys on its own text.
    const monthKey = (m: string) => { const x = m.toLowerCase().match(/^([a-z]{3})[a-z]*[^a-z0-9]*(\d{2,4})$/); return x ? `${x[1]}${x[2].slice(-2)}` : m; };
    const merged = new Map<string, number>();
    for (const r of his!.lines) { const k = `${r.vendor}|${r.po}|${r.inv}|${monthKey(r.month)}`; merged.set(k, (merged.get(k) ?? 0) + r.unbilled); }
    const sums = [...merged.values()];
    const open = sums.filter((u) => Math.round(u) > 0).length;
    // Positive control: some of his merged lines hold an unbilled above 0 that rounds to 0, so the rule matters here.
    expect(sums.filter((u) => u > 0 && Math.round(u) === 0).length).toBeGreaterThan(0);
    expect(billingOverview({ ...base, params: P({ fy: "all" }) }).cards.openLines).toBe(open);
  });

  it("5.1 open lines: the card counts statement lines, the same as the 5.2 lines open over every vendor", () => {
    const base = { bl, businessOf: () => null, brandOf: () => null, business: null };
    for (const fy of ["all", 2025] as const) {
      const all = vendorStatement({ ...base, params: P({ fy }) });
      const open = all.vendors.reduce((t, v) => t + vendorStatement({ ...base, params: P({ fy, vendor: v.name }) }).cards!.openLines, 0);
      expect(open, String(fy)).toBeGreaterThan(0);
      expect(billingOverview({ ...base, params: P({ fy }) }).cards.openLines, String(fy)).toBe(open);
    }
  });
});
