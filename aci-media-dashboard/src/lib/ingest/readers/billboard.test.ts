import { describe, expect, it } from "vitest";
import { DEFAULT_BILL_COLORS, DEFAULT_BILL_STATUSES, billboardLabel, businessGroup, legendHex, readBillboard, type BillboardData } from "./billboard";
import { READER_NEEDS_STYLES } from "./index";
import { ReadError } from "../read-result";
import { openWorkbook } from "../workbook";
import { answerKey, clientFile, hasClientFiles, makeXlsx } from "../test-workbooks";

describe.skipIf(!hasClientFiles)("Billboard billing: the real file", () => {
  const FILE = "Billboard_Billing_Status_Updated_10th_Nov26.xlsx";
  const r = hasClientFiles ? readBillboard(openWorkbook(new Uint8Array(clientFile(FILE)), { styles: true })) : null;

  it("equals his built-in data, statuses read from the row colours (plus our raw text for unreadable Submit and Payment Request dates)", () => {
    // sbR and prR are ours: his data has no place for the text of a date he could not read.
    // legendColors is ours too: his data keeps the legend's names only.
    const rows = r!.data.rows.map((b) => { const o = { ...b }; delete o.sbR; delete o.prR; return o; });
    const data = { ...r!.data, rows };
    delete data.legendColors;
    expect(data).toEqual(answerKey<BillboardData>("billboard.json"));
    expect(r!.label).toBe("Billboard billing, 169 bills");
  });

  it("keeps the text of the 18 Payment Request cells that hold place names, and of any unreadable Submit date", () => {
    const ws = openWorkbook(new Uint8Array(clientFile(FILE))).sheet(0)!;
    // His cells under Submit Date (column 12) and Payment Request Date (column 13) that hold words, not dates.
    const words = (c: number) => {
      const out: string[] = [];
      for (let row = 9; row <= ws.maxRow; row++) { const v = ws.v(row, c); if (typeof v === "string" && /[a-z]/i.test(v)) out.push(v.trim()); }
      return out.sort();
    };
    const his = words(13);
    expect(his).toHaveLength(18); // positive control: his place-name cells were found
    expect(his).toContain("Amborkhana, Sylhet");
    const prR = r!.data.rows.flatMap((b) => (b.prR ? [b.prR] : [])).sort();
    expect(prR).toEqual(his);
    expect(r!.data.rows.filter((b) => b.prR).every((b) => b.pr === null)).toBe(true);
    expect(r!.data.rows.flatMap((b) => (b.sbR ? [b.sbR] : [])).sort()).toEqual(words(12));
  });
});
describe.skipIf(!hasClientFiles)("Billboard billing: his legend colours", () => {
  const FILE = "Billboard_Billing_Status_Updated_10th_Nov26.xlsx";
  it("keeps each of his 5 statuses' colour from his legend cells, as #rrggbb", () => {
    const ws = openWorkbook(new Uint8Array(clientFile(FILE)), { styles: true }).sheet(0)!;
    // His legend, read straight from the cells: above the "SL" header row, a filled cell in column A, its words in column B.
    // Bounded: his header sits in the first rows, so a missing "SL" fails here instead of looping.
    let hr = 1;
    while (hr <= 20 && String(ws.v(hr, 1) ?? "").trim().toUpperCase() !== "SL") hr++;
    expect(hr, 'his "SL" header row is in the first 20 rows').toBeLessThanOrEqual(20);
    const his: Record<string, string> = {};
    for (let row = 1; row < hr; row++) {
      const fill = ws.cell(row, 1).fill, name = String(ws.v(row, 2) ?? "").trim();
      if (fill && name) his[name] = `#${fill.toLowerCase()}`;
    }
    expect(Object.keys(his)).toHaveLength(5); // positive control: his five legend cells were found
    for (const hex of Object.values(his)) expect(hex).toMatch(/^#[0-9a-f]{6}$/);
    const r = readBillboard(openWorkbook(new Uint8Array(clientFile(FILE)), { styles: true }));
    expect(r.data.legendColors).toEqual(his);
    expect(Object.keys(r.data.legendColors!)).toEqual(r.data.legend);
  });
});
describe("Billboard legend colours", () => {
  it("accepts six hex digits only, written back as lower-case #rrggbb", () => {
    expect(legendHex("FFFF00")).toBe("#ffff00");
    expect(legendHex("00b0F0")).toBe("#00b0f0");
    for (const bad of ["", "FFF", "FFFF000", "GGGGGG", "#FFFF00", "FFFF00;", "red", "url(x)", null, undefined, 16776960]) {
      expect(legendHex(bad as unknown), String(bad)).toBeNull();
    }
  });
  it("a file with no legend gets his five standard colours, as his reader matches the rows to them", () => {
    const head = ["SL", "Name of the Media/ Vendor", "Purchase Order", "Bill No", "PO Amount", "Bill Amount"];
    const r = readBillboard(openWorkbook(new Uint8Array(makeXlsx([{ name: "S", rows: [head, [1, "Vendor", "PO", "B1", 10, 10]] }])), { styles: true }));
    expect(r.data.legendColors).toEqual(DEFAULT_BILL_COLORS);
    expect(DEFAULT_BILL_COLORS).toEqual({
      "Payment Done": "#ffff00", "Cheque in Hand": "#00b0f0", "Finance/Audit": "#fbd4b4", "Bill Error/DOC Problem": "#ff0000", "Cheque in Counter": "#00b050",
    });
  });
});
describe("Billboard unreadable dates", () => {
  const head = ["SL", "Name of the Media/ Vendor", "Purchase Order", "Bill No", "PO Amount", "Bill Amount", "Bill Difference", "Start Date", "End Date", "Business", "Brand", "Submit Date", "Payment Request Date"];
  const read = (sb: string, pr: string) =>
    readBillboard(openWorkbook(new Uint8Array(makeXlsx([{ name: "S", rows: [head, [1, "Vendor", "PO", "B1", 10, 10, 0, "", "", "Salt", "ACI Salt", sb, pr]] }])), { styles: true })).data.rows[0];
  it("keeps the text of a Submit or Payment Request date it can't read, and none for a date it can", () => {
    expect(read("Sometime", "Amborkhana, Sylhet")).toMatchObject({ sb: null, sbR: "Sometime", pr: null, prR: "Amborkhana, Sylhet" });
    expect(read("05.09.2026", "")).toMatchObject({ sb: "2026-09-05", sbR: null, pr: null, prR: null });
  });
});
describe("Billboard upload checks", () => {
  const head = ["SL", "Name of the Media/ Vendor", "Purchase Order", "Bill No", "PO Amount", "Bill Amount", "Bill Difference"];
  it("reads '12,000' as 12000 and warns on junk, an empty PO amount and a nameless row with amounts", () => {
    const rows = [head,
      [1, "Vendor A", "PO1", "B1", "12,000", 10, 0],
      [2, "Vendor B", "PO2", "B2", 10, "pending", 0],
      [3, "Vendor C", "PO3", "B3", null, 10, 0],
      [null, null, "PO4", "B4", 500, null, null]];
    const r = readBillboard(openWorkbook(new Uint8Array(makeXlsx([{ name: "S", rows }])), { styles: true }));
    expect(r.data.rows.map((x) => x.poa)).toEqual([12000, 10, 0]);
    expect(r.warnings.slice(-4)).toEqual([
      "Row 3, Bill Amount: 'pending' is not a number, read as 0.",
      "Row 5: has amounts but no vendor, skipped.",
      "Row 4: PO Amount is empty, read as 0.",
      "Fix it in Manual Entry after publishing.",
    ]);
  });
});
describe("Billboard billing read errors", () => {
  it("needs the header row", () => {
    expect(() => readBillboard(openWorkbook(new Uint8Array(makeXlsx([{ name: "S", rows: [["Billboard Billing Status"]] }])), { styles: true })))
      .toThrow(new ReadError('The header row ("SL · Name of the Media/ Vendor · …") wasn\'t found.'));
  });
});
describe("Billboard registration", () => {
  it("needs styles", () => {
    expect(READER_NEEDS_STYLES).toEqual(new Set(["billboard"]));
  });
});

describe("Billboard shared helpers", () => {
  it("has his five standard statuses in his legend order", () => {
    expect(DEFAULT_BILL_STATUSES).toEqual(["Payment Done", "Cheque in Hand", "Finance/Audit", "Bill Error/DOC Problem", "Cheque in Counter"]);
  });
  it("groups a business as Toiletries, Hygiene or Salt, else Others", () => {
    expect(["Toiletries", "Hygiene", "Salt", "AI", "Foods", ""].map(businessGroup)).toEqual(["Toiletries", "Hygiene", "Salt", "Others", "Others", "Others"]);
  });
  it("labels the dataset by its bill count, as the reader does", () => {
    expect(billboardLabel(169)).toBe("Billboard billing, 169 bills");
  });
});
