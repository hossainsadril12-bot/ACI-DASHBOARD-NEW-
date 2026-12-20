import { describe, expect, it } from "vitest";
import { readBilling, type BillingData } from "./billing";
import { ReadError } from "../read-result";
import { openWorkbook } from "../workbook";
import { answerKey, clientFile, hasClientFiles, makeXlsx } from "../test-workbooks";
const open = (b: Buffer) => openWorkbook(new Uint8Array(b));
const H = ["SL", "Media/ Vendor", "Business", "Brand", "Month", "Media ", "PO Number", "PO Amount (W/H VAT)", "PO Amount (incl. VAT)", "Invoice No", "Bill Amount", "Net Bill", "ASF", "Remittance Tax", "ADD Cost", "VAT", "Unbilled Amount", "Chalan", "Bill qty", "Cheque No", "Remarks", "Location"];

type Cell = string | number | null;

/*
 * His built-in data (billing.json, billraw.json) was made by scripts/billing.py and scripts/billraw.py (Python),
 * not by his JS reader (template.html parseBilling 629-639), which is what his dashboard runs after an upload.
 * We port the JS reader, so these documented differences are expected and counted. Everything else is exact.
 *  - date: billing.py `str(x[9] or '')` turns a datetime invoice cell into "YYYY-MM-DD 00:00:00"; his JS gives "YYYY-MM-DD".
 *  - trim: billing.py keeps spaces around strings; his xstr (template.html ~506) trims. Same text otherwise.
 *  - finer: billing.py rounds every amount to whole BDT per line (`round(n(x[8])*share)` etc.); we keep each amount
 *    to 6 decimals so a bill split over brands adds back to his cell, rounding only at display.
 *  - po-spread: see SPREAD_ROWS.
 */
// Only the PO (bl index 7) and invoice (bl index 8) columns may differ by trim; only the invoice column by the date suffix.
const normText = (k: Cell, c: number): Cell =>
  typeof k === "string" && (c === 7 || c === 8) ? (c === 8 ? k.replace(/ 00:00:00$/, "") : k).trim() : k;

/*
 * Rows 2306 and 2466 (PO 2505004341, invoices "D096" and " D096"). billing.py's PO-spread pass groups by the raw
 * str(x[9]), so " D096" is a second invoice and the unbilled amount is spread (flag 2). His JS groups by xstr()
 * (trimmed): one invoice, so `invs.size < 2` skips the spread (template.html parseBilling line 636). We assert OUR values.
 */
const SPREAD_ROWS: Record<number, { po: number; unbilled: number; flag: number }> = {
  2306: { po: 360881.5, unbilled: 318738.5425, flag: 0 },
  2466: { po: 360881.5, unbilled: 312523.0225, flag: 0 },
};

