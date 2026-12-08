import { describe, expect, it } from "vitest";
import { BAR_LIMIT, KEYS_PER_SLIDE, ROW_LIMIT, SLIDE, TABLE_BOTTOM, TABLE_TOP, barNote, planPptx, tableNote } from "./pptx-plan";
import type { Measure } from "./pdf-plan";
import type { Report, ReportTable } from "./report";

const m: Measure = { width: (t, size, bold) => t.length * size * (bold ? 0.55 : 0.5) };
const table = (rows: number, opts: Partial<ReportTable> = {}): ReportTable => ({
  title: "Spend by brand",
  columns: [{ heading: "Brand", kind: "text" }, { heading: "Spend (BDT Mn)", kind: "dec" }],
  rows: Array.from({ length: rows }, (_, i) => ({ cells: [`Brand ${i + 1}`, i + 0.5] })),
  ...opts,
});
const report = (over: Partial<Report> = {}): Report => ({
  title: "ATL Media Performance", subtitle: "Sub", business: null, filters: ["FY 2025-26"], downloadedOn: "2026-12-08",
  keys: [], tables: [], charts: [], ...over,
});

describe("notes", () => {
  it("rows, columns and both, with commas", () => {
    expect(tableNote(15, 1280, 2, 2)).toBe("First 15 of 1,280 rows. Full list in the Excel download.");
    expect(tableNote(3, 3, 10, 22)).toBe("10 of 22 columns. All columns in the Excel download.");
    expect(tableNote(15, 128, 10, 22)).toBe("First 15 of 128 rows and 10 of 22 columns. Everything is in the Excel download.");
    expect(tableNote(3, 3, 2, 2)).toBeNull();
    expect(barNote(15, 40)).toBe("First 15 of 40 items. Full list in the Excel download.");
    expect(barNote(9, 9)).toBeNull();
  });
});

