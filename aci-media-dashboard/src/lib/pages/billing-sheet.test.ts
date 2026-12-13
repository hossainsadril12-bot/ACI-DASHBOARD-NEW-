import { describe, expect, it } from "vitest";
import { readBilling, type BillingData } from "@/lib/ingest/readers/billing";
import { clientFile, hasClientFiles } from "@/lib/ingest/test-workbooks";
import { openWorkbook } from "@/lib/ingest/workbook";
import {
  RAW, SHEET_NOTE, SHEET_NUMBER_COLUMNS, SHEET_ROWS, SHEET_TOTALS_LABEL, billingSheet, parseSheetParams, sheetCaption, sheetCell, sheetHref, sheetMoreText,
  type SheetParams,
} from "./billing";
import type { BusinessScope } from "@/lib/business-scope";

// 5.3 Media Billing Data Sheet: his Master sheet as it is, 22 columns plus the reader's two hidden fields.

type Cell = BillingData["br"]["r"][number][number];
const HEADINGS = [
  "SL", "Media/ Vendor", "Business", "Brand", "Month", "Media", "PO Number", "PO Amount (W/H VAT)", "PO Amount (incl. VAT)", "Invoice No", "Bill Amount", "Net Bill",
  "ASF", "Remittance Tax", "ADD Cost", "VAT", "Unbilled Amount", "Chalan", "Bill qty", "Cheque No", "Remarks", "Location",
];

type RowSpec = Partial<Record<keyof typeof RAW, Cell>>;
/** One `br.r` row as the reader writes it: the 22 sheet cells, then his business group and the "YYYY-MM" month. */
function R(o: RowSpec): Cell[] {
  const row: Cell[] = Array(24).fill(null);
  const base: RowSpec = { SL: 1, VENDOR: "Alpha Media", BIZ: "Toiletries", BRAND: "Savlon Soap", MONTH_TEXT: "Aug'26", MEDIA: "TVC", PO: 2601000001, INVOICE: "I1", BIZ_GROUP: "Toiletries", MONTH: "2026-08" };
  for (const [k, v] of Object.entries({ ...base, ...o })) row[RAW[k as keyof typeof RAW]] = v ?? null;
  return row;
}

// Rows 1 to 4 are FY 2026-27, row 5 FY 2025-26; row 6's month can't be read.
const ROWS: Cell[][] = [
  R({ SL: 1, BRAND: "Savlon LA", PO_EX_VAT: 1000.5, PO_AMOUNT: 1150.25, BILLED: 1000, UNBILLED: 150.25, BILL_QTY: 1, REMARKS: "Provision pending", LOCATION: "Dhaka" }),
  R({ SL: 2, VENDOR: "Beta Ads", BIZ: "Hygiene", BRAND: "Freedom", MEDIA: "Digital", INVOICE: "D277", PO_AMOUNT: 2000, BILLED: 2000, UNBILLED: 0, ASF: 12.5, VAT: 300, BILL_QTY: 0.3549 }),
  R({ SL: 3, VENDOR: "Gamma", BIZ: "Foods", BRAND: "Mustard Oil", MEDIA: "Print", PO: "230200j2921", PO_AMOUNT: 500, UNBILLED: "-", NET_BILL: 1_234_567.891, LOCATION: "Sylhet road" }),
  R({ SL: 4, BIZ: "ACI Salt", BRAND: "ACI Pure Salt", MONTH: "2027-06", MONTH_TEXT: "June'27", PO_AMOUNT: 100, UNBILLED: 40, REMIT_TAX: 5, ADD_COST: 7, CHALAN: "KBD-1" }),
  R({ SL: 5, MONTH: "2025-12", MONTH_TEXT: "Dec'25", PO_AMOUNT: 800, BILLED: 800 }),
  R({ SL: 6, MONTH: null, MONTH_TEXT: "Sometime", PO_AMOUNT: 9, UNBILLED: 9 }),
];

