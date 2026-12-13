import { describe, expect, it } from "vitest";
import { readBillboard, type BillboardData, type BillboardRow } from "@/lib/ingest/readers/billboard";
import { clientFile, hasClientFiles } from "@/lib/ingest/test-workbooks";
import { openWorkbook } from "@/lib/ingest/workbook";
import {
  CHECK_TIP, OOH_EMPTY, OOH_HEADINGS, OOH_NOTE, OOH_ROWS, OOH_STATUS_CAPTION, OOH_VENDOR_CAPTION, PAID, oohBills, oohCaption, oohCards, oohHref, oohMoreText,
  oohSubline, oohTotalLabel, parseOohParams, vendorBars, type OohParams,
} from "./ooh-bills";
import type { BusinessScope } from "@/lib/business-scope";

// 5.4 OOH Media Bill Details: the billboard bills as the reader keeps them.

const LEGEND = ["Payment Done", "Cheque in Hand", "Finance/Audit", "Bill Error/DOC Problem", "Cheque in Counter"];

/** One bill as readBillboard writes it. */
function B(o: Partial<BillboardRow>): BillboardRow {
  return {
    sl0: null, v: "Ittadi Ad", po: "PO-1", bill: "B-1", poa: 0, ba: 0, diff: 0, st: "2026-08-01", en: "2026-08-31", sb: "2026-09-05", pr: null, stR: null, enR: null,
    biz: "Toiletries", bz: "Toiletries", b: "Savlon Soap", billc: null, chq: null, loc: "Dhaka", cm: "", show: "", status: PAID, sl: 1, ...o,
  };
}

// FY 2026-27 (by submit date) holds sl 1 to 5; FY 2025-26 sl 6; sl 7 has no submit date.
const ROWS: BillboardRow[] = [
  B({ sl: 1, sl0: 325, po: "2412001604", bill: "811/25", poa: 1_000_000, ba: 600_000, diff: 400_000, b: "Savlon LA", cm: "First Payment 50%" }),
  B({ sl: 2, v: "Visiontec", biz: "Hygiene", b: "Freedom", poa: 500_000, ba: 500_000, status: "Finance/Audit", st: null, stR: "Aug'25", loc: "Tangail" }),
  B({ sl: 3, v: "Visiontec", biz: "AI", b: "Mustard Oil", poa: 300_000, ba: 200_000, diff: 100_000, status: "Unmarked", st: "2026-04-01", en: "2026-03-31", sb: "2027-06-30" }),
  B({ sl: 4, biz: "Salt", b: "ACI Pure Salt", poa: 50_000, ba: 50_000, status: "Cheque in Hand", billc: "Full payment 100%", chq: 1234 }),
  B({ sl: 5, poa: 10_000, ba: 10_000, status: "Finance/Audit", sb: "2026-07-01" }),
  B({ sl: 6, poa: 7_000, ba: 7_000, sb: "2026-06-30" }),
  B({ sl: 7, poa: 3_000, ba: 3_000, sb: null, status: "Finance/Audit" }),
];
const DATA: BillboardData = { legend: LEGEND, rows: ROWS };

const BIZ: Record<string, { slug: string; name: string }> = {
  toiletries: { slug: "toiletries", name: "Toiletries" },
  hygiene: { slug: "hygiene", name: "Hygiene" },
  salt: { slug: "salt", name: "Salt" },
};
const businessOf = (n: string) => BIZ[n.trim().toLowerCase()] ?? null;
const brandOf = (n: string) => (n.trim().toLowerCase() === "savlon la" ? { name: "Savlon Liquid Antiseptic" } : null);
const P = (p: Partial<OohParams> = {}): OohParams => ({ fy: null, q: null, status: null, all: false, ...p });
const ooh = (p: Partial<OohParams> = {}, more: { data?: BillboardData; business?: BusinessScope } = {}) =>
  oohBills({ data: more.data ?? DATA, businessOf, brandOf, business: more.business ?? null, params: P(p) });
