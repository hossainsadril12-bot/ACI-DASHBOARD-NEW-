import * as XLSX from "xlsx";
import { describe, expect, it } from "vitest";
import { reportCsv } from "./csv";
import { reportXlsx } from "./xlsx";
import type { Report } from "./report";

const R: Report = {
  title: "OOH Media Performance", subtitle: "Billboard sites", business: null,
  filters: ["Business: All", "FY 2026-27"], downloadedOn: "2026-12-07",
  keys: [{ label: "FY cost", value: 12.345, unit: "BDT Mn", kind: "dec" }],
  tables: [
    { title: "All billboard sites", columns: [{ heading: "Location", kind: "text" }, { heading: "Cost (BDT)", kind: "int" }, { heading: "Share", kind: "pct" }, { heading: "Start", kind: "date" }],
      rows: [{ cells: ["Farmgate", 326094, 0.25, "2026-07-01"] }, { cells: ["Total", 326094, 1, null], total: true }] },
    { title: "All billboard sites", columns: [{ heading: "X", kind: "text" }], rows: [] },
  ],
};
const bytes = reportXlsx(R);
const wb = XLSX.read(bytes, { type: "array", cellDates: false, cellNF: true });
const xml = (path: string) => {
  const z = XLSX.CFB.read(Buffer.from(bytes), { type: "buffer" });
  const e = z.FileIndex.find((_f: unknown, i: number) => z.FullPaths[i].endsWith(path));
  return Buffer.from(e!.content as Uint8Array).toString("utf8");
};

describe("reportXlsx", () => {
  it("has Summary first, then one unique sheet per table", () => {
    expect(wb.SheetNames).toEqual(["Summary", "All billboard sites", "All billboard sites 2"]);
  });
  it("writes the summary lines and the key numbers", () => {
    const rows = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets.Summary, { header: 1, blankrows: true });
    expect(rows.slice(0, 5).map((r) => r[0])).toEqual(["OOH Media Performance", "Billboard sites", "Business: All", "FY 2026-27", "Downloaded 7 Dec 2026"]);
    expect(rows).toContainEqual(["Key number", "Value", "Unit"]);
    expect(rows).toContainEqual(["FY cost", 12.345, "BDT Mn"]);
  });
  it("keeps numbers as numbers, percent as a fraction, dates as dates", () => {
    const s = wb.Sheets["All billboard sites"];
    expect(s.B2.t).toBe("n"); expect(s.B2.v).toBe(326094);
    expect(s.C2.v).toBe(0.25); expect(s.C2.z).toBe("0.0%");
    expect(s.D2.t).toBe("n"); expect(XLSX.SSF.format("yyyy-mm-dd", s.D2.v)).toBe("2026-07-01");
  });
  it("writes dec4 with four decimals in Excel and the raw number in CSV", () => {
    const e: Report = { ...R, tables: [{ title: "T", columns: [{ heading: "Latitude", kind: "dec4" }], rows: [{ cells: [23.81234567] }] }] };
    const w = XLSX.read(reportXlsx(e), { type: "array", cellNF: true });
    expect(w.Sheets.T.A2.v).toBe(23.81234567);
    expect(w.Sheets.T.A2.z).toBe("0.0000");
    expect(reportCsv(e)).toContain("23.812346");
  });
  it("writes a serial as a number with no thousands comma in Excel and CSV", () => {
    const e: Report = {
      ...R,
      tables: [{ title: "T", columns: [{ heading: "SL", kind: "serial" }], rows: [{ cells: [2718] }, { cells: [2719], total: true }] }],
    };
    const w = XLSX.read(reportXlsx(e), { type: "array", cellNF: true });
    expect(w.Sheets.T.A2.v).toBe(2718);
    expect(w.Sheets.T.A2.t).toBe("n");
    expect(w.Sheets.T.A2.z).toBe("0");
    expect(w.Sheets.T.A3.z).toBe("0");
    expect(reportCsv(e)).toContain("\r\n2718\r\n");
  });
  it("bolds the heading and total rows and freezes the heading row", () => {
    const sheet = xml("xl/worksheets/sheet2.xml");
    expect(sheet).toContain('<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/>');
    expect(xml("xl/styles.xml")).toContain("<b/>");
    const styleOf = (ref: string) => sheet.match(new RegExp(`<c r="${ref}"[^>]* s="(\\d+)"`))?.[1];
    expect(styleOf("A1")).toBe(styleOf("A3")); // heading and total share the bold text style
    expect(styleOf("A2")).not.toBe(styleOf("A1"));
  });
  it("escapes XML in text", () => {
    const b = reportXlsx({ ...R, title: "A & B <c>", tables: [] });
    const w = XLSX.read(b, { type: "array" });
    expect(XLSX.utils.sheet_to_json<unknown[]>(w.Sheets.Summary, { header: 1 })[0][0]).toBe("A & B <c>");
  });
  it("handles empty and zero-column tables without a cols element", () => {
    const e: Report = { ...R, tables: [{ title: "Empty", columns: [{ heading: "A", kind: "text" }], rows: [] }, { title: "Zero", columns: [], rows: [] }] };
    const b = reportXlsx(e);
    const w = XLSX.read(b, { type: "array" });
    expect(w.SheetNames).toEqual(["Summary", "Empty", "Zero"]);
    const z = XLSX.CFB.read(Buffer.from(b), { type: "buffer" });
    const i = z.FullPaths.findIndex((f: string) => f.endsWith("sheet3.xml"));
    expect(Buffer.from(z.FileIndex[i].content as Uint8Array).toString("utf8")).not.toContain("<cols>");
  });
  it("writes an empty cell for NaN and Infinity", () => {
    const e: Report = { ...R, keys: [{ label: "k", value: Number.NaN, unit: "u", kind: "dec" }], tables: [{ title: "T", columns: [{ heading: "N", kind: "int" }], rows: [{ cells: [Infinity] }] }] };
    const w = XLSX.read(reportXlsx(e), { type: "array" });
    expect(w.Sheets.T.A2).toBeUndefined();
    expect(w.Sheets.Summary.B8).toBeUndefined();
  });
  it("strips control characters and lone surrogates but keeps emoji", () => {
    const e: Report = { ...R, tables: [{ title: "T", columns: [{ heading: "A", kind: "text" }], rows: [{ cells: ["a\u0001b\uD800c\u{1F600}d"] }] }] };
    const w = XLSX.read(reportXlsx(e), { type: "array" });
    expect(w.Sheets.T.A2.v).toBe("abc\u{1F600}d");
  });
});
