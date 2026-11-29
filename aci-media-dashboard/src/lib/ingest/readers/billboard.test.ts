import { describe, expect, it } from "vitest";
import { DEFAULT_BILL_STATUSES, billboardLabel, businessGroup, readBillboard, type BillboardData } from "./billboard";
import { READER_NEEDS_STYLES } from "./index";
import { ReadError } from "../read-result";
import { openWorkbook } from "../workbook";
import { answerKey, clientFile, hasClientFiles, makeXlsx } from "../test-workbooks";

describe.skipIf(!hasClientFiles)("Billboard billing: the real file", () => {
  const FILE = "Billboard_Billing_Status_Updated_10th_Nov26.xlsx";
  const r = hasClientFiles ? readBillboard(openWorkbook(new Uint8Array(clientFile(FILE)), { styles: true })) : null;

  it("equals his built-in data, statuses read from the row colours (plus our raw text for unreadable Submit and Payment Request dates)", () => {
    // sbR and prR are ours: his data has no place for the text of a date he could not read.
    const rows = r!.data.rows.map((b) => { const o = { ...b }; delete o.sbR; delete o.prR; return o; });
    expect({ ...r!.data, rows }).toEqual(answerKey<BillboardData>("billboard.json"));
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
describe("Billboard unreadable dates", () => {
  const head = ["SL", "Name of the Media/ Vendor", "Purchase Order", "Bill No", "PO Amount", "Bill Amount", "Bill Difference", "Start Date", "End Date", "Business", "Brand", "Submit Date", "Payment Request Date"];
  const read = (sb: string, pr: string) =>
    readBillboard(openWorkbook(new Uint8Array(makeXlsx([{ name: "S", rows: [head, [1, "Vendor", "PO", "B1", 10, 10, 0, "", "", "Salt", "ACI Salt", sb, pr]] }])), { styles: true })).data.rows[0];
  it("keeps the text of a Submit or Payment Request date it can't read, and none for a date it can", () => {
    expect(read("Sometime", "Amborkhana, Sylhet")).toMatchObject({ sb: null, sbR: "Sometime", pr: null, prR: "Amborkhana, Sylhet" });
    expect(read("05.09.2026", "")).toMatchObject({ sb: "2026-09-05", sbR: null, pr: null, prR: null });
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