const sls = (v: { rows: { sl: number }[] }) => v.rows.map((r) => r.sl);
const mnOf = (bdt: number) => bdt / 1e6;

describe("parseOohParams", () => {
  it("keeps fy, a trimmed search, a status of up to 60 characters, and all=1", () => {
    expect(parseOohParams({ fy: "2026", q: " ittadi ", status: "Payment Done", all: "1" })).toEqual({ fy: 2026, q: "ittadi", status: "Payment Done", all: true });
    expect(parseOohParams({ fy: "all", status: "open" })).toEqual({ fy: "all", q: null, status: "open", all: false });
    expect(parseOohParams({ status: "x".repeat(60) }).status).toBe("x".repeat(60)); // positive control for the cap
  });
  it("falls back on anything else", () => {
    expect(parseOohParams({})).toEqual({ fy: null, q: null, status: null, all: false });
    expect(parseOohParams({ status: "x".repeat(61), q: "y".repeat(101) })).toMatchObject({ status: null, q: null });
    expect(parseOohParams({ status: ["open"], q: ["a"], all: ["1"] })).toEqual({ fy: null, q: null, status: null, all: false });
  });
});

describe("oohHref", () => {
  it("writes fy, then search, status (not All) and all=1, encoded", () => {
    expect(oohHref({ fy: 2026 })).toBe("/billing/ooh?fy=2026");
    expect(oohHref({ fy: "all", q: "A & B", status: "Finance/Audit", all: true })).toBe("/billing/ooh?fy=all&q=A%20%26%20B&status=Finance%2FAudit&all=1");
    expect(oohHref({ fy: 2026, status: "all" })).toBe("/billing/ooh?fy=2026");
  });
});

describe("oohBills: FY by submit date", () => {
  it("lists the FYs of the submit dates, newest first, and defaults to the newest", () => {
    const v = ooh();
    expect(v.fy).toBe(2026);
    expect(v.fyLabel).toBe("FY 2026-27");
    expect(v.fyOptions.map((o) => o.value)).toEqual(["all", "2026", "2025"]);
    expect(sls(v)).toEqual([5, 4, 3, 2, 1]);
    expect(sls(ooh({ fy: 2025 }))).toEqual([6]);
    expect(ooh({ fy: 2019 }).fy).toBe(2026);
  });
  it("All years keeps a bill with no submit date", () => {
    expect(sls(ooh({ fy: "all" }))).toEqual([7, 6, 5, 4, 3, 2, 1]);
  });
});

describe("oohBills: cards follow FY and Business only", () => {
  it("adds the bills in the FY", () => {
    expect(ooh().cards).toEqual({
      bills: 5, open: 4, po: mnOf(1_860_000), billed: mnOf(1_360_000), paid: mnOf(600_000), awaiting: mnOf(760_000),
      awaitingStatuses: ["Cheque in Hand", "Finance/Audit", "Unmarked"], balance: mnOf(500_000),
    });
  });
  it("do not move with the status chip or the search", () => {
    expect(ooh({ status: "open", q: "visiontec" }).cards).toEqual(ooh().cards);
  });
  it("a set of businesses keeps only the set's bills; a bill whose business is not on the list (AI) is hidden", () => {
    expect(sls(ooh({ fy: "all" }, { business: { slugs: ["salt"], name: "Your businesses" } }))).toEqual([4]);
    expect(sls(ooh({ fy: "all" }, { business: { slugs: ["salt", "hygiene"], name: "Your businesses" } }))).toEqual([4, 2]);
    expect(sls(ooh({ fy: "all" }))).toContain(3); // All still shows it
  });
  it("the Business filter keeps bills the catalog places in that business", () => {
    const v = ooh({ fy: "all" }, { business: { slug: "toiletries", name: "Toiletries" } });
    expect(sls(v)).toEqual([7, 6, 5, 1]);
    expect(v.cards.bills).toBe(4);
    expect(sls(ooh({ fy: "all" }, { business: { slug: "salt", name: "Salt" } }))).toEqual([4]);
  });
  it("print as the spec words them", () => {
    expect(oohCards(ooh())).toEqual([
      { key: "bills", label: "Bills", text: "5", note: "4 not yet paid" },
      { key: "po", label: "PO amount", mn: mnOf(1_860_000), note: "for these bills" },
      { key: "bill", label: "Bill amount", mn: mnOf(1_360_000), note: "Paid 0.60 BDT Mn" },
      { key: "awaiting", label: "Awaiting payment", mn: mnOf(760_000), note: "4 bills · Cheque in Hand, Finance/Audit, Unmarked" },
      { key: "balance", label: "PO balance after these bills", mn: mnOf(500_000), note: "Bill Difference column" },
    ]);
    expect(oohCards(ooh({ fy: 2025 }))[3].note).toBe("none");
    expect(oohCards(ooh({ fy: "all" }, { business: { slug: "salt", name: "Salt" } }))[3].note).toBe("1 bill · Cheque in Hand");
  });
});

