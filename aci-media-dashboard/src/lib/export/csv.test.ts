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
    expect(csv.startsWith("﻿")).toBe(true);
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
});