describe.skipIf(!hasClientFiles)("Billing master: the real file", () => {
  const r = hasClientFiles ? readBilling(open(clientFile("Dashboard_Media_Final_Fixed_26th_October_2026.xlsx"))) : null;

  it("equals his built-in data (bl), except the documented Python-script differences", () => {
    const key = answerKey<BillingData["bl"]>("billing.json");
    const mine = r!.data.bl;
    expect(mine.length).toBe(key.length);
    const n = { date: 0, trim: 0, finer: 0, spread: 0 };
    let drift = 0;
    mine.forEach((row, i) => {
      expect(row.length).toBe(key[i].length);
      row.forEach((v, c) => {
        const k = key[i][c];
        if (v === k) return;
        if (SPREAD_ROWS[i] && (c === 9 || c === 11 || c === 16)) { n.spread++; return; }
        if (typeof v === "string" && typeof k === "string" && v === normText(k, c)) {
          if (c === 8 && k.endsWith(" 00:00:00")) n.date++; else n.trim++;
          return;
        }
        // His key rounds every amount to whole BDT (Python round, billing.py); we keep each to 6 decimals, so an amount
        // is at most half a taka away from his key. On a PO-spread line (flag 2) his PO amount and unbilled are spread
        // from his already-rounded shares, so those two may drift further: up to 2 taka (measured 1.55).
        const tol = key[i][16] === 2 && (c === 9 || c === 11) ? 2 : 0.5;
        if (typeof v === "number" && typeof k === "number" && c >= 9 && c <= 15 && Math.abs(v - k) <= tol + 1e-6) { n.finer++; drift = Math.max(drift, Math.abs(v - k)); return; }
        expect.fail(`bl[${i}][${c}]: mine ${JSON.stringify(v)} vs his data ${JSON.stringify(k)}`);
      });
    });
    for (const [i, s] of Object.entries(SPREAD_ROWS)) {
      expect([mine[+i][9], mine[+i][11], mine[+i][16]]).toEqual([s.po, s.unbilled, s.flag]);
      expect(mine[+i][7]).toBe("2505004341");
    }
    // Measured counts and the largest amount drift: a new divergence fails above, or changes one of these.
    expect(n).toEqual({ date: 26, trim: 50, finer: 8532, spread: 6 });
    expect(drift).toBeCloseTo(1.549715, 5); // on a PO-spread line (flag 2); every other amount is within half a taka
  });
  it("equals his built-in data (br), except that we keep each number to 6 decimals where billraw.py rounds to cents", () => {
    const key = answerKey<BillingData["br"]>("billraw.json");
    expect(r!.data.br.h).toEqual(key.h);
    expect(r!.data.br.r.length).toBe(key.r.length);
    let finer = 0;
    r!.data.br.r.forEach((row, i) => row.forEach((v, c) => {
      const k = key.r[i][c];
      if (v === k) return;
      // His key is rounded to cents (or finer), so a cell kept to 6 decimals is at most half a cent away from it.
      if (typeof v === "number" && typeof k === "number" && Math.abs(v - k) <= 0.005 + 1e-6) { finer++; return; }
      expect.fail(`br[${i}][${c}]: mine ${JSON.stringify(v)} vs his data ${JSON.stringify(k)}`);
    }));
    expect(finer).toBeGreaterThan(0); // positive control: some of his cells do carry more than 2 decimals
  });
  it("labels the file", () => {
    expect(r!.label).toBe("Billing master, 2,956 lines");
  });
});
describe("Billing master rules", () => {
  it("needs the Master sheet", () => {
    expect(() => readBilling(open(makeXlsx([{ name: "Sheet1", rows: [H] }])))).toThrow(new ReadError('Sheet "Master" wasn\'t found in this file.'));
  });
  it("counts a bill split across lines once (same PO and invoice, same amounts)", () => {
    const line = (sl: number) => [sl, "Asiatic", "Toiletries", "Savlon Soap", "Oct'26", "TVC", "PO1", 100, 115, "INV1", 115, 100, 0, 0, 0, 15, 0, "", "", "", "", ""];
    const r = readBilling(open(makeXlsx([{ name: "Master", rows: [H, line(1), line(2)] }])));
    expect(r.data.bl.map((x) => x[9])).toEqual([57.5, 57.5]); // 115 shared between the two lines, kept to 6 decimals so they add to 115
    expect(r.data.bl.map((x) => x[16])).toEqual([1, 1]);
  });
  const mk = (sl: number, po: string, inv: string, poAmt: number, bill: number, month = "Oct'26") =>
    [sl, "Asiatic", "Toiletries", "Savlon Soap", month, "TVC", po, 100, poAmt, inv, bill, 100, 0, 0, 0, 15, 0, "", "", "", "", ""];
  it("spreads the unbilled amount over several invoices on one PO (his w = bill / total bill)", () => {
    // PO 1000 on both invoices, bills 300 + 500 = 800, so U = 200; w = 0.375 and 0.625.
    const r = readBilling(open(makeXlsx([{ name: "Master", rows: [H, mk(1, "PO1", "INV1", 1000, 300), mk(2, "PO1", "INV2", 1000, 500)] }])));
    expect(r.data.bl.map((x) => [x[9], x[10], x[11], x[16]])).toEqual([[375, 300, 75, 2], [625, 500, 125, 2]]);
  });
  it("does not split when the same PO and invoice have different amounts", () => {
    const r = readBilling(open(makeXlsx([{ name: "Master", rows: [H, mk(1, "PO1", "INV1", 115, 100), mk(2, "PO1", "INV1", 115, 200)] }])));
    expect(r.data.bl.map((x) => [x[9], x[10], x[16]])).toEqual([[115, 100, 0], [115, 200, 0]]);
  });
  it("keeps the sheet's number cells (br) to 6 decimals, so the 5.3 totals add his cells as his SUM does", () => {
    const line = [1, "Asiatic", "Toiletries", "Savlon Soap", "Oct'26", "TVC", "PO1", 1234.5678912, 0.123456789, "INV1", 99.987654321, 100, 0, 0, 0, 15, 0, "", "", "", "", ""];
    const r = readBilling(open(makeXlsx([{ name: "Master", rows: [H, line] }])));
    expect(r.data.br.r[0].slice(7, 11)).toEqual([1234.567891, 0.123457, "INV1", 99.987654]);
  });
  it("rejects a Master sheet with only a header", () => {
    expect(() => readBilling(open(makeXlsx([{ name: "Master", rows: [H] }])))).toThrow(new ReadError('The "Master" sheet has no rows.'));
  });
  it("warns about a month that can't be read", () => {
    const r = readBilling(open(makeXlsx([{ name: "Master", rows: [H, mk(1, "PO1", "INV1", 115, 100, "Oct'26"), mk(2, "PO2", "INV2", 115, 100, "???")] }])));
    expect(r.warnings).toEqual(["1 lines have a month that couldn't be read"]);
  });
});

