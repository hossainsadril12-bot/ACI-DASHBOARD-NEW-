import { describe, expect, it } from "vitest";
import type { Report } from "./report";
import { planPdf } from "./pdf-plan";
import { pdfMeasure, reportPdf, seriesColor } from "./pdf";

const rows = (n: number) => Array.from({ length: n }, (_, i) => ({ cells: [`Brand ${i + 1}`, (i + 1) * 0.75, (i + 1) * 0.25] }));
const rep = (extra: Partial<Report> = {}): Report => ({
  title: "Home", subtitle: "FY 2026-27 so far", business: "Salt", filters: ["Business: Salt", "FY 2026-27"], downloadedOn: "2026-12-07",
  keys: [{ label: "Spend to date", value: 39.3271, unit: "BDT Mn", kind: "dec" }, { label: "TV share", value: 0.41, unit: "", kind: "pct" }],
  tables: [{ title: "Spend by month", columns: [{ heading: "Month", kind: "text" }, { heading: "TV (BDT Mn)", kind: "dec" }, { heading: "OOH (BDT Mn)", kind: "dec" }], rows: rows(12) }],
  charts: [
    { title: "Monthly spend by media", unit: "BDT Mn", kind: "columns", table: 0, label: 0, series: [1, 2] },
    { title: "Spend trend", unit: "BDT Mn", kind: "lines", table: 0, label: 0, series: [1] },
    { title: "By brand", unit: "BDT Mn", kind: "bars", table: 0, label: 0, series: [1], labelColors: rows(12).map(() => "#123456") },
  ],
  ...extra,
});
const text = (b: Buffer) => b.toString("latin1");
/** pdfkit 0.21 writes the info strings as separate objects: "/Title 14 0 R" and "14 0 obj (Home) endobj". */
const infoTitle = (b: Buffer) => {
  const ref = text(b).match(/\/Title (\d+) 0 R/);
  return ref ? text(b).match(new RegExp(`\\n${ref[1]} 0 obj\\n\\((.*)\\)\\nendobj`))?.[1] : undefined;
};
const pageCount = (b: Buffer) => (text(b).match(/\/Type \/Page\b/g) ?? []).length;

describe("reportPdf", () => {
  it("is a real PDF with the title in its info and as many pages as the plan", async () => {
    const r = rep({ tables: [{ ...rep().tables[0], rows: rows(400) }] });
    const b = await reportPdf(r);
    expect(text(b).startsWith("%PDF-")).toBe(true);
    expect(text(b).trimEnd().endsWith("%%EOF")).toBe(true);
    expect(infoTitle(b)).toBe("Home");
    expect(pageCount(b)).toBeGreaterThan(1);
    expect(pageCount(b)).toBe(planPdf(r, await pdfMeasure()).pages.length);
  });
  it("embeds DM Sans, and Noto Sans Bengali only when a text has Bangla letters", async () => {
    const plain = text(await reportPdf(rep()));
    expect(plain).toMatch(/\/BaseFont \/[A-Z]{6}\+DMSans/);
    expect(plain).not.toMatch(/NotoSansBengali/);
    expect(plain).not.toMatch(/Helvetica/);
    const danda = text(await reportPdf(rep({ business: "লবণ।" })));
    expect(danda).toMatch(/\/BaseFont \/[A-Z]{6}\+NotoSansBengali/);
    const onlyDanda = text(await reportPdf(rep({ subtitle: "a।b" })));
    expect(onlyDanda).toMatch(/\/BaseFont \/[A-Z]{6}\+NotoSansBengali/);
    const bangla = text(await reportPdf(rep({ business: "লবণ", filters: ["Business: লবণ"] })));
    expect(bangla).toMatch(/\/BaseFont \/[A-Z]{6}\+NotoSansBengali/);
  });
  it("draws an empty report as one page", async () => {
    expect(pageCount(await reportPdf(rep({ keys: [], tables: [], charts: [] })))).toBe(1);
  });
});

describe("seriesColor", () => {
  const c = { title: "C", unit: "", kind: "columns" as const, table: 0, label: 0, series: [1, 2] };
  it("uses the named medium colours, then the chart's colours, then the palette", () => {
    expect(seriesColor(c, "TV (BDT Mn)", 0)).toBe("#0d9488");
    expect(seriesColor(c, "OOH", 1)).toBe("#0284c7");
    expect(seriesColor({ ...c, colors: ["#abcdef", null] }, "Salt", 0)).toBe("#abcdef");
    expect(seriesColor(c, "Salt (BDT Mn)", 0)).toBe("#5b4bd8");
    expect(seriesColor(c, "Hygiene (BDT Mn)", 1)).toBe("#2bb3a3");
  });
});
