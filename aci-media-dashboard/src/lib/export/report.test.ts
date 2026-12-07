import { describe, expect, it } from "vitest";
import { downloadedLine, reportFileName, sheetNames } from "./report";

describe("reportFileName", () => {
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