const BIZ: Record<string, { slug: string; name: string }> = {
  toiletries: { slug: "toiletries", name: "Toiletries" },
  hygiene: { slug: "hygiene", name: "Hygiene" },
  "aci salt": { slug: "salt", name: "Salt" },
};
const businessOf = (n: string) => BIZ[n.trim().toLowerCase()] ?? null;
const brandOf = (n: string) => (n.trim().toLowerCase() === "savlon la" ? { name: "Savlon Liquid Antiseptic" } : null);
const P = (p: Partial<SheetParams> = {}): SheetParams => ({ fy: null, q: null, unbilled: false, all: false, ...p });
const sheet = (p: Partial<SheetParams> = {}, more: { r?: Cell[][]; business?: BusinessScope } = {}) =>
  billingSheet({ br: { h: HEADINGS, r: more.r ?? ROWS }, businessOf, brandOf, business: more.business ?? null, params: P(p) });
const sl = (v: { rows: string[][] }) => v.rows.map((r) => r[RAW.SL]);

describe("5.3 raw cells for the download", () => {
  it("raw holds the shown lines' cells unformatted, in step with rows (business and brand as shown)", () => {
    const v = sheet({ fy: 2026 });
    expect(v.raw).toHaveLength(v.rows.length);
    const r0 = v.raw[0];
    expect(r0).toHaveLength(22);
    expect(r0[RAW.PO_AMOUNT]).toBe(1150.25); // a number, not "1,150.25"
    expect(v.rows[0][RAW.PO_AMOUNT]).toBe("1,150.25");
    expect(r0[RAW.BIZ]).toBe("Toiletries");
    expect(r0[RAW.BRAND]).toBe("Savlon Liquid Antiseptic");
    expect(v.raw[2][RAW.UNBILLED]).toBe("-"); // his text in an amount column stays text
    expect(v.raw[1][RAW.BILL_QTY]).toBe(0.3549);
  });
  it("raw follows the same page cut as rows", () => {
    const many = Array.from({ length: 150 }, (_, i) => R({ SL: i + 1 }));
    expect(sheet({}, { r: many }).raw).toHaveLength(100);
    expect(sheet({ all: true }, { r: many }).raw).toHaveLength(150);
  });
});

describe("parseSheetParams", () => {
  it("keeps fy, a trimmed search of up to 100 characters, unbilled=1 and all=1", () => {
    expect(parseSheetParams({ fy: "2026", q: "  Savlon ", unbilled: "1", all: "1" })).toEqual({ fy: 2026, q: "Savlon", unbilled: true, all: true });
    expect(parseSheetParams({ fy: "all" })).toEqual({ fy: "all", q: null, unbilled: false, all: false });
    expect(parseSheetParams({ q: "x".repeat(100) }).q).toBe("x".repeat(100)); // positive control for the cap
  });
  it("falls back on anything else", () => {
    expect(parseSheetParams({})).toEqual({ fy: null, q: null, unbilled: false, all: false });
    expect(parseSheetParams({ q: "x".repeat(101) }).q).toBeNull();
    expect(parseSheetParams({ q: "   " }).q).toBeNull();
    expect(parseSheetParams({ q: ["Savlon"], unbilled: ["1"], all: ["1"], fy: ["2026"] })).toEqual({ fy: null, q: null, unbilled: false, all: false });
    for (const v of ["true", "0", "yes", ""]) expect(parseSheetParams({ unbilled: v, all: v }), v).toMatchObject({ unbilled: false, all: false });
  });
});

describe("sheetHref", () => {
  it("writes fy, then the set controls, encoded", () => {
    expect(sheetHref({ fy: 2026 })).toBe("/billing/sheet?fy=2026");
    expect(sheetHref({ fy: "all", q: "Alpha & Co", unbilled: true, all: true })).toBe("/billing/sheet?fy=all&q=Alpha%20%26%20Co&unbilled=1&all=1");
  });
});