describe("oohBills: status chips", () => {
  it("All, Not yet paid, then each legend status with its count in the FY", () => {
    expect(ooh().chips).toEqual([
      { value: "all", label: "All", count: 5, active: true },
      { value: "open", label: "Not yet paid", count: 4, active: false },
      { value: "Payment Done", label: "Payment Done (1)", count: 1, active: false },
      { value: "Cheque in Hand", label: "Cheque in Hand (1)", count: 1, active: false },
      { value: "Finance/Audit", label: "Finance/Audit (2)", count: 2, active: false },
      { value: "Bill Error/DOC Problem", label: "Bill Error/DOC Problem (0)", count: 0, active: false },
      { value: "Cheque in Counter", label: "Cheque in Counter (0)", count: 0, active: false },
    ]);
  });
  it("a chip narrows the bills; Not yet paid is every status but Payment Done, Unmarked too", () => {
    expect(sls(ooh({ status: "open" }))).toEqual([5, 4, 3, 2]);
    expect(sls(ooh({ status: "Finance/Audit" }))).toEqual([5, 2]);
    expect(sls(ooh({ status: "Payment Done" }))).toEqual([1]);
    expect(ooh({ status: "Finance/Audit" }).chips.find((c) => c.active)!.value).toBe("Finance/Audit");
  });
  it("an unknown status, Unmarked, or a different case is All", () => {
    for (const status of ["Unmarked", "payment done", "Paid", "ALL"]) {
      const v = ooh({ status });
      expect(v.status, status).toBe("all");
      expect(sls(v), status).toEqual([5, 4, 3, 2, 1]);
    }
  });
  it("counts do not move with the search", () => {
    expect(ooh({ q: "visiontec" }).chips.map((c) => c.count)).toEqual(ooh().chips.map((c) => c.count));
  });
});

describe("oohBills: search", () => {
  it("matches vendor, PO, bill, brand (his text or the official name), location and comments as plain text in any case", () => {
    const q = (s: string) => sls(ooh({ fy: "all", q: s }));
    expect(q("VISIONTEC")).toEqual([3, 2]);
    expect(q("2412001604")).toEqual([1]);
    expect(q("811/25")).toEqual([1]);
    expect(q("savlon la")).toEqual([1]);
    expect(q("liquid antiseptic")).toEqual([1]);
    expect(q("tangail")).toEqual([2]);
    expect(q("first payment")).toEqual([1]);
    expect(q("(")).toEqual([]); // never a regex
    expect(q(".")).toEqual([]); // as a pattern "." would match every bill; no bill has a dot
    expect(q("hygiene")).toEqual([]); // business is not searched
  });
  it("works with a chip", () => {
    expect(sls(ooh({ q: "visiontec", status: "Finance/Audit" }))).toEqual([2]);
  });
});

