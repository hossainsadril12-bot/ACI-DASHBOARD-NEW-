import { describe, expect, it } from "vitest";
import { readFy, type FyRow } from "./fy";
import { openWorkbook } from "../workbook";
import { answerKey, clientFile, hasClientFiles, makeXlsx } from "../test-workbooks";
const open = (b: Buffer) => openWorkbook(new Uint8Array(b));

describe.skipIf(!hasClientFiles)("FY spend: the real file", () => {
  it("equals his built-in data and reads the visible Final Report sheet only", () => {
    const r = readFy(open(clientFile("CB_media_Spent_Report_2026-27_V4_-_Oct_26_Updated_27.10.26.xlsx")));
    // His built-in key came from source/scripts/extract.py (lines 46-60), which keeps all-zero rows;
    // his live reader drops them (template.html line 614). So compare with the key filtered by his rule.
    // His built-in data is 4-decimal (his parseFY rounds to 4), so these numbers compare to 4 decimals.
    const full = answerKey<{ fy: FyRow[] }>("data.json").fy;
    const key = full.filter((x) => x.m.some((v) => v) || x.py);
    expect(r.data).toHaveLength(key.length);
    r.data.forEach((row, i) => {
      const k = key[i]!;
      expect({ biz: row.biz, b: row.b, med: row.med }).toEqual({ biz: k.biz, b: k.b, med: k.med });
      expect(row.m).toHaveLength(k.m.length);
      row.m.forEach((v, j) => expect(v).toBeCloseTo(k.m[j]!, 4));
      expect(row.py).toBeCloseTo(k.py, 4);
    });
    const dropped = full.filter((x) => !(x.m.some((v) => v) || x.py));
    expect(full.length - r.data.length).toBe(59);
    expect(dropped).toHaveLength(59);
    expect(dropped.every((x) => x.py === 0 && x.m.every((v) => v === 0))).toBe(true);
    expect(r.datasetKey).toBe("fy");
    expect(r.label).toBe("FY spend, FY 2026-27");
  });
});
describe("FY spend: the FY of a sheet whose name holds none", () => {
  const rows = [["t"], ["Brand", "Media", "July'26"], ["Savlon Soap", "TV", 1, 0, 0, 0, 0, 0, 0, 2, 0, 0, 0, 0, null, 5], ["Total"], ["Grand Total"]];
  const book = (sheet: string) => open(makeXlsx([{ name: sheet, rows }]));
  const NOW = new Date("2026-11-30T06:00:00Z"); // FY 2026-27 in Dhaka
  it("uses the sheet name's FY when it has one, without a note, whatever the file name says", () => {
    const r = readFy(book("2025-26 Final Report"), { fileName: "Spend FY 26-27.xlsx", now: NOW });
    expect([r.label, r.months]).toEqual(["FY spend, FY 2025-26", ["2025-07", "2026-02"]]);
    expect(r.warnings.filter((w) => w.startsWith("Months read"))).toEqual([]);
  });
  it.each([
    ["Spend_Report_2027-28_V4.xlsx", 2027], ["spend 27-28.xlsx", 2027], ["Media FY28-29.xlsx", 2028], ["FY 2025-2026 spend.xlsx", 2025],
  ])("else the file name's FY: %s", (fileName, fy) => {
    const r = readFy(book("Final Report"), { fileName, now: NOW });
    const name = `${fy}-${String((fy + 1) % 100).padStart(2, "0")}`;
    expect(r.label).toBe(`FY spend, FY ${name}`);
    expect(r.months).toEqual([`${fy}-07`, `${fy + 1}-02`]);
    expect(r.warnings).toContain(`Months read as FY ${name} (from the file name)`);
  });
  it("else today's FY, and says so", () => {
    for (const fileName of ["spend.xlsx", "Report 10-11.xlsx", "Report 26-28.xlsx"]) {
      const r = readFy(book("Final Report"), { fileName, now: NOW });
      expect(r.label, fileName).toBe("FY spend, FY 2026-27");
      expect(r.months, fileName).toEqual(["2026-07", "2027-02"]);
      expect(r.warnings, fileName).toContain("Months read as FY 2026-27 (from today's date)");
    }
  });
});

describe("FY spend read errors", () => {
  it("needs the header row", () => {
    expect(() => readFy(open(makeXlsx([{ name: "2026-27 Final Report", rows: [["title"], ["nothing"]] }])))).toThrow(/header row/);
  });
  it("warns when the business summary table is missing", () => {
    const row = ["Savlon Soap", "TV", 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, null, 5];
    const r = readFy(open(makeXlsx([{ name: "2026-27 Final Report", rows: [["t"], ["Brand", "Media", "July'26"], row, ["Total"], ["Grand Total"]] }])));
    expect(r.warnings).toContain("Business summary table not found; used the standard business order");
  });
  it("reads a text number as its number, and warns on junk and on a row with amounts but no media", () => {
    const head = ["Brand", "Media", "July", "Aug", "Sep", "Oct", "Nov", "Dec", "Jan", "Feb", "Mar", "Apr", "May", "Jun", "Total", "FY 25-26"];
    const b = makeXlsx([{ name: "Final Report 2026-27", rows: [head,
      ["Savlon Soap", "TV", "1.5", "tbd", 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, null, 3],
      [null, null, 2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, null, 0]] }]);
    const r = readFy(open(b));
    expect(r.data.map((x) => [x.b, x.med, x.m[0], x.m[1]])).toEqual([["Savlon Soap", "TV", 1.5, 0]]);
    expect(r.warnings.slice(-3)).toEqual([
      "Row 2, Aug: 'tbd' is not a number, read as 0.",
      "Row 3: has amounts but no media, skipped.",
      "Fix it in Manual Entry after publishing.",
    ]);
  });
});