describe("billingSheet: columns", () => {
  it("are his 22 headings in his order, with the number, percent and wrapping columns marked", () => {
    const v = sheet();
    expect(v.columns.map((c) => c.heading)).toEqual(HEADINGS);
    expect(v.columns.filter((c) => c.kind === "number").map((c) => c.heading)).toEqual([
      "PO Amount (W/H VAT)", "PO Amount (incl. VAT)", "Bill Amount", "Net Bill", "ASF", "Remittance Tax", "ADD Cost", "VAT", "Unbilled Amount",
    ]);
    expect(v.columns.filter((c) => c.kind === "percent").map((c) => c.heading)).toEqual(["Bill qty"]);
    expect(v.columns.filter((c) => c.kind === "wrap").map((c) => c.heading)).toEqual(["Remarks", "Location"]);
    expect(SHEET_NUMBER_COLUMNS).toEqual([7, 8, 10, 11, 12, 13, 14, 15, 16]);
  });
  it("follow the file's own heading text", () => {
    const h = [...HEADINGS]; h[1] = "Vendor name";
    expect(billingSheet({ br: { h, r: ROWS }, businessOf, brandOf, business: null, params: P() }).columns[1].heading).toBe("Vendor name");
  });
});

describe("billingSheet: rows in view", () => {
  it("defaults to the newest FY, by the line's hidden month, in the sheet's order", () => {
    const v = sheet();
    expect(v.fy).toBe(2026);
    expect(v.fyLabel).toBe("FY 2026-27");
    expect(v.fyOptions.map((o) => o.value)).toEqual(["all", "2026", "2025"]);
    expect(sl(v)).toEqual(["1", "2", "3", "4"]);
    expect(sl(sheet({ fy: 2025 }))).toEqual(["5"]);
    expect(sl(sheet({ fy: 2019 }))).toEqual(["1", "2", "3", "4"]); // unknown FY falls back
  });
  it("All years keeps a line whose month can't be read", () => {
    expect(sl(sheet({ fy: "all" }))).toEqual(["1", "2", "3", "4", "5", "6"]);
  });
  it("the Business filter keeps only lines the catalog places in that business", () => {
    expect(sl(sheet({ fy: "all" }, { business: { slug: "salt", name: "Salt" } }))).toEqual(["4"]);
    expect(sl(sheet({ fy: "all" }, { business: { slug: "hygiene", name: "Hygiene" } }))).toEqual(["2"]);
  });
  it("a set of businesses keeps only its lines; a line whose business is not on the list is hidden", () => {
    expect(sl(sheet({ fy: "all" }, { business: { slugs: ["salt"], name: "Your businesses" } }))).toEqual(["4"]);
    expect(sl(sheet({ fy: "all" }, { business: { slugs: ["salt", "hygiene"], name: "Your businesses" } }))).toEqual(["2", "4"]); // never 3 (Foods, unknown)
    expect(sl(sheet({ fy: "all" }, { r: [R({ SL: 9, BIZ: "Foods" })], business: { slugs: ["salt"], name: "Your businesses" } }))).toEqual([]);
  });
  it("the unbilled filter keeps lines whose Unbilled Amount is a number above 0", () => {
    expect(sl(sheet({ unbilled: true }))).toEqual(["1", "4"]); // row 2 is 0, row 3 is his "-" text
  });
  it("searches vendor, brand (his text or the official name), media, PO, invoice, remarks and location, as plain text in any case", () => {
    const q = (s: string) => sl(sheet({ fy: "all", q: s }));
    expect(q("beta ads")).toEqual(["2"]);
    expect(q("SAVLON LA")).toEqual(["1"]);
    expect(q("liquid antiseptic")).toEqual(["1"]);
    expect(q("print")).toEqual(["3"]);
    expect(q("j2921")).toEqual(["3"]);
    expect(q("2601000001")).toEqual(["1", "2", "4", "5", "6"]); // a numeric PO cell
    expect(q("d277")).toEqual(["2"]);
    expect(q("provision")).toEqual(["1"]);
    expect(q("sylhet")).toEqual(["3"]);
    expect(q(".*")).toEqual([]); // never a regex
    expect(q("Dec'25")).toEqual([]); // the Month column is not searched
    expect(q("hygiene")).toEqual([]); // nor Business
  });
  it("search and unbilled work together with the FY and Business filters", () => {
    expect(sl(sheet({ q: "alpha", unbilled: true }))).toEqual(["1", "4"]);
    expect(sl(sheet({ q: "alpha", unbilled: true }, { business: { slug: "salt", name: "Salt" } }))).toEqual(["4"]);
  });
});