describe("oohBills: rows", () => {
  it("are newest first by sl, the first 60 unless all=1", () => {
    const many = Array.from({ length: 70 }, (_, i) => B({ sl: i + 1, ba: 1 }));
    const v = ooh({}, { data: { legend: LEGEND, rows: many } });
    expect(v.rows).toHaveLength(OOH_ROWS);
    expect([v.rows[0].sl, v.rows.at(-1)!.sl]).toEqual([70, 11]);
    expect([v.shown, v.matched]).toEqual([60, 70]);
    expect(v.total).toEqual({ bills: 70, poAmount: 0, billAmount: 70, diff: 0 }); // the total is every matching bill
    expect(ooh({ all: true }, { data: { legend: LEGEND, rows: many } }).rows).toHaveLength(70);
    expect(OOH_ROWS).toBe(60);
  });
  it("show dates as 1 Jan 2025, his text when a date could not be read, and blank when there is none", () => {
    const [r5, , , r2, r1] = ooh().rows;
    expect(r1.start).toMatchObject({ text: "1 Aug 2026", unread: false });
    expect(r1.end).toMatchObject({ text: "31 Aug 2026", unread: false });
    expect(r1.submit).toMatchObject({ text: "5 Sep 2026", unread: false });
    expect(r1.payReq).toMatchObject({ text: "", unread: false });
    expect(r2.start).toMatchObject({ text: "Aug'25", unread: true });
    expect(r5.submit).toMatchObject({ text: "1 Jul 2026", unread: false });
  });
  it("carry the ISO date of a readable date for the download, and null for his text or a blank", () => {
    const [r5, , , r2, r1] = ooh().rows;
    expect(r1.start.iso).toBe("2026-08-01");
    expect(r1.end.iso).toBe("2026-08-31");
    expect(r5.submit.iso).toBe("2026-07-01");
    expect(r1.payReq.iso).toBeNull();
    expect(r2.start.iso).toBeNull();
  });
  it("show his text for a Submit or Payment Request date he could not read; a bill stored before that text was kept still shows blank", () => {
    const rows = [B({ sl: 1, sb: null, sbR: "Sometime", pr: null, prR: "Amborkhana, Sylhet" }), B({ sl: 2, pr: null })];
    const [old, kept] = ooh({ fy: "all" }, { data: { legend: LEGEND, rows } }).rows;
    expect(kept.submit).toMatchObject({ text: "Sometime", unread: true });
    expect(kept.payReq).toMatchObject({ text: "Amborkhana, Sylhet", unread: true });
    expect("prR" in rows[1]).toBe(false); // positive control: B() leaves the new fields out, as an old stored version does
    expect(old.payReq).toMatchObject({ text: "", unread: false });
  });
  it("flag End before Start with the check tag", () => {
    const v = ooh();
    expect(v.rows.filter((r) => r.check).map((r) => r.sl)).toEqual([3]);
    expect(ooh({}, { data: { legend: LEGEND, rows: [B({ st: "2026-01-01", en: "2026-01-01" })] } }).rows[0].check).toBe(false);
    expect(ooh({}, { data: { legend: LEGEND, rows: [B({ st: null, stR: "x", en: "2026-01-01" })] } }).rows[0].check).toBe(false);
    expect(CHECK_TIP).toBe("End date is before start date in the sheet");
  });
  it("carry the amounts, the catalog business or his text, the official brand, his Bill and Cheque cells, and a paid flag for the tint", () => {
    const v = ooh({ fy: "all" });
    const at = (sl: number) => v.rows.find((r) => r.sl === sl)!;
    expect(at(1)).toMatchObject({ vendor: "Ittadi Ad", po: "2412001604", bill: "811/25", poAmount: 1_000_000, billAmount: 600_000, diff: 400_000, brand: "Savlon Liquid Antiseptic", business: "Toiletries", paid: true, status: "Payment Done", comments: "First Payment 50%", location: "Dhaka" });
    expect(at(3)).toMatchObject({ business: "AI", paid: false, status: "Unmarked" });
    expect(at(4)).toMatchObject({ billNote: "Full payment 100%", cheque: "1234", paid: false });
    expect(at(1)).toMatchObject({ billNote: "", cheque: "" });
  });
  it("total the bills matching filters, chip and search", () => {
    expect(ooh().total).toEqual({ bills: 5, poAmount: 1_860_000, billAmount: 1_360_000, diff: 500_000 });
    expect(ooh({ status: "open" }).total).toEqual({ bills: 4, poAmount: 860_000, billAmount: 760_000, diff: 100_000 });
  });
  it("is empty with zero totals when nothing matches", () => {
    const v = ooh({ q: "nobody" });
    expect(v.empty).toBe(true);
    expect(v.rows).toEqual([]);
    expect(v.total).toEqual({ bills: 0, poAmount: 0, billAmount: 0, diff: 0 });
    expect(v.cards.bills).toBe(5);
  });
});

