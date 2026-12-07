import { describe, expect, it } from "vitest";
import { reportCsv } from "./csv";
import type { Report } from "./report";

const R: Report = {
  title: "OOH Media Performance", subtitle: "Billboard sites", business: "Salt",
  filters: ["Business: Salt", "FY 2026-27"], downloadedOn: "2026-12-07",
  keys: [{ label: "Total sites", value: 40, unit: "sites", kind: "int" }, { label: "Share", value: 0.256, unit: "%", kind: "pct" }],
  tables: [{ title: "All billboard sites", columns: [{ heading: "Location", kind: "text" }, { heading: "Cost (BDT)", kind: "int" }], rows: [{ cells: ["Farmgate, Dhaka", 326094] }, { cells: ['He said "hi"', null] }, { cells: ["Total", 326094], total: true }] }],
};

describe("reportCsv", () => {
  const csv = reportCsv(R);
  it("starts with a BOM and uses CRLF", () => {
    expect(csv.startsWith("\uFEFF")).toBe(true);
    expect(csv.slice(1).split("\r\n")[0]).toBe("OOH Media Performance");
    expect(csv.includes("\n") && !/[^\r]\n/.test(csv)).toBe(true);
  });
  it("writes the header lines, key numbers and each table with a title", () => {
    const lines = csv.slice(1).split("\r\n");
    expect(lines.slice(0, 7)).toEqual(["OOH Media Performance", "Billboard sites", "Business: Salt", "FY 2026-27", "Downloaded 7 Dec 2026", "", "Key numbers"]);
    expect(lines).toContain("Total sites,40,sites");
    expect(lines).toContain("Share,25.6%,%");
    const t = lines.indexOf("All billboard sites");
    expect(lines[t - 1]).toBe("");
    expect(lines.slice(t + 1, t + 5)).toEqual(["Location,Cost (BDT)", '"Farmgate, Dhaka",326094', '"He said ""hi""",', "Total,326094"]);
  });
  it("prefixes text starting with a formula character with an apostrophe, never numbers or the en dash", () => {
    const bad: Report = {
      ...R, title: "=HYPERLINK(1)", subtitle: "@x", filters: ["+1", "-2"],
      keys: [{ label: "\tTab", value: -5, unit: "\rCR", kind: "int" }, { label: "a", value: "=1+1", unit: "u", kind: "text" }],
      tables: [{ title: "-t", columns: [{ heading: "=h", kind: "text" }, { heading: "N", kind: "int" }], rows: [{ cells: ["=cmd|' /C calc'!A0", -3] }, { cells: ["\u2013", Number.NaN] }, { cells: ["ok", Infinity] }] }],
    };
    const lines = reportCsv(bad).slice(1).split("\r\n");
    expect(lines.slice(0, 4)).toEqual(["'=HYPERLINK(1)", "'@x", "'+1", "'-2"]);
    expect(lines).toContain("'\tTab,-5,\"'\rCR\"");
    expect(lines).toContain("a,'=1+1,u");
    expect(lines).toContain("'-t");
    expect(lines).toContain("'=h,N");
    expect(lines).toContain("'=cmd|' /C calc'!A0,-3");
    expect(lines).toContain("\u2013,");
    expect(lines).toContain("ok,");
  });
});