describe("billingSheet: cells", () => {
  it("shows number columns with grouping and up to 2 decimals, Bill qty as a 1-decimal percent, empty cells blank", () => {
    const [r1, r2, r3] = sheet().rows;
    expect(r1[RAW.PO_EX_VAT]).toBe("1,000.5");
    expect(r1[RAW.PO_AMOUNT]).toBe("1,150.25");
    expect(r3[RAW.NET_BILL]).toBe("1,234,567.89");
    expect(r1[RAW.BILL_QTY]).toBe("100.0%");
    expect(r2[RAW.BILL_QTY]).toBe("35.5%");
    expect(r3[RAW.BILL_QTY]).toBe("");
    expect(r3[RAW.UNBILLED]).toBe("-"); // his text stays as it is
    expect(r1[RAW.ASF]).toBe("");
    expect(r2[RAW.UNBILLED]).toBe("0");
  });
  it("shows the official brand name, the catalog business name, and other cells as his text", () => {
    const v = sheet();
    expect(v.rows[0][RAW.BRAND]).toBe("Savlon Liquid Antiseptic");
    expect(v.rows[3][RAW.BIZ]).toBe("Salt");
    expect(v.rows[2][RAW.BIZ]).toBe("Foods");
    expect(v.rows[0][RAW.PO]).toBe("2601000001"); // a PO number is not grouped
    expect(v.rows[0][RAW.MONTH_TEXT]).toBe("Aug'26");
    expect(v.rows[0]).toHaveLength(22); // the hidden fields are not shown
  });
  it("sheetCell", () => {
    expect(sheetCell(-0.001, "number")).toBe("0");
    expect(sheetCell(-1500.5, "number")).toBe("-1,500.5");
    expect(sheetCell(0.12345, "percent")).toBe("12.3%");
    expect(sheetCell("n/a", "percent")).toBe("n/a");
    expect(sheetCell(12345, "text")).toBe("12345");
    expect(sheetCell(null, "number")).toBe("");
  });
});

describe("billingSheet: totals and paging", () => {
  it("adds every line in view, the sheet as it is, under the 9 number columns only", () => {
    const v = sheet();
    const t = v.totals;
    expect(t[RAW.PO_AMOUNT]).toBeCloseTo(1150.25 + 2000 + 500 + 100, 9);
    expect(t[RAW.BILLED]).toBe(3000);
    expect(t[RAW.UNBILLED]).toBeCloseTo(190.25, 9); // his "-" text adds nothing
    expect(t[RAW.REMIT_TAX]).toBe(5);
    expect(t[RAW.ADD_COST]).toBe(7);
    expect(t[RAW.ASF]).toBe(12.5);
    expect(t[RAW.VAT]).toBe(300);
    expect(t[RAW.BILL_QTY]).toBeNull();
    expect(t[RAW.SL]).toBeNull();
    expect(t).toHaveLength(22);
  });
  it("totals follow the filters, not the 100-line page", () => {
    const many = Array.from({ length: 150 }, (_, i) => R({ SL: i + 1, BILLED: 2 }));
    const v = sheet({}, { r: many });
    expect(v.rows).toHaveLength(SHEET_ROWS);
    expect(v.totals[RAW.BILLED]).toBe(300);
    expect([v.shown, v.matched]).toEqual([100, 150]);
    expect(sheet({ unbilled: true }).totals[RAW.BILLED]).toBe(1000);
  });
  it("shows the first 100 lines unless all=1", () => {
    const many = Array.from({ length: 150 }, (_, i) => R({ SL: i + 1 }));
    expect(sl(sheet({}, { r: many })).at(-1)).toBe("100");
    const all = sheet({ all: true }, { r: many });
    expect([all.rows.length, all.shown, all.matched]).toEqual([150, 150, 150]);
    expect(SHEET_ROWS).toBe(100);
  });
  it("is empty with zero totals when nothing matches", () => {
    const v = sheet({ q: "nobody" });
    expect(v.empty).toBe(true);
    expect([v.rows, v.shown, v.matched]).toEqual([[], 0, 0]);
    expect(v.totals[RAW.BILLED]).toBe(0);
    expect(sheet().empty).toBe(false);
  });
});