describe("oohBills: status colours", () => {
  const colorOf = (v: ReturnType<typeof ooh>, s: string) => v.byStatus.find((x) => x.status === s)?.color ?? v.rows.find((r) => r.status === s)?.color;
  it("use the legend colours kept from his file, on the status bars and on each bill", () => {
    const legendColors = { "Payment Done": "#AABBCC", "Finance/Audit": "#123456" };
    const v = ooh({ fy: "all", all: true }, { data: { ...DATA, legendColors } });
    expect(colorOf(v, "Payment Done")).toBe("#aabbcc");
    expect(colorOf(v, "Finance/Audit")).toBe("#123456");
    expect(v.rows.filter((r) => r.status === "Payment Done").map((r) => r.color)).toEqual(["#aabbcc", "#aabbcc"]);
    expect(colorOf(v, "Cheque in Hand")).toBe("#00b0f0"); // not in his legend colours: his standard colour
  });
  it("fall back to fixed colours: his five standard ones, white for Unmarked, gray for any other status", () => {
    const v = ooh({ fy: "all", all: true }, { data: { ...DATA, rows: [...ROWS, B({ sl: 8, status: "On hold" })] } });
    expect("legendColors" in DATA).toBe(false); // positive control: a version stored before the colours were kept
    expect(colorOf(v, "Payment Done")).toBe("#ffff00");
    expect(colorOf(v, "Finance/Audit")).toBe("#fbd4b4");
    expect(colorOf(v, "Unmarked")).toBe("#ffffff");
    expect(colorOf(v, "On hold")).toBe("#6b7280");
  });
  it("take a stored colour only as #rrggbb; anything else falls back", () => {
    for (const bad of ["red", "#fff", "#ffff00; background:url(x)", "url(javascript:x)", "ffff00", 123, null]) {
      const v = ooh({ fy: "all" }, { data: { ...DATA, legendColors: { "Payment Done": bad as string } } });
      expect(colorOf(v, "Payment Done"), String(bad)).toBe("#ffff00");
    }
    // Positive control: a valid colour in the same place is used.
    expect(colorOf(ooh({ fy: "all" }, { data: { ...DATA, legendColors: { "Payment Done": "#010203" } } }), "Payment Done")).toBe("#010203");
  });
});