describe("Billing master upload checks", () => {
  it("reads money notation quietly and falls back to the column letter for a blank header", () => {
    const l = (over: Record<number, unknown>) => { const v: unknown[] = Array(22).fill(null); v[1] = "Desh TV"; v[2] = "Toiletries"; v[3] = "Savlon"; v[4] = "Nov'26"; v[5] = "TVC"; v[6] = "PO1"; v[9] = "INV1"; Object.entries(over).forEach(([k, x]) => { v[+k] = x; }); return v; };
    const h = [...H]; h[12] = "";
    const r = readBilling(open(makeXlsx([{ name: "Master", rows: [h,
      l({ 8: "5000/-", 10: "Tk 5,000" }), l({ 6: "PO2", 9: "INV2", 8: 100, 10: 100, 12: "oops" })] }])));
    expect(r.data.bl.map((x) => [x[9], x[10]])).toEqual([[5000, 5000], [100, 100]]);
    expect(r.warnings).toEqual(["Row 3, M: 'oops' is not a number, read as 0.", "Fix the cell in Excel and upload again."]);
  });
  const line = (over: Record<number, unknown>) => { const v: unknown[] = Array(22).fill(null); v[1] = "Desh TV"; v[2] = "Toiletries"; v[3] = "Savlon"; v[4] = "Nov'26"; v[5] = "TVC"; v[6] = "PO1"; v[9] = "INV1"; v[8] = 1000; v[10] = 1000; Object.entries(over).forEach(([k, x]) => { v[+k] = x; }); return v; };
  it("reads '12,000' as 12000, warns on junk, an empty PO amount and a nameless line with amounts", () => {
    const b = makeXlsx([{ name: "Master", rows: [H,
      line({ 8: "12,000", 6: "PO1", 9: "INV1" }),
      line({ 6: "PO2", 9: "INV2", 10: "1,000 tk" }),
      line({ 6: "PO3", 9: "INV3", 8: null }),
      line({ 1: null, 6: "PO4", 9: "INV4" })] }]);
    const r = readBilling(open(b));
    expect(r.data.bl.map((x) => [x[7], x[9]])).toEqual([["PO1", 12000], ["PO2", 1000], ["PO3", 0]]);
    expect(r.warnings).toEqual([
      `Row 3, ${H[10]}: '1,000 tk' is not a number, read as 0.`,
      `Row 5: has amounts but no ${H[1]}, skipped.`,
      `Row 4: ${H[8]} is empty, read as 0.`,
      "Fix the cell in Excel and upload again.",
    ]);
  });
});
