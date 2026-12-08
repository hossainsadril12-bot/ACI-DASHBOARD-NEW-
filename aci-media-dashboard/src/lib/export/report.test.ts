import { describe, expect, it } from "vitest";
import { chartProblems, downloadedLine, mainColumnIndexes, reportFileName, sheetNames, type Report, type ReportTable } from "./report";

const table: ReportTable = {
  title: "Spend by month",
  columns: [{ heading: "Month", kind: "text" }, { heading: "TV (BDT Mn)", kind: "dec" }, { heading: "Share", kind: "pct" }],
  rows: [{ cells: ["Jul'26", 1.5, 0.2] }, { cells: ["Total", 1.5, 0.2], total: true }],
};
const base: Report = { title: "Home", subtitle: "", business: null, filters: [], downloadedOn: "2026-12-07", keys: [], tables: [table] };

describe("reportFileName pdf", () => {
  it("takes pdf as an extension", () => {
    expect(reportFileName({ title: "OOH Media Performance", business: "Salt", downloadedOn: "2026-12-07" }, "pdf"))
      .toBe("MediaMind_OOH-Media-Performance_Salt_2026-12-07.pdf");
  });
});

describe("chartProblems", () => {
  it("is empty for a report with no charts and for a correct chart", () => {
    expect(chartProblems(base)).toEqual([]);
    expect(chartProblems({ ...base, charts: [{ title: "Monthly", unit: "BDT Mn", kind: "columns", table: 0, label: 0, series: [1, 2] }] })).toEqual([]);
  });
  it("names each problem: missing table, bad label column, text series, no series, wrong colour counts", () => {
    const c = { title: "C", unit: "", kind: "bars" as const, table: 0, label: 0, series: [1] };
    expect(chartProblems({ ...base, charts: [{ ...c, table: 3 }] })).toEqual(['Chart "C": table 3 does not exist']);
    expect(chartProblems({ ...base, charts: [{ ...c, label: 1 }] })).toEqual(['Chart "C": label column 1 is not text or date']);
    expect(chartProblems({ ...base, charts: [{ ...c, series: [0] }] })).toEqual(['Chart "C": series column 0 is not a number column']);
    expect(chartProblems({ ...base, charts: [{ ...c, series: [] }] })).toEqual(['Chart "C": no series']);
    expect(chartProblems({ ...base, charts: [{ ...c, colors: [null, null] }] })).toEqual(['Chart "C": 2 colours for 1 series']);
    expect(chartProblems({ ...base, charts: [{ ...c, labelColors: ["#000000", "#111111"] }] })).toEqual(['Chart "C": 2 label colours for 1 rows']);
    expect(chartProblems({ ...base, charts: [{ ...c, series: [1, 2], labelColors: ["#000000"] }] })).toEqual(['Chart "C": label colours need one series']);
  });
});

describe("mainColumnIndexes", () => {
  it("is every column when main is absent, else the main headings in table order, skipping unknown headings", () => {
    expect(mainColumnIndexes(table)).toEqual([0, 1, 2]);
    expect(mainColumnIndexes({ ...table, main: ["Share", "Month", "Nope"] })).toEqual([0, 2]);
  });
});

describe("reportFileName", () => {
  it("names a PowerPoint file with .pptx", () => {
    expect(reportFileName({ title: "OOH Media Performance", business: null, downloadedOn: "2026-12-08" }, "pptx"))
      .toBe("MediaMind_OOH-Media-Performance_All_2026-12-08.pptx");
  });
  it("joins title words, business and date", () => {
    expect(reportFileName({ title: "OOH Media Performance", business: "Salt", downloadedOn: "2026-12-07" }, "xlsx")).toBe("MediaMind_OOH-Media-Performance_Salt_2026-12-07.xlsx");
  });
  it("says All with no business and drops unsafe characters", () => {
    expect(reportFileName({ title: "Billing: 22-column sheet / FY", business: null, downloadedOn: "2026-12-07" }, "csv")).toBe("MediaMind_Billing-22-column-sheet-FY_All_2026-12-07.csv");
    expect(reportFileName({ title: "Home", business: "Hygiene & Care (BD)", downloadedOn: "2026-12-07" }, "csv")).toBe("MediaMind_Home_Hygiene-Care-BD_2026-12-07.csv");
  });
});

describe("sheetNames", () => {
  it("cuts to 31, strips forbidden characters, keeps names unique and never returns Summary", () => {
    const out = sheetNames(["A very long table title that goes on and on", "A very long table title that goes on and on", "Spend [BDT]: a/b", "Summary", ""]);
    expect(out.every((n) => n.length <= 31 && !/[[\]:*?/\\]/.test(n))).toBe(true);
    expect(new Set(out.map((n) => n.toLowerCase())).size).toBe(out.length);
    expect(out.map((n) => n.toLowerCase())).not.toContain("summary");
    expect(out[2]).toBe("Spend BDT a b");
    expect(out[4]).toBe("Table 5");
  });
  it("trims apostrophes and reserves History", () => {
    const out = sheetNames(["'Quoted'", "History", "history", "''"]);
    expect(out).toEqual(["Quoted", "History 2", "history 3", "Table 4"]);
  });
});

describe("downloadedLine", () => {
  it("writes the day in words", () => expect(downloadedLine("2026-12-07")).toBe("Downloaded 7 Dec 2026"));
});