describe("oohBills: charts follow FY and Business", () => {
  it("bill amount by status: one bar per legend status, in legend order, labelled x.xx BDT Mn · n", () => {
    expect(ooh({ q: "nobody", status: "open" }).byStatus).toEqual([
      { status: "Payment Done", amount: mnOf(600_000), count: 1, label: "0.60 BDT Mn · 1", color: "#ffff00" },
      { status: "Cheque in Hand", amount: mnOf(50_000), count: 1, label: "0.05 BDT Mn · 1", color: "#00b0f0" },
      { status: "Finance/Audit", amount: mnOf(510_000), count: 2, label: "0.51 BDT Mn · 2", color: "#fbd4b4" },
      { status: "Bill Error/DOC Problem", amount: 0, count: 0, label: "0.00 BDT Mn · 0", color: "#ff0000" },
      { status: "Cheque in Counter", amount: 0, count: 0, label: "0.00 BDT Mn · 0", color: "#00b050" },
    ]);
  });
  it("bill amount by vendor: paid and awaiting, largest total first", () => {
    expect(ooh().byVendor).toEqual([
      { name: "Visiontec", paid: 0, awaiting: mnOf(700_000), total: mnOf(700_000) },
      { name: "Ittadi Ad", paid: mnOf(600_000), awaiting: mnOf(60_000), total: mnOf(660_000) },
    ]);
  });
  it("equal vendor totals go by name", () => {
    const rows = [B({ sl: 1, v: "beta", ba: 5 }), B({ sl: 2, v: "Zed", ba: 9 }), B({ sl: 3, v: "Alpha", ba: 5 })];
    expect(ooh({}, { data: { legend: LEGEND, rows } }).byVendor.map((x) => x.name)).toEqual(["Zed", "Alpha", "beta"]);
  });
  it("the vendor bars: every vendor up to 15, so the card grows and no vendor is cut", () => {
    const list = Array.from({ length: 15 }, (_, i) => ({ name: `V${i}`, paid: 15 - i, awaiting: 0, total: 15 - i }));
    expect(vendorBars(list)).toEqual(list);
    expect(vendorBars([])).toEqual([]);
  });
  it("the vendor bars: past 15 vendors, the 12 largest and one Other vendors bar adding the rest", () => {
    const list = Array.from({ length: 16 }, (_, i) => ({ name: `V${i}`, paid: 2, awaiting: 1, total: 3 }));
    const bars = vendorBars(list);
    expect(bars).toHaveLength(13);
    expect(bars.slice(0, 12)).toEqual(list.slice(0, 12));
    expect(bars[12]).toEqual({ name: "Other vendors (4)", paid: 8, awaiting: 4, total: 12, others: 4 });
  });
});

describe("5.4 copy", () => {
  it("is as the spec words it", () => {
    expect(oohCaption(ooh())).toBe("Same columns as the sheet · newest first · 5 of 5 bills");
    const many = Array.from({ length: 70 }, (_, i) => B({ sl: i + 1 }));
    const v = ooh({}, { data: { legend: LEGEND, rows: many } });
    expect(oohCaption(v)).toBe("Same columns as the sheet · newest first · 60 of 70 bills");
    expect(oohMoreText(v)).toBe("Show all 70 bills");
    expect(oohMoreText(ooh({ all: true }, { data: { legend: LEGEND, rows: many } }))).toBe("Show first 60");
    expect(oohMoreText(ooh())).toBeNull();
    expect(oohTotalLabel(5)).toBe("Total (5 bills)");
    expect(oohTotalLabel(1)).toBe("Total (1 bill)");
    expect(OOH_EMPTY).toBe("No bills for these filters.");
    expect(OOH_NOTE).toBe('Dates his sheet holds as text are shown as written, in grey. A "check" tag marks a bill whose End date is before its Start date.');
    // The status date is the active version's date (an upload or a Manual Entry save), shown with dayLabel.
    expect(oohSubline(new Date("2026-11-10T04:00:00Z"))).toBe("OOH / billboard bills and their payment status · status as of 10 Nov 2026 · BDT");
    expect(oohSubline(new Date("2026-11-09T19:00:00Z"))).toBe("OOH / billboard bills and their payment status · status as of 10 Nov 2026 · BDT"); // Dhaka day
    expect(oohSubline(null)).toBe("OOH / billboard bills and their payment status · BDT");
    expect(OOH_STATUS_CAPTION).toBe("BDT Mn · status from the colour legend in the sheet");
    expect(OOH_VENDOR_CAPTION).toBe("BDT Mn · dark = paid, light = awaiting payment");
    expect(OOH_HEADINGS).toEqual([
      "SL", "Name of the Media/ Vendor", "Purchase Order", "Bill No", "PO Amount", "Bill Amount", "Bill Difference", "Start Date", "End Date", "Business", "Brand",
      "Submit Date", "Payment Request Date", "Bill", "Cheque", "Location", "Comments", "Status",
    ]);
  });
});

// ---- His real file -------------------------------------------------------------------------------------------------

const FILE = "Billboard_Billing_Status_Updated_10th_Nov26.xlsx";

