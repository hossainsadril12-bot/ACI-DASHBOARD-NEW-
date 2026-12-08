import { describe, expect, it } from "vitest";
import type { Report, ReportTable } from "./report";
import { CONTENT_BOTTOM, CONTENT_WIDTH, PAGE, ROW_CAP, chartHeight, limitNote, planPdf, wrapText, type Measure, type PdfBlock } from "./pdf-plan";

const m: Measure = { width: (t, size, bold) => t.length * size * (bold ? 0.55 : 0.5) };
const rowsOf = (n: number, total = false) => Array.from({ length: n }, (_, i) => ({ cells: [`Row ${i + 1}`, i * 1000.5], total }));
const tbl = (rows: ReportTable["rows"], extra: Partial<ReportTable> = {}): ReportTable => ({
  title: "Bills", columns: [{ heading: "Name", kind: "text" }, { heading: "Amount (BDT)", kind: "dec" }], rows, ...extra,
});
const rep = (extra: Partial<Report> = {}): Report => ({
  title: "OOH Bill Details", subtitle: "Bills", business: null, filters: ["Business: All"], downloadedOn: "2026-12-07", keys: [], tables: [], ...extra,
});
const blocks = (p: ReturnType<typeof planPdf>) => p.pages.flatMap((pg) => pg.blocks);
const of = <K extends PdfBlock["kind"]>(p: ReturnType<typeof planPdf>, k: K) => blocks(p).filter((b): b is Extract<PdfBlock, { kind: K }> => b.kind === k);

describe("limitNote", () => {
  it("says rows, columns or both, with commas, and null when nothing is hidden", () => {
    expect(limitNote(200, 2956, 5, 5)).toBe("Showing 200 of 2,956 rows. The Excel download has them all.");
    expect(limitNote(10, 10, 10, 22)).toBe("Showing 10 of 22 columns. The Excel download has them all.");
    expect(limitNote(200, 2956, 10, 22)).toBe("Showing 200 of 2,956 rows and 10 of 22 columns. The Excel download has them all.");
    expect(limitNote(3, 3, 4, 4)).toBeNull();
  });
});

describe("wrapText", () => {
  it("breaks at spaces, breaks a too-long word by characters, keeps an empty line", () => {
    expect(wrapText("aa bb cc", 4 * 8 * 0.5, 8, false, m)).toEqual(["aa", "bb", "cc"]);
    expect(wrapText("aa bb", 5 * 8 * 0.5, 8, false, m)).toEqual(["aa bb"]);
    expect(wrapText("abcdefgh", 3 * 8 * 0.5, 8, false, m)).toEqual(["abc", "def", "gh"]);
    expect(wrapText("", 50, 8, false, m)).toEqual([""]);
  });
  it("is safe for a zero or negative width: one character per line", () => {
    expect(wrapText("abc", 0, 8, false, m)).toEqual(["a", "b", "c"]);
    expect(wrapText("abc", -5, 8, false, m)).toEqual(["a", "b", "c"]);
  });
});