describe("5.3 copy", () => {
  it("is as the spec words it", () => {
    expect(sheetCaption(sheet())).toBe("Same order as the sheet · 4 of 4 lines shown");
    const many = Array.from({ length: 150 }, (_, i) => R({ SL: i + 1 }));
    expect(sheetCaption(sheet({}, { r: many }))).toBe("Same order as the sheet · 100 of 150 lines shown");
    expect(sheetMoreText(sheet({}, { r: many }))).toBe("Show all 150 lines");
    expect(sheetMoreText(sheet({ all: true }, { r: many }))).toBe("Show first 100");
    expect(sheetMoreText(sheet())).toBeNull(); // 100 lines or fewer: no button
    expect(SHEET_TOTALS_LABEL).toBe("Column totals (as in the sheet)");
    expect(SHEET_NOTE).toBe("Column totals add the sheet as it is. Where one bill covers several brands, or one PO is billed in parts, the sheet repeats the amount on each row; 5.1 and 5.2 count those once.");
  });
});

// ---- His real file -------------------------------------------------------------------------------------------------

const FILE = "Dashboard_Media_Final_Fixed_26th_October_2026.xlsx";
const NUMBER_HEADINGS = ["PO Amount (W/H VAT)", "PO Amount (incl. VAT)", "Bill Amount", "Net Bill", "ASF", "Remittance Tax", "ADD Cost", "VAT", "Unbilled Amount"];

/** The plain column sums of his Master sheet: every numeric cell under each heading, rows 2 to the last, as Excel's SUM adds them. */
function hisColumnSums() {
  const ws = openWorkbook(new Uint8Array(clientFile(FILE))).sheet("Master")!;
  const col = (name: string) => { for (let c = 1; c <= 22; c++) if (String(ws.v(1, c) ?? "").trim() === name) return c; throw new Error(`no heading ${name}`); };
  const sums: Record<string, number> = {};
  let rows = 0;
  for (let r = 2; r <= ws.maxRow; r++) if (String(ws.v(r, col("Media/ Vendor")) ?? "").trim()) rows++;
  for (const h of NUMBER_HEADINGS) {
    const c = col(h);
    let t = 0;
    for (let r = 2; r <= ws.maxRow; r++) { const v = ws.v(r, c); if (typeof v === "number") t += v; }
    sums[h] = t;
  }
  return { rows, sums };
}

describe.skipIf(!hasClientFiles)("5.3 with his real Dashboard Media Final file", () => {
  const br = hasClientFiles ? readBilling(openWorkbook(new Uint8Array(clientFile(FILE)))).data.br : { h: [], r: [] };
  const his = hasClientFiles ? hisColumnSums() : null;

  it("All years, no business, no search: every line, and each column total equals his column sum", () => {
    const v = billingSheet({ br, businessOf: () => null, brandOf: () => null, business: null, params: P({ fy: "all" }) });
    expect(his!.rows).toBe(2956); // positive control: his cells were read
    expect(v.matched).toBe(his!.rows);
    expect(v.shown).toBe(100);
    const offByRounding: string[] = [];
    for (const h of NUMBER_HEADINGS) {
      const i = v.columns.findIndex((c) => c.heading === h);
      expect(v.columns[i].kind, h).toBe("number");
      expect(his!.sums[h], h).not.toBe(0);
      // His plain SUM, to the paisa: the upload keeps each cell to 6 decimals, so ~3,000 cells move it by under 0.002.
      expect(v.totals[i]!, h).toBeCloseTo(his!.sums[h], 2);
      if (Math.round(v.totals[i]!) !== Math.round(his!.sums[h])) offByRounding.push(h);
    }
    // Shown as whole BDT, every one of the 9 totals is his plain SUM.
    expect(offByRounding).toEqual([]);
  });

  it("the FYs split the lines without losing any", () => {
    const at = (fy: number | "all") => billingSheet({ br, businessOf: () => null, brandOf: () => null, business: null, params: P({ fy }) }).matched;
    const fys = billingSheet({ br, businessOf: () => null, brandOf: () => null, business: null, params: P() }).fyOptions.slice(1).map((o) => Number(o.value));
    expect(fys.length).toBeGreaterThan(1);
    expect(fys.reduce((t, y) => t + at(y), 0)).toBe(at("all"));
  });
});