/** His sheet's own column sums: every numeric cell under PO Amount, Bill Amount and Bill Difference below his header row. */
function hisSums() {
  const ws = openWorkbook(new Uint8Array(clientFile(FILE))).sheet(0)!;
  let hr = 0;
  for (let r = 1; r <= 20 && !hr; r++) if (String(ws.v(r, 1) ?? "").trim() === "SL") hr = r;
  const col = (name: string) => { for (let c = 1; c <= ws.maxCol; c++) if (String(ws.v(hr, c) ?? "").trim() === name) return c; throw new Error(`no heading ${name}`); };
  const add = (c: number) => { let t = 0; for (let r = hr + 1; r <= ws.maxRow; r++) { const v = ws.v(r, c); if (typeof v === "number") t += v; } return t; };
  let bills = 0;
  for (let r = hr + 1; r <= ws.maxRow; r++) if (ws.v(r, 1) != null || String(ws.v(r, 2) ?? "").trim()) bills++;
  return { hr, bills, po: add(col("PO Amount")), bill: add(col("Bill Amount")), diff: add(col("Bill Difference")) };
}

describe.skipIf(!hasClientFiles)("5.4 with his real Billboard Billing Status file", () => {
  // Styles on: the status comes from each row's colour.
  const data = hasClientFiles ? readBillboard(openWorkbook(new Uint8Array(clientFile(FILE)), { styles: true })).data : { legend: [], rows: [] };
  const his = hasClientFiles ? hisSums() : null;
  const all = () => oohBills({ data, businessOf: () => null, brandOf: () => null, business: null, params: P({ fy: "all" }) });

  it("All years: 169 bills, and the PO amount, Bill amount and Bill Difference totals equal his column sums", () => {
    expect(his!.hr).toBe(8); // positive control: his header row was found
    expect(his!.bills).toBe(169);
    const v = all();
    expect(v.cards.bills).toBe(169);
    expect(v.total.bills).toBe(169);
    // Some of his cells carry decimals, so the sums are compared to the paisa (the order of adding moves the last float bit).
    expect(v.total.poAmount).toBeCloseTo(his!.po, 4);
    expect(v.total.billAmount).toBeCloseTo(his!.bill, 4);
    expect(v.total.diff).toBeCloseTo(his!.diff, 4);
    expect(his!.po).toBeGreaterThan(1e7);
    expect(Math.round(v.cards.po * 1e6)).toBe(Math.round(his!.po));
    expect(Math.round(v.cards.billed * 1e6)).toBe(Math.round(his!.bill));
    expect(Math.round(v.cards.balance * 1e6)).toBe(Math.round(his!.diff));
    expect(v.shown).toBe(60);
  });

  it("the chips and the status bars account for every bill; the check tag matches the reader's dates", () => {
    const v = all();
    const chip = (s: string) => v.chips.find((c) => c.value === s)!.count;
    expect(chip("all")).toBe(169);
    expect(chip("Payment Done") + chip("open")).toBe(169);
    expect(Object.fromEntries(v.byStatus.map((s) => [s.status, s.color]))).toEqual(data.legendColors); // his legend's colours
    expect(v.byStatus.reduce((t, s) => t + s.count, 0) + data.rows.filter((r) => !data.legend.includes(r.status)).length).toBe(169);
    const flagged = data.rows.filter((r) => r.st && r.en && r.en < r.st).map((r) => r.sl).sort((a, b) => b - a);
    expect(flagged.length).toBeGreaterThan(0);
    const allRows = oohBills({ data, businessOf: () => null, brandOf: () => null, business: null, params: P({ fy: "all", all: true }) }).rows;
    expect(allRows.filter((r) => r.check).map((r) => r.sl)).toEqual(flagged);
  });

  it("the FYs by submit date split the bills without losing any", () => {
    const v = all();
    const fys = v.fyOptions.slice(1).map((o) => Number(o.value));
    const at = (fy: number) => oohBills({ data, businessOf: () => null, brandOf: () => null, business: null, params: P({ fy }) }).cards.bills;
    expect(fys.reduce((t, y) => t + at(y), 0)).toBe(data.rows.filter((r) => r.sb).length);
  });
});