describe("planPdf", () => {
  it("an empty report is one page with the header and the footer text", () => {
    const p = planPdf(rep({ business: "Salt" }), m);
    expect(p.pages).toHaveLength(1);
    expect(p.pages[0].blocks.map((b) => b.kind)).toEqual(["header"]);
    expect(p.footerLeft).toBe("Media Mind · OOH Bill Details · Salt");
    expect(planPdf(rep(), m).footerLeft).toBe("Media Mind · OOH Bill Details · All businesses");
  });
  it("lays filter chips out in the plan: one row is 84 high, each extra row adds 18, keys start below", () => {
    const one = of(planPdf(rep({ filters: ["A", "B"] }), m), "header")[0];
    expect(one.height).toBe(84);
    expect(one.chips).toHaveLength(1);
    expect(one.chips[0].map((c) => c.text)).toEqual(["A", "B"]);
    expect(one.chips[0][0].x).toBe(0);
    expect(one.chips[0][1].x).toBeCloseTo(one.chips[0][0].width + 6);
    expect(of(planPdf(rep({ filters: [] }), m), "header")[0]).toMatchObject({ height: 62, chips: [] });

    const filters = Array.from({ length: 30 }, (_, i) => `Filter number ${i + 1}: a rather long value`);
    const keys = [{ label: "K", value: 1, unit: "", kind: "dec" as const }];
    const p = planPdf(rep({ filters, keys }), m);
    const h = of(p, "header")[0];
    expect(h.chips.length).toBeGreaterThan(2);
    expect(h.height).toBe(84 + 18 * (h.chips.length - 1));
    expect(of(p, "keys")[0].y).toBeGreaterThanOrEqual(h.y + h.height);
    for (const row of h.chips) {
      const last = row[row.length - 1];
      expect(last.x + last.width).toBeLessThanOrEqual(CONTENT_WIDTH + 0.001);
    }
    expect(h.chips.flat().map((c) => c.text)).toEqual(filters);
  });
  it("cuts a single filter wider than the page with an ellipsis", () => {
    const h = of(planPdf(rep({ filters: ["x".repeat(500)] }), m), "header")[0];
    expect(h.chips[0][0].text.endsWith("…")).toBe(true);
    expect(h.chips[0][0].width).toBeLessThanOrEqual(CONTENT_WIDTH + 0.001);
  });
  it("puts key numbers in rows of up to 5", () => {
    const keys = Array.from({ length: 7 }, (_, i) => ({ label: `K${i}`, value: i, unit: "BDT Mn", kind: "dec" as const }));
    expect(of(planPdf(rep({ keys }), m), "keys").map((b) => b.keys.length)).toEqual([5, 2]);
  });
  it("caps rows at 200 non-total rows, keeps every total row, and notes it", () => {
    const rows = [...rowsOf(250), { cells: ["Total", 9], total: true }];
    const p = planPdf(rep({ tables: [tbl(rows)] }), m);
    const kept = of(p, "tableRows").flatMap((b) => b.rows);
    expect(kept.filter((r) => !r.total)).toHaveLength(ROW_CAP);
    expect(kept.at(-1)?.total).toBe(true);
    expect(of(p, "note").map((n) => n.text)).toEqual(["Showing 200 of 250 rows. The Excel download has them all."]);
  });
  it("shows only main columns, in table order, and notes it", () => {
    const t = tbl(rowsOf(3), { main: ["Amount (BDT)"] });
    const p = planPdf(rep({ tables: [t] }), m);
    expect(of(p, "tableRows")[0].columns).toEqual([1]);
    expect(of(p, "tableRows")[0].align).toEqual(["right"]);
    expect(of(p, "note")[0].text).toBe("Showing 1 of 2 columns. The Excel download has them all.");
  });
  it("left-aligns a serial column and shows it without a comma", () => {
    const t = { title: "Sheet", columns: [{ heading: "SL", kind: "serial" as const }], rows: [{ cells: [2718] }] };
    const p = planPdf(rep({ tables: [t] }), m);
    expect(of(p, "tableRows")[0].align).toEqual(["left"]);
    expect(JSON.stringify(of(p, "tableRows")[0])).toContain('"2718"');
    expect(JSON.stringify(of(p, "tableRows")[0])).not.toContain("2,718");
  });
  it("formats cells with pdfCell", () => {
    const p = planPdf(rep({ tables: [tbl([{ cells: ["A", 1234.5] }])] }), m);
    expect(of(p, "tableRows")[0].rows[0].cells).toEqual([["A"], ["1,234.50"]]);
  });
  it("splits a long table over pages, repeating the header, inside the content area", () => {
    const p = planPdf(rep({ tables: [tbl(rowsOf(150))] }), m);
    const parts = of(p, "tableRows");
    expect(parts.length).toBeGreaterThan(1);
    for (const b of parts) {
      expect(b.header).toEqual(parts[0].header);
      expect(b.header[0]).toEqual(["Name"]);
      expect(b.y + b.height).toBeLessThanOrEqual(CONTENT_BOTTOM + 0.001);
    }
    expect(parts.flatMap((b) => b.rows)).toHaveLength(150);
    expect(of(p, "tableTitle")).toHaveLength(1);
  });
  it("steps the text size down until a wide table fits, never under 6.5, and fills the width", () => {
    const columns = Array.from({ length: 20 }, (_, i) => ({ heading: `Column heading ${i}`, kind: "text" as const }));
    const t: ReportTable = { title: "Wide", columns, rows: [{ cells: columns.map(() => "some longer cell text here") }] };
    const b = of(planPdf(rep({ tables: [t] }), m), "tableRows")[0];
    expect(b.size).toBeGreaterThanOrEqual(6.5);
    expect(b.size).toBeLessThan(8);
    expect(b.widths.reduce((a, w) => a + w, 0)).toBeCloseTo(CONTENT_WIDTH, 3);
  });
  it("pairs charts two by two, never splits one, and gives a long bar chart its own block", () => {
    const t = tbl(rowsOf(30));
    const c = (title: string, kind: "columns" | "bars") => ({ title, unit: "BDT Mn", kind, table: 0, label: 0, series: [1] });
    const r = rep({ tables: [t], charts: [c("A", "columns"), c("B", "columns"), c("C", "bars"), c("D", "columns")] });
    expect(chartHeight(r.charts![2], r)).toBe(50 + 30 * 12);
    const ch = of(planPdf(r, m), "charts");
    expect(ch.map((b) => b.charts.map((x) => x.title))).toEqual([["A", "B"], ["C"], ["D"]]);
    for (const b of ch) expect(b.y + b.height).toBeLessThanOrEqual(CONTENT_BOTTOM + 0.001);
  });
  it("never puts a table title alone at the bottom of a page", () => {
    const r = rep({ tables: [tbl(rowsOf(30)), tbl(rowsOf(30), { title: "Second" })] });
    const p = planPdf(r, m);
    for (const pg of p.pages) {
      const last = pg.blocks.at(-1);
      expect(last?.kind).not.toBe("tableTitle");
    }
    expect(PAGE.margin).toBe(36);
  });
  it("plans a 150-column table without throwing, filling the width", () => {
    const columns = Array.from({ length: 150 }, (_, i) => ({ heading: `C${i}`, kind: "text" as const }));
    const t: ReportTable = { title: "Huge", columns, rows: [{ cells: columns.map(() => "ab") }] };
    const p = planPdf(rep({ tables: [t] }), m);
    for (const b of of(p, "tableRows")) expect(b.widths.reduce((a, w) => a + w, 0)).toBeCloseTo(CONTENT_WIDTH, 3);
  });
  const tallText = Array.from({ length: 3000 }, () => "wordword").join(" ");
  it("keeps a table title with its rows when the first row is taller than a page", () => {
    const r = rep({ tables: [tbl(rowsOf(30)), tbl([{ cells: [tallText, 1] }], { title: "Tall" })] });
    const p = planPdf(r, m);
    const pg = p.pages.find((g) => g.blocks.some((b) => b.kind === "tableTitle" && b.title === "Tall"))!;
    expect(pg.blocks.map((b) => b.kind)).toEqual(["tableTitle", "tableRows"]);
    expect(pg.blocks[0].y).toBe(PAGE.margin);
  });
  it("places a row taller than a whole page alone on its page, the next row on the next page", () => {
    const t = tbl([{ cells: ["Small", 1] }, { cells: [tallText, 2] }, { cells: ["After", 3] }]);
    const p = planPdf(rep({ tables: [t] }), m);
    const parts = of(p, "tableRows");
    expect(parts.map((b) => b.rows.length)).toEqual([1, 1, 1]);
    const pageOf = (b: PdfBlock) => p.pages.findIndex((g) => g.blocks.includes(b));
    expect(pageOf(parts[1])).toBe(pageOf(parts[0]) + 1);
    expect(pageOf(parts[2])).toBe(pageOf(parts[1]) + 1);
    expect(parts[1].y).toBe(PAGE.margin);
  });
  it("moves a note that does not fit under the last rows to the next page at the top margin", () => {
    let moved = 0;
    for (let n = 20; n <= 60; n++) {
      const p = planPdf(rep({ tables: [tbl(rowsOf(n), { main: ["Name"] })] }), m);
      for (const pg of p.pages) {
        if (pg.blocks[0].kind === "note") { moved++; expect(pg.blocks[0].y).toBe(PAGE.margin); }
      }
      for (const nb of of(p, "note")) expect(nb.y + nb.height).toBeLessThanOrEqual(CONTENT_BOTTOM + 0.001);
    }
    expect(moved).toBeGreaterThan(0);
  });
});