describe("planPptx", () => {
  it("starts with the cover and the footer names the business or All businesses", () => {
    const p = planPptx(report({ business: "Salt" }), m);
    expect(p.slides[0]).toEqual({ kind: "cover", title: "ATL Media Performance", subtitle: "Sub", business: "Salt", filters: ["FY 2025-26"], downloaded: "Downloaded 8 Dec 2026" });
    expect(p.footerLeft).toBe("Media Mind · ATL Media Performance · Salt");
    expect(planPptx(report(), m).footerLeft).toBe("Media Mind · ATL Media Performance · All businesses");
  });

  it("puts at most 8 keys per slide and none without keys", () => {
    const keys = Array.from({ length: 11 }, (_, i) => ({ label: `K${i}`, value: 1234.5, unit: "BDT Mn", kind: "dec" as const }));
    const kinds = planPptx(report({ keys }), m).slides.map((s) => s.kind);
    expect(kinds).toEqual(["cover", "keys", "keys"]);
    const first = planPptx(report({ keys }), m).slides[1];
    expect(first.kind === "keys" && first.keys.length).toBe(8);
    expect(first.kind === "keys" && first.keys[0]).toEqual({ label: "K0", value: "1,234.50", unit: "BDT Mn" });
    expect(planPptx(report(), m).slides.map((s) => s.kind)).toEqual(["cover"]);
  });

  it("one slide per chart then per table, in order, skipping empty ones", () => {
    const r = report({
      tables: [table(3, { title: "A" }), table(0, { title: "Empty" }), table(2, { title: "B" })],
      charts: [{ title: "C1", unit: "BDT Mn", kind: "bars", table: 0, label: 0, series: [1] },
               { title: "C2", unit: "BDT Mn", kind: "bars", table: 1, label: 0, series: [1] }],
    });
    const s = planPptx(r, m).slides;
    expect(s.map((x) => x.kind)).toEqual(["cover", "chart", "table", "table"]);
    expect(s[2].kind === "table" && s[2].title).toBe("A");
    expect(s[3].kind === "table" && s[3].title).toBe("B");
  });

  it("caps a table at 15 non-total rows, keeps the totals, and says so", () => {
    const t = table(40);
    t.rows.push({ cells: ["Total", 999], total: true });
    const s = planPptx(report({ tables: [t] }), m).slides[1];
    if (s.kind !== "table") throw new Error("table slide");
    expect(s.rows.filter((r) => !r.total)).toHaveLength(ROW_LIMIT);
    expect(s.rows.at(-1)).toMatchObject({ total: true, cells: ["Total", "999.00"] });
    expect(s.note).toBe("First 15 of 40 rows. Full list in the Excel download.");
  });

  it("shows main columns only and right-aligns numbers", () => {
    const t: ReportTable = {
      title: "Wide", main: ["Brand", "Spend (BDT Mn)"],
      columns: [{ heading: "Brand", kind: "text" }, { heading: "Note", kind: "text" }, { heading: "Spend (BDT Mn)", kind: "dec" }],
      rows: [{ cells: ["Lux", "x", 2] }],
    };
    const s = planPptx(report({ tables: [t] }), m).slides[1];
    if (s.kind !== "table") throw new Error("table slide");
    expect(s.columns.map((c) => [c.heading, c.align])).toEqual([["Brand", "left"], ["Spend (BDT Mn)", "right"]]);
    expect(s.note).toBe("2 of 3 columns. All columns in the Excel download.");
  });

  it("left-aligns a serial column and shows it without a comma", () => {
    const t: ReportTable = {
      title: "Sheet",
      columns: [{ heading: "SL", kind: "serial" }, { heading: "Lines", kind: "int" }],
      rows: [{ cells: [2718, 2718] }],
    };
    const s = planPptx(report({ tables: [t] }), m).slides[1];
    if (s.kind !== "table") throw new Error("table slide");
    expect(s.columns.map((c) => [c.heading, c.align])).toEqual([["SL", "left"], ["Lines", "right"]]);
    expect(s.rows[0].cells).toEqual(["2718", "2,718"]);
  });

  it("fills the content width and steps the size down for a wide table, never under 8", () => {
    const narrow = planPptx(report({ tables: [table(3)] }), m).slides[1];
    if (narrow.kind !== "table") throw new Error("table slide");
    expect(narrow.size).toBe(12);
    const sum = narrow.columns.reduce((a, c) => a + c.width, 0);
    expect(sum).toBeCloseTo(SLIDE.width - 2 * SLIDE.margin, 3);
    const cols = Array.from({ length: 17 }, (_, i) => ({ heading: `Month number ${i + 1} (BDT Mn)`, kind: "dec" as const }));
    const wide: ReportTable = { title: "Months", columns: cols, rows: [{ cells: cols.map(() => 1234567.89) }] };
    const w = planPptx(report({ tables: [wide] }), m).slides[1];
    if (w.kind !== "table") throw new Error("table slide");
    expect(w.size).toBeLessThan(12);
    expect(w.size).toBeGreaterThanOrEqual(8);
  });

  it("drops rows at 8 pt when 15 tall rows do not fit, and the note says the real count", () => {
    const long = "word ".repeat(120).trim();
    const t: ReportTable = { title: "Tall", columns: [{ heading: "Text", kind: "text" }], rows: Array.from({ length: 15 }, () => ({ cells: [long] })) };
    const s = planPptx(report({ tables: [t] }), m).slides[1];
    if (s.kind !== "table") throw new Error("table slide");
    expect(s.size).toBe(8);
    const used = s.headerHeight + s.rows.reduce((a, r) => a + r.height, 0);
    expect(used).toBeLessThanOrEqual(TABLE_BOTTOM - TABLE_TOP + 1e-9);
    expect(s.rows.length).toBeLessThan(15);
    expect(s.rows.length).toBeGreaterThanOrEqual(1);
    expect(s.note).toBe(`First ${s.rows.length} of 15 rows. Full list in the Excel download.`);
  });

  it("builds chart series without total rows, with colours, format and the bar cap", () => {
    const t = table(40);
    t.rows.push({ cells: ["Total", 1], total: true });
    const s = planPptx(report({ tables: [t], charts: [{ title: "By brand", unit: "BDT Mn", kind: "bars", table: 0, label: 0, series: [1], colors: ["#f59e0b"] }] }), m).slides[1];
    if (s.kind !== "chart") throw new Error("chart slide");
    expect(s.labels).toHaveLength(BAR_LIMIT);
    expect(s.labels[0]).toBe("Brand 1");
    expect(s.series).toEqual([{ name: "Spend (BDT Mn)", color: "#f59e0b", values: t.rows.slice(0, 15).map((r) => r.cells[1] as number) }]);
    expect(s.format).toBe("#,##0.00");
    expect(s.note).toBe("First 15 of 40 items. Full list in the Excel download.");
    expect(s.pointColors).toBeNull();
  });

  it("columns and lines are not capped; dates become labels; nulls become 0; label colours become point colours", () => {
    const t: ReportTable = {
      title: "By month", columns: [{ heading: "Month", kind: "date" }, { heading: "GRP", kind: "int" }],
      rows: Array.from({ length: 20 }, (_, i) => ({ cells: [`2026-${String((i % 12) + 1).padStart(2, "0")}-01`, i === 0 ? null : i] })),
    };
    const s = planPptx(report({ tables: [t], charts: [{ title: "GRP", unit: "GRP", kind: "lines", table: 0, label: 0, series: [1] }] }), m).slides[1];
    if (s.kind !== "chart") throw new Error("chart slide");
    expect(s.labels).toHaveLength(20);
    expect(s.labels[0]).toBe("1 Jan 2026");
    expect(s.series[0].values[0]).toBe(0);
    expect(s.format).toBe("#,##0");
    expect(s.note).toBeNull();
    const st: ReportTable = { title: "Status", columns: [{ heading: "Status", kind: "text" }, { heading: "Bills", kind: "int" }], rows: [{ cells: ["Paid", 3] }, { cells: ["Awaiting", 2] }] };
    const b = planPptx(report({ tables: [st], charts: [{ title: "S", unit: "bills", kind: "bars", table: 0, label: 0, series: [1], labelColors: ["#16a34a", null] }] }), m).slides[1];
    if (b.kind !== "chart") throw new Error("chart slide");
    expect(b.pointColors).toEqual(["#16a34a", b.series[0].color]);
  });
});
