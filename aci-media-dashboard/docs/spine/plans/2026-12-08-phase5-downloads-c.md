# Phase 5 part C: PowerPoint download Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use subagent-driven-dev (recommended) or executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** "PowerPoint (.pptx)" in the Download menu of all 14 report pages: a cover, key numbers, one real editable chart per slide, then one table per slide (first 15 rows), built on the server from the same report as Excel, CSV and PDF.

**Architecture:** Parts A and B give every page a builder that returns a `Report` with keys, tables (with optional `main` columns) and charts (`src/lib/export/report.ts`). Part C adds a pure slide planner (`planPptx`, tested with a fake text measure) and a writer (`reportPptx`) that places the plan with `pptxgenjs`, using native charts and tables. The series colours move out of `pdf.ts` into a shared module so both writers use one source. The download route accepts `pptx` as a fourth format; the menu gets a fourth item.

**Tech Stack:** Next.js 16.4.6 App Router, TypeScript strict, `pptxgenjs` 4.0.1 (new, MIT), `jszip` (dev only, to read the deck in tests; already a dependency of pptxgenjs), Vitest, Playwright. Text widths come from the PDF's DM Sans measure (`pdfMeasure()` in `src/lib/export/pdf.ts`).

Spec: `docs/spine/specs/2026-12-08-phase5-downloads-c-pptx-design.md` (approved by Sadril, 8 Dec 2026).

## Global Constraints

- Report pages, with their page ids: `home`, `atl`, `digital-performance`, `ooh`, `influencer`, `calendar`, `fy-spend`,
  `channel-electronic`, `channel-digital`, `channel-press-radio`, `billing-overview`, `billing-vendors`,
  `billing-sheet`, `billing-ooh`.
- Menu: the "This page as shown" group gets a fourth item after "PDF (.pdf)": exact label "PowerPoint (.pptx)", link
  `/api/download/<page>/pptx<search>`, same pattern as the others. Nothing else in the menu changes.
- Slide size: 16:9, 13.333 x 7.5 inches (`LAYOUT_WIDE`). Margins 0.5 inch. White background.
- Font: `DM Sans` on every text, table and chart (title, legend, axis). Not embedded.
- Colours: text #374151, titles #1e293b, muted #6b7280, rules #d1d5db, card and table borders #e5e7eb, heading-row
  fill #f3f4f6, chip outline #9ca3af.
- Slide order: cover; key numbers (cards in rows of 4, at most 8 per slide, title "Key numbers" on each; none when
  the report has no keys); one slide per chart in report order; one slide per table in report order. A table or
  chart with no non-total rows gets no slide.
- Cover: "Media Mind · ACI Limited", the report title, the subtitle, the business name or "All businesses", the
  filters as outlined chips (the report's `filters` strings, exactly), "Downloaded <d Mon yyyy>" (the existing
  `downloadedLine()`). No footer and no slide number on the cover.
- Footer on every other slide: left "Media Mind · <report title> · <business name, or All businesses>", right
  "<n> / <total>" where n counts the cover as 1 and total is the number of slides.
- Charts: native pptxgenjs charts. columns = bar chart, `barDir: "col"`, `barGrouping: "stacked"`; bars = bar chart,
  `barDir: "bar"`, `barGrouping: "stacked"`, first row at the top; lines = line chart, one line per series. Total
  rows are not drawn. Legend at the bottom only when there is more than one series. Unit line under the chart title.
- Chart colours: exactly the PDF's `seriesColor` rule (named medium/platform colour, then `chart.colors[i]`, then the
  palette). One-series bars with `labelColors` colour each bar from `labelColors` (null -> the series colour).
- Bars charts: at most 15 non-total rows drawn, in table order. Note under the chart, exact:
  "First 15 of 40 items. Full list in the Excel download." (counts with thousands commas).
- Value axis number format by the first series column kind: `int` "#,##0", `dec` "#,##0.00", `dec4` "0.0000",
  `pct` "0%".
- Tables: main columns when `main` is set (`mainColumnIndexes`), else every column. At most 15 non-total rows in
  order, then every total row (bold). Text sizes 12, 11, 10, 9, 8 pt: the first size where the columns fit the
  content width and the rows fit the table height. At 8 pt, if 15 rows do not fit, drop non-total rows from the end
  until they fit (at least 1). Heading row bold on #f3f4f6. Numbers right-aligned. Cell text is `pdfCell(value, kind)`.
  Widths measured with the DM Sans measure times 1.1 (spare room for a swapped font).
- Table note, exact, counts with thousands commas:
  - rows cut: "First 15 of 128 rows. Full list in the Excel download."
  - columns cut: "10 of 22 columns. All columns in the Excel download."
  - both: "First 15 of 128 rows and 10 of 22 columns. Everything is in the Excel download."
- Route: `pptx` joins the format allowlist. Headers: `Content-Type:
  application/vnd.openxmlformats-officedocument.presentationml.presentation`, `Content-Disposition` attachment via
  `contentDisposition(reportFileName(report, "pptx"))`, `Cache-Control: no-store`, `X-Content-Type-Options: nosniff`.
  File name `MediaMind_<title>_<business or All>_<YYYY-MM-DD>.pptx`.
- Copy: no em-dashes in any new visible text.

**Security constraints** (from `security-standard` section 1, the rules this code touches):
- Rule 1: no secrets in code, tests, docs or fixtures.
- Rule 3: the route keeps its gate chain: rate limit, then `can(..., "read")`, then the page and format allowlists.
- Rule 9: input is validated on the server: page and format stay allowlists; nothing from the query reaches the deck
  except through the builders, which already parse it.
- Rule 11: tests never touch `D:/media-mind-data`. Unit tests build reports in memory; e2e uses its temp store.
- Section 2: refusals keep plain messages, no stack trace or path in a response body. No new dependency without
  need: `pptxgenjs` is the one new runtime dependency and must pass `npm audit --omit=dev` with no High or Critical.
- The deck has no images, no hyperlinks and makes no network fetch.

---

## File structure and seams

- `src/lib/export/chart-colors.ts` (new): `NAMED`, `PALETTE`, `seriesColor(chart, name, i)`. Seam: one function.
  `pdf.ts` imports it and keeps exporting `seriesColor` (re-export) so its tests stay put.
- `src/lib/export/pptx-plan.ts` (new): the pure planner. Seam: `planPptx(report, measure): PptxPlan` plus the note
  helpers. No pptxgenjs, no fs.
- `src/lib/export/pptx.ts` (new): the writer. Seam: `PPTX_MIME`, `reportPptx(report): Promise<Buffer>`.
- `src/lib/export/report.ts`: `reportFileName` accepts `"pptx"`.
- `src/app/api/download/[page]/[format]/route.ts`: fourth format.
- `src/components/shell/download-menu.tsx`: fourth item.
- `e2e/downloads.spec.ts`: PowerPoint checks.

---

### Task 1: Shared chart colours, pptx file name, the pptxgenjs dependency

**Files:**
- Create: `src/lib/export/chart-colors.ts`, `src/lib/export/chart-colors.test.ts`
- Modify: `src/lib/export/pdf.ts` (lines 14-26: remove `NAMED`, `PALETTE`, `unitless`, `seriesColor`; import and re-export)
- Modify: `src/lib/export/report.ts` (`reportFileName` ext type), `src/lib/export/report.test.ts`
- Modify: `package.json`, `package-lock.json`

**Interfaces:**
- Produces: `seriesColor(c: ReportChart, name: string, i: number): string` ("#rrggbb"), `CHART_PALETTE: readonly string[]`
  from `chart-colors.ts`; `reportFileName(r, ext: "xlsx" | "csv" | "pdf" | "pptx")`.

- [ ] **Step 1: Write the failing tests**

`src/lib/export/chart-colors.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { CHART_PALETTE, seriesColor } from "./chart-colors";
import type { ReportChart } from "./report";

const chart = (colors?: (string | null)[]): ReportChart => ({ title: "t", unit: "BDT Mn", kind: "columns", table: 0, label: 0, series: [1, 2], colors });

describe("seriesColor", () => {
  it("uses the named medium colour first, ignoring the unit", () => {
    expect(seriesColor(chart(["#000000", "#111111"]), "TV (BDT Mn)", 0)).toBe("#0d9488");
    expect(seriesColor(chart(), "Meta", 1)).toBe("#1d4ed8");
  });
  it("then the chart's own colour", () => {
    expect(seriesColor(chart([null, "#f59e0b"]), "Unbilled (BDT Mn)", 1)).toBe("#f59e0b");
  });
  it("then the palette, cycling", () => {
    expect(seriesColor(chart([null, null]), "Billed (BDT Mn)", 0)).toBe(CHART_PALETTE[0]);
    expect(seriesColor(chart(), "X", CHART_PALETTE.length + 1)).toBe(CHART_PALETTE[1]);
  });
});
```

In `src/lib/export/report.test.ts`, next to the existing `reportFileName` cases, add:

```ts
it("names a PowerPoint file with .pptx", () => {
  expect(reportFileName({ title: "OOH Media Performance", business: null, downloadedOn: "2026-12-08" }, "pptx"))
    .toBe("MediaMind_OOH-Media-Performance_All_2026-12-08.pptx");
});
```

- [ ] **Step 2: Run them to see them fail**

Run: `npx vitest run src/lib/export/chart-colors.test.ts src/lib/export/report.test.ts`
Expected: FAIL (module not found; TS error on "pptx").

- [ ] **Step 3: Implement**

`src/lib/export/chart-colors.ts` (moved verbatim from `pdf.ts`):

```ts
import type { ReportChart } from "./report";

/** Medium and platform colours, the same as the page's charts. Keys are lower-case names without a unit. */
const NAMED: Record<string, string> = {
  tv: "#0d9488", digital: "#e11d48", print: "#f59e0b", press: "#f59e0b", ooh: "#0284c7", radio: "#7c3aed",
  meta: "#1d4ed8", youtube: "#dc2626", tiktok: "#1f2937",
};
export const CHART_PALETTE = ["#5b4bd8", "#2bb3a3", "#e0a33a", "#d2455a", "#3f86c9", "#6b7280", "#8b5cf6", "#14b8a6"] as const;

const unitless = (name: string) => name.replace(/\s*\((?:BDT Mn|BDT|USD)\)\s*$/i, "").trim();

/** A series colour for the PDF and the PowerPoint: named medium, then the chart's own, then the palette. */
export function seriesColor(c: ReportChart, name: string, i: number): string {
  return NAMED[unitless(name).toLowerCase()] ?? c.colors?.[i] ?? CHART_PALETTE[i % CHART_PALETTE.length];
}
```

In `pdf.ts`: delete the `NAMED`, `PALETTE`, `unitless` and `seriesColor` definitions; add
`import { seriesColor } from "./chart-colors";` and `export { seriesColor };`. Replace any other `PALETTE` use in
`pdf.ts` with `CHART_PALETTE` from the same import (grep `PALETTE` in pdf.ts).

In `report.ts`: change the `ext` parameter type of `reportFileName` to `"xlsx" | "csv" | "pdf" | "pptx"`.

- [ ] **Step 4: Add the dependency and audit it**

Run: `npm install pptxgenjs@4.0.1` then `npm install -D jszip@^3.10.1`
Run: `npm audit --omit=dev`
Expected: "found 0 vulnerabilities". If a High or Critical shows in pptxgenjs or its tree, stop and report BLOCKED.

- [ ] **Step 5: Run the tests**

Run: `npx vitest run src/lib/export`
Expected: all PASS (the PDF tests keep passing through the re-export).
Run: `npx tsc --noEmit` — clean.

- [ ] **Step 6: Commit**

```bash
git add src/lib/export/chart-colors.ts src/lib/export/chart-colors.test.ts src/lib/export/pdf.ts src/lib/export/report.ts src/lib/export/report.test.ts package.json package-lock.json
git commit -m "feat(download): shared chart colours and the pptxgenjs dependency"
```

---

### Task 2: The slide planner

**Files:**
- Create: `src/lib/export/pptx-plan.ts`, `src/lib/export/pptx-plan.test.ts`

**Interfaces:**
- Consumes: `Report`, `ReportChart`, `ReportTable`, `mainColumnIndexes`, `downloadedLine` from `./report`;
  `pdfCell` from `./pdf-format`; `Measure`, `wrapText` from `./pdf-plan`; `seriesColor` from `./chart-colors`.
- Produces (exact):

```ts
export const SLIDE = { width: 13.333, height: 7.5, margin: 0.5 } as const; // inches
export const PT = 72; // points per inch
export const TABLE_SIZES = [12, 11, 10, 9, 8] as const;
export const ROW_LIMIT = 15;
export const BAR_LIMIT = 15;
export const KEYS_PER_SLIDE = 8;
export const KEYS_PER_ROW = 4;
export const TABLE_TOP = 1.15;      // inches: table y
export const TABLE_BOTTOM = 6.55;   // inches: table must end above this (note line and footer below)
export const CELL_PAD_X = 0.08;     // inches each side
export const CELL_PAD_Y = 0.04;     // inches top and bottom
export const LINE = 1.2;            // line height as a multiple of the font size
export const SPARE = 1.1;           // width multiplier for a swapped font

export type PptxKey = { label: string; value: string; unit: string };
export type PptxSeries = { name: string; color: string; values: number[] };
export type PptxColumn = { heading: string; align: "left" | "right"; width: number }; // width in inches
export type PptxRow = { cells: string[]; total: boolean; height: number };          // height in inches
export type PptxSlide =
  | { kind: "cover"; title: string; subtitle: string; business: string; filters: string[]; downloaded: string }
  | { kind: "keys"; keys: PptxKey[] }
  | { kind: "chart"; title: string; unit: string; chartKind: "columns" | "bars" | "lines"; labels: string[];
      series: PptxSeries[]; pointColors: string[] | null; format: string; note: string | null }
  | { kind: "table"; title: string; size: number; columns: PptxColumn[]; headerHeight: number; rows: PptxRow[];
      note: string | null };
export type PptxPlan = { slides: PptxSlide[]; footerLeft: string };

export function tableNote(shownRows: number, allRows: number, shownCols: number, allCols: number): string | null;
export function barNote(shown: number, all: number): string | null;
export function planPptx(r: Report, m: Measure): PptxPlan;
```

Slide numbers are not stored: slide `i` (0-based) shows `${i + 1} / ${slides.length}`; the writer skips the footer on
`kind: "cover"`.

- [ ] **Step 1: Write the failing tests**

`src/lib/export/pptx-plan.test.ts`. The fake measure gives every character 0.5 x size points, bold 0.55 x size:

```ts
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
    expect(first.kind === "keys" && first.keys.length).toBe(KEYS_PER_SLIDE);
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
```

- [ ] **Step 2: Run to see it fail**

Run: `npx vitest run src/lib/export/pptx-plan.test.ts`
Expected: FAIL, module not found.

- [ ] **Step 3: Implement `src/lib/export/pptx-plan.ts`**

```ts
/**
 * The PowerPoint slide planner. Pure: no pptxgenjs, no fs. It turns a Report into slides and decides every rule:
 * slide order, key cards per slide, the bar and row caps, main columns, text size, column widths, row heights and
 * the note lines. The writer only places what this plan says. Inches everywhere; text widths from the Measure (points).
 */
import { mainColumnIndexes, downloadedLine, type ColumnKind, type Report, type ReportChart, type ReportTable } from "./report";
import { pdfCell } from "./pdf-format";
import { wrapText, type Measure } from "./pdf-plan";
import { seriesColor } from "./chart-colors";

// (the exported constants and types from the Interfaces block above, verbatim)

const NUMERIC: ReadonlySet<ColumnKind> = new Set(["int", "dec", "dec4", "pct"]);
const FORMAT: Record<ColumnKind, string> = { int: "#,##0", dec: "#,##0.00", dec4: "0.0000", pct: "0%", text: "General", date: "General" };
const commas = (n: number) => n.toLocaleString("en-US");
const CONTENT = SLIDE.width - 2 * SLIDE.margin;

export function tableNote(shownRows: number, allRows: number, shownCols: number, allCols: number): string | null {
  const rows = shownRows < allRows, cols = shownCols < allCols;
  const r = `First ${commas(shownRows)} of ${commas(allRows)} rows`, c = `${commas(shownCols)} of ${commas(allCols)} columns`;
  if (rows && cols) return `${r} and ${c}. Everything is in the Excel download.`;
  if (rows) return `${r}. Full list in the Excel download.`;
  if (cols) return `${c}. All columns in the Excel download.`;
  return null;
}

export function barNote(shown: number, all: number): string | null {
  return shown < all ? `First ${commas(shown)} of ${commas(all)} items. Full list in the Excel download.` : null;
}

const inches = (pt: number) => pt / PT;
const textWidth = (s: string, size: number, bold: boolean, m: Measure) => inches(m.width(s, size, bold)) * SPARE;
const widestWord = (s: string, size: number, bold: boolean, m: Measure) =>
  Math.max(0, ...s.split(" ").filter(Boolean).map((w) => textWidth(w, size, bold, m)));
const lineHeight = (size: number) => inches(size * LINE);

function chartSlide(r: Report, c: ReportChart): PptxSlide | null {
  const t = r.tables[c.table];
  if (!t) return null;
  const all = t.rows.filter((row) => !row.total);
  if (all.length === 0) return null;
  const rows = c.kind === "bars" ? all.slice(0, BAR_LIMIT) : all;
  const labelKind = t.columns[c.label].kind;
  const series = c.series.map((s, i) => {
    const name = t.columns[s].heading;
    return { name, color: seriesColor(c, name, i), values: rows.map((row) => (typeof row.cells[s] === "number" && Number.isFinite(row.cells[s]) ? (row.cells[s] as number) : 0)) };
  });
  const pointColors = c.labelColors && c.series.length === 1 ? rows.map((_, i) => c.labelColors![i] ?? series[0].color) : null;
  return {
    kind: "chart", title: c.title, unit: c.unit, chartKind: c.kind,
    labels: rows.map((row) => pdfCell(row.cells[c.label], labelKind)),
    series, pointColors, format: FORMAT[t.columns[c.series[0]].kind],
    note: c.kind === "bars" ? barNote(rows.length, all.length) : null,
  };
}

type Fit = { size: number; widths: number[] };

/** The widths at this size: fill the content width; wrap only when the natural widths do not fit; null if even words do not fit. */
function widthsAt(heads: string[], cells: string[][], totals: boolean[], size: number, m: Measure): number[] | null {
  const pad = 2 * CELL_PAD_X;
  const natural = heads.map((h, i) => pad + Math.max(textWidth(h, size, true, m), ...cells.map((row, j) => textWidth(row[i], size, totals[j], m))));
  const min = heads.map((h, i) => pad + Math.max(widestWord(h, size, true, m), ...cells.map((row, j) => widestWord(row[i], size, totals[j], m))));
  const sumN = natural.reduce((a, b) => a + b, 0), sumM = min.reduce((a, b) => a + b, 0);
  if (sumN <= CONTENT) return natural.map((w) => (w * CONTENT) / sumN);
  if (sumM > CONTENT) return null;
  const k = (CONTENT - sumM) / (sumN - sumM);
  return min.map((w, i) => w + (natural[i] - w) * k);
}

function heightOf(texts: string[], widths: number[], size: number, bold: boolean, m: Measure): number {
  const lines = Math.max(1, ...texts.map((s, i) => wrapText(s, Math.max(0.01, widths[i] - 2 * CELL_PAD_X) * PT / SPARE, size, bold, m).length));
  return lines * lineHeight(size) + 2 * CELL_PAD_Y;
}

function tableSlide(t: ReportTable): ((m: Measure) => PptxSlide) | null {
  const nonTotal = t.rows.filter((row) => !row.total);
  if (nonTotal.length === 0) return null;
  return (m) => {
    const cols = mainColumnIndexes(t);
    const heads = cols.map((i) => t.columns[i].heading);
    const align = cols.map((i) => (NUMERIC.has(t.columns[i].kind) ? "right" : "left") as "left" | "right");
    const text = (row: { cells: ReportTable["rows"][number]["cells"] }) => cols.map((i) => pdfCell(row.cells[i] ?? null, t.columns[i].kind));
    const totals = t.rows.filter((row) => row.total);
    let keep = Math.min(ROW_LIMIT, nonTotal.length);
    const pick = (n: number) => [...nonTotal.slice(0, n), ...totals];
    const room = TABLE_BOTTOM - TABLE_TOP;
    let fit: Fit | null = null;
    let rows: PptxRow[] = [];
    let headerHeight = 0;
    for (const size of TABLE_SIZES) {
      const chosen = pick(keep);
      const cells = chosen.map(text);
      const widths = widthsAt(heads, cells, chosen.map((r) => !!r.total), size, m);
      if (!widths) continue;
      headerHeight = heightOf(heads, widths, size, true, m);
      rows = chosen.map((r, j) => ({ cells: cells[j], total: !!r.total, height: heightOf(cells[j], widths, size, !!r.total, m) }));
      const used = headerHeight + rows.reduce((a, r) => a + r.height, 0);
      fit = { size, widths };
      if (used <= room) break;
      if (size !== TABLE_SIZES.at(-1)) continue;
      while (keep > 1 && headerHeight + rows.reduce((a, r) => a + r.height, 0) > room) {
        keep -= 1;
        const nt = rows.filter((r) => !r.total).slice(0, keep);
        rows = [...nt, ...rows.filter((r) => r.total)];
      }
    }
    if (!fit) {
      // Words wider than the slide even at 8 pt: use 8 pt and equal widths; wrapText cuts long words.
      const size = TABLE_SIZES.at(-1)!;
      const widths = heads.map(() => CONTENT / heads.length);
      const chosen = pick(keep);
      const cells = chosen.map(text);
      headerHeight = heightOf(heads, widths, size, true, m);
      rows = chosen.map((r, j) => ({ cells: cells[j], total: !!r.total, height: heightOf(cells[j], widths, size, !!r.total, m) }));
      while (keep > 1 && headerHeight + rows.reduce((a, r) => a + r.height, 0) > room) {
        keep -= 1;
        rows = [...rows.filter((r) => !r.total).slice(0, keep), ...rows.filter((r) => r.total)];
      }
      fit = { size, widths };
    }
    return {
      kind: "table", title: t.title, size: fit.size,
      columns: heads.map((h, i) => ({ heading: h, align: align[i], width: fit!.widths[i] })),
      headerHeight, rows,
      note: tableNote(rows.filter((r) => !r.total).length, nonTotal.length, cols.length, t.columns.length),
    };
  };
}

export function planPptx(r: Report, m: Measure): PptxPlan {
  const slides: PptxSlide[] = [{
    kind: "cover", title: r.title, subtitle: r.subtitle, business: r.business ?? "All businesses",
    filters: r.filters, downloaded: downloadedLine(r.downloadedOn),
  }];
  const keys = r.keys.map((k) => ({ label: k.label, value: pdfCell(k.value, k.kind), unit: k.unit }));
  for (let i = 0; i < keys.length; i += KEYS_PER_SLIDE) slides.push({ kind: "keys", keys: keys.slice(i, i + KEYS_PER_SLIDE) });
  for (const c of r.charts ?? []) {
    const s = chartSlide(r, c);
    if (s) slides.push(s);
  }
  for (const t of r.tables) {
    const s = tableSlide(t);
    if (s) slides.push(s(m));
  }
  return { slides, footerLeft: `Media Mind · ${r.title} · ${r.business ?? "All businesses"}` };
}
```

Notes for the implementer:
- Check `downloadedLine("2026-12-08")` returns "Downloaded 8 Dec 2026" (it is the PDF's line). If its wording differs,
  use it as it is and change the test's expected cover text to match: the cover must say exactly what the PDF says.
- `wrapText` takes a width in points; the planner works in inches, hence `* PT / SPARE` (the measured widths already
  carry the spare factor).
- The row-dropping at 8 pt may be refactored into one helper so the two loops are not duplicated; behaviour must stay
  as tested.

- [ ] **Step 4: Run the tests**

Run: `npx vitest run src/lib/export/pptx-plan.test.ts`
Expected: PASS. Then `npx tsc --noEmit` — clean.

- [ ] **Step 5: Commit**

```bash
git add src/lib/export/pptx-plan.ts src/lib/export/pptx-plan.test.ts
git commit -m "feat(download): PowerPoint slide planner"
```

---

### Task 3: The PowerPoint writer

**Files:**
- Create: `src/lib/export/pptx.ts`, `src/lib/export/pptx.test.ts`
- Modify: `next.config.ts` only if `next build` fails to bundle pptxgenjs (then add `"pptxgenjs"` to
  `serverExternalPackages` with a one-line comment why).

**Interfaces:**
- Consumes: `planPptx`, `SLIDE`, `TABLE_TOP`, `KEYS_PER_ROW`, `CELL_PAD_X`, `CELL_PAD_Y` and the types from
  `./pptx-plan`; `pdfMeasure()` from `./pdf`; `Report` from `./report`.
- Produces:

```ts
export const PPTX_MIME = "application/vnd.openxmlformats-officedocument.presentationml.presentation";
export async function reportPptx(r: Report): Promise<Buffer>;
```

- [ ] **Step 1: Write the failing tests**

`src/lib/export/pptx.test.ts`:

```ts
import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import { reportPptx } from "./pptx";
import type { Report } from "./report";

const r: Report = {
  title: "Billing Overview", subtitle: "Billed and unbilled", business: "Salt", filters: ["Business: Salt", "FY 2025-26"],
  downloadedOn: "2026-12-08",
  keys: [{ label: "Billed", value: 1234.5, unit: "BDT Mn", kind: "dec" }],
  tables: [
    { title: "By month", columns: [{ heading: "Month", kind: "text" }, { heading: "Billed (BDT Mn)", kind: "dec" }, { heading: "Unbilled (BDT Mn)", kind: "dec" }],
      rows: [{ cells: ["Jul", 1, 2] }, { cells: ["Aug", 3, 4] }, { cells: ["Total", 4, 6], total: true }] },
    { title: "Lines", columns: [{ heading: "Month", kind: "text" }, { heading: "TV", kind: "dec" }], rows: [{ cells: ["Jul", 1] }, { cells: ["Aug", 2] }] },
    { title: "Status", columns: [{ heading: "Status", kind: "text" }, { heading: "Bills", kind: "int" }], rows: [{ cells: ["Paid", 3] }, { cells: ["Awaiting", 2] }] },
  ],
  charts: [
    { title: "Billed vs unbilled", unit: "BDT Mn", kind: "columns", table: 0, label: 0, series: [1, 2], colors: [null, "#f59e0b"] },
    { title: "TV by month", unit: "BDT Mn", kind: "lines", table: 1, label: 0, series: [1] },
    { title: "Bills by status", unit: "bills", kind: "bars", table: 2, label: 0, series: [1], labelColors: ["#16a34a", "#d97706"] },
  ],
};

async function open(rep: Report) {
  const buf = await reportPptx(rep);
  expect(buf.subarray(0, 2).toString("latin1")).toBe("PK");
  return JSZip.loadAsync(buf);
}
const files = (zip: JSZip, re: RegExp) => Object.keys(zip.files).filter((n) => re.test(n)).sort((a, b) => a.localeCompare(b, "en", { numeric: true }));
const text = (zip: JSZip, name: string) => zip.file(name)!.async("string");

describe("reportPptx", () => {
  it("writes one slide per planned slide: cover, keys, 3 charts, 3 tables", async () => {
    const zip = await open(r);
    expect(files(zip, /^ppt\/slides\/slide\d+\.xml$/)).toHaveLength(8);
  });

  it("puts the title, business, filters and date on the cover, in DM Sans, with no footer", async () => {
    const zip = await open(r);
    const cover = await text(zip, "ppt/slides/slide1.xml");
    for (const s of ["Billing Overview", "Salt", "Business: Salt", "FY 2025-26", "Downloaded 8 Dec 2026", "Media Mind · ACI Limited"]) expect(cover).toContain(s);
    expect(cover).toContain('typeface="DM Sans"');
    expect(cover).not.toContain("1 / 8");
  });

  it("has the footer and slide number on the other slides", async () => {
    const zip = await open(r);
    const s2 = await text(zip, "ppt/slides/slide2.xml");
    expect(s2).toContain("Media Mind · Billing Overview · Salt");
    expect(s2).toContain("2 / 8");
    expect(s2).toContain("1,234.50");
  });

  it("makes native charts: stacked columns, a line, and bars with a colour per bar", async () => {
    const zip = await open(r);
    const charts = await Promise.all(files(zip, /^ppt\/charts\/chart\d+\.xml$/).map((n) => text(zip, n)));
    expect(charts).toHaveLength(3);
    const [cols, line, bars] = charts;
    expect(cols).toContain('<c:barDir val="col"/>');
    expect(cols).toContain('<c:grouping val="stacked"/>');
    expect(cols).toContain("5B4BD8");
    expect(cols).toContain("F59E0B");
    expect(cols).not.toContain("Total");
    expect(line).toContain("<c:lineChart>");
    expect(bars).toContain('<c:barDir val="bar"/>');
    expect(bars).toContain("<c:dPt>");
    expect(bars).toContain("16A34A");
    expect(bars).toContain("D97706");
  });

  it("writes tables with the PDF number look and the bold total row", async () => {
    const zip = await open(r);
    const s6 = await text(zip, "ppt/slides/slide6.xml");
    expect(s6).toContain("<a:tbl>");
    expect(s6).toContain("Billed (BDT Mn)");
    expect(s6).toContain("4.00");
    expect(s6).toMatch(/b="1"[^>]*>(?:(?!<\/a:r>).)*Total/s);
  });

  it("sets the deck title and holds no hyperlinks or images", async () => {
    const zip = await open(r);
    expect(await text(zip, "docProps/core.xml")).toContain("<dc:title>Billing Overview</dc:title>");
    expect(files(zip, /^ppt\/media\//)).toHaveLength(0);
    for (const n of files(zip, /^ppt\/slides\/slide\d+\.xml$/)) expect(await text(zip, n)).not.toContain("hlinkClick");
  });
});
```

If a regex above does not match pptxgenjs's exact XML (attribute order, `c:lineChart` with attributes), adjust the
matcher to the real XML while keeping what it proves (stacked columns, a line chart, per-bar colours, bold total).
Do not weaken a check into one that cannot fail.

- [ ] **Step 2: Run to see it fail**

Run: `npx vitest run src/lib/export/pptx.test.ts` — FAIL, module not found.

- [ ] **Step 3: Implement `src/lib/export/pptx.ts`**

```ts
/**
 * The PowerPoint writer: places a planPptx plan with pptxgenjs. Native charts (editable in PowerPoint) and native
 * tables. All layout decisions are in pptx-plan.ts; this file only maps them to pptxgenjs calls.
 */
import PptxGenJS from "pptxgenjs";
import { pdfMeasure } from "./pdf";
import { CELL_PAD_X, CELL_PAD_Y, KEYS_PER_ROW, SLIDE, TABLE_TOP, planPptx, type PptxSlide } from "./pptx-plan";
import type { Report } from "./report";

export const PPTX_MIME = "application/vnd.openxmlformats-officedocument.presentationml.presentation";

const FONT = "DM Sans";
const C = { text: "374151", title: "1e293b", muted: "6b7280", rule: "d1d5db", border: "e5e7eb", head: "f3f4f6", chip: "9ca3af" };
const hex = (c: string) => c.replace(/^#/, "").toUpperCase();
const M = SLIDE.margin;
const W = SLIDE.width - 2 * M;

type Slide = ReturnType<PptxGenJS["addSlide"]>;

function title(s: Slide, text: string) {
  s.addText(text, { x: M, y: 0.4, w: W, h: 0.5, fontFace: FONT, fontSize: 22, bold: true, color: C.title, margin: 0 });
}

function footer(s: Slide, left: string, n: number, total: number) {
  s.addShape("line", { x: M, y: 6.95, w: W, h: 0, line: { color: C.rule, width: 0.75 } });
  s.addText(left, { x: M, y: 7.0, w: W - 1.2, h: 0.3, fontFace: FONT, fontSize: 9, color: C.muted, margin: 0 });
  s.addText(`${n} / ${total}`, { x: M + W - 1.2, y: 7.0, w: 1.2, h: 0.3, fontFace: FONT, fontSize: 9, color: C.muted, align: "right", margin: 0 });
}

function note(s: Slide, text: string | null, y: number) {
  if (text) s.addText(text, { x: M, y, w: W, h: 0.3, fontFace: FONT, fontSize: 10, color: C.muted, margin: 0 });
}

function cover(s: Slide, p: Extract<PptxSlide, { kind: "cover" }>) {
  s.addText("Media Mind · ACI Limited", { x: M, y: 1.6, w: W, h: 0.35, fontFace: FONT, fontSize: 14, color: C.muted, margin: 0 });
  s.addText(p.title, { x: M, y: 2.0, w: W, h: 0.9, fontFace: FONT, fontSize: 40, bold: true, color: C.title, margin: 0 });
  s.addText(p.subtitle, { x: M, y: 2.95, w: W, h: 0.45, fontFace: FONT, fontSize: 16, color: C.text, margin: 0 });
  s.addText(p.business, { x: M, y: 3.55, w: W, h: 0.4, fontFace: FONT, fontSize: 16, bold: true, color: C.text, margin: 0 });
  // Chips: one text box each, outlined, laid out left to right and wrapping to a new line at the content width.
  let x = M, y = 4.15;
  for (const f of p.filters) {
    const w = Math.min(W, 0.3 + f.length * 0.085); // 11 pt DM Sans averages about 0.085 in per character
    if (x > M && x + w > M + W) { x = M; y += 0.42; }
    s.addText(f, { x, y, w, h: 0.32, fontFace: FONT, fontSize: 11, color: C.text, align: "center", valign: "middle",
      line: { color: C.chip, width: 0.75 }, rectRadius: 0.08, shape: "roundRect", margin: 0 });
    x += w + 0.12;
  }
  s.addText(p.downloaded, { x: M, y: y + 0.6, w: W, h: 0.3, fontFace: FONT, fontSize: 11, color: C.muted, margin: 0 });
}

function keys(s: Slide, p: Extract<PptxSlide, { kind: "keys" }>) {
  title(s, "Key numbers");
  const gap = 0.25, w = (W - gap * (KEYS_PER_ROW - 1)) / KEYS_PER_ROW, h = 1.6;
  p.keys.forEach((k, i) => {
    const x = M + (i % KEYS_PER_ROW) * (w + gap), y = 1.3 + Math.floor(i / KEYS_PER_ROW) * (h + gap);
    s.addShape("rect", { x, y, w, h, fill: { color: "FFFFFF" }, line: { color: C.border, width: 0.75 } });
    s.addText(k.label, { x: x + 0.2, y: y + 0.18, w: w - 0.4, h: 0.4, fontFace: FONT, fontSize: 12, color: C.muted, margin: 0 });
    s.addText(k.value, { x: x + 0.2, y: y + 0.6, w: w - 0.4, h: 0.55, fontFace: FONT, fontSize: 24, bold: true, color: C.title, margin: 0, fit: "shrink" });
    s.addText(k.unit, { x: x + 0.2, y: y + 1.15, w: w - 0.4, h: 0.3, fontFace: FONT, fontSize: 11, color: C.muted, margin: 0 });
  });
}

function chart(pptx: PptxGenJS, s: Slide, p: Extract<PptxSlide, { kind: "chart" }>) {
  title(s, p.title);
  s.addText(p.unit, { x: M, y: 0.92, w: W, h: 0.3, fontFace: FONT, fontSize: 12, color: C.muted, margin: 0 });
  const data = p.series.map((ser) => ({ name: ser.name, labels: p.labels, values: ser.values }));
  const common = {
    x: M, y: 1.3, w: W, h: p.note ? 5.25 : 5.5,
    showLegend: p.series.length > 1, legendPos: "b" as const, legendFontFace: FONT, legendFontSize: 11,
    catAxisLabelFontFace: FONT, catAxisLabelFontSize: 10, valAxisLabelFontFace: FONT, valAxisLabelFontSize: 10,
    catAxisLabelColor: C.text, valAxisLabelColor: C.text, valAxisLabelFormatCode: p.format,
    valGridLine: { color: C.border, size: 0.5 }, catGridLine: { style: "none" as const },
  };
  if (p.chartKind === "lines") {
    s.addChart(pptx.ChartType.line, data, { ...common, chartColors: p.series.map((x) => hex(x.color)), lineSize: 2, lineDataSymbolSize: 6 });
  } else {
    s.addChart(pptx.ChartType.bar, data, {
      ...common,
      barDir: p.chartKind === "columns" ? "col" : "bar",
      barGrouping: "stacked", overlap: 100, barGapWidthPct: 60,
      chartColors: (p.pointColors ?? p.series.map((x) => x.color)).map(hex),
      // horizontal bars: first row at the top, as on the page
      ...(p.chartKind === "bars" ? { catAxisOrientation: "maxMin" as const, valAxisLabelPos: "high" as const } : {}),
    });
  }
  note(s, p.note, 6.6);
}

function table(s: Slide, p: Extract<PptxSlide, { kind: "table" }>) {
  title(s, p.title);
  const cell = (t: string, i: number, bold: boolean, head: boolean) => ({
    text: t,
    options: { bold, align: head ? ("left" as const) : p.columns[i].align, valign: "top" as const,
      fill: head ? { color: C.head } : undefined },
  });
  const rows = [
    p.columns.map((c, i) => cell(c.heading, i, true, true)),
    ...p.rows.map((r) => r.cells.map((t, i) => cell(t, i, r.total, false))),
  ];
  s.addTable(rows, {
    x: M, y: TABLE_TOP, w: W, colW: p.columns.map((c) => c.width), rowH: [p.headerHeight, ...p.rows.map((r) => r.height)],
    fontFace: FONT, fontSize: p.size, color: C.text, border: { type: "solid", pt: 0.5, color: C.border },
    margin: [CELL_PAD_Y, CELL_PAD_X, CELL_PAD_Y, CELL_PAD_X], autoPage: false,
  });
  const used = p.headerHeight + p.rows.reduce((a, r) => a + r.height, 0);
  note(s, p.note, TABLE_TOP + used + 0.1);
}

export async function reportPptx(r: Report): Promise<Buffer> {
  const plan = planPptx(r, await pdfMeasure());
  const pptx = new PptxGenJS();
  pptx.layout = "LAYOUT_WIDE";
  pptx.title = r.title;
  pptx.company = "ACI Limited";
  pptx.theme = { headFontFace: FONT, bodyFontFace: FONT };
  const total = plan.slides.length;
  plan.slides.forEach((p, i) => {
    const s = pptx.addSlide();
    s.background = { color: "FFFFFF" };
    if (p.kind === "cover") cover(s, p);
    else {
      if (p.kind === "keys") keys(s, p);
      else if (p.kind === "chart") chart(pptx, s, p);
      else table(s, p);
      footer(s, plan.footerLeft, i + 1, total);
    }
  });
  const out = await pptx.write({ outputType: "nodebuffer" });
  return Buffer.from(out as ArrayBuffer);
}
```

Notes for the implementer:
- Check each option name against `node_modules/pptxgenjs/types/index.d.ts` (4.0.1). Table `margin` is in inches for
  tables in 4.x (types say "Cell margin (inches)"); text `margin` is in points. If `catAxisOrientation` only allows
  `"minMax"` in the types, set the bar order by reversing the labels and values for bars (first row at the top) and
  say so in the report. If `shape: "roundRect"` is not accepted on `addText`, use `pptx.ShapeType.roundRect`.
- The chip width estimate is a fixed rule (0.085 in per character at 11 pt plus 0.3 in padding). It is the only text
  width not taken from the planner; keep it in this writer.
- If `pptx.write` returns a `Buffer` already, `Buffer.from` still works; keep the return type `Buffer`.

- [ ] **Step 4: Run the tests**

Run: `npx vitest run src/lib/export` — all PASS. `npx tsc --noEmit` — clean.

- [ ] **Step 5: Build check**

Run: `npx next build`. Expected: success. If the route fails to bundle pptxgenjs (for example "Module not found"
for an optional `fs`/`https`/`image-size` import), add `"pptxgenjs"` to `serverExternalPackages` in `next.config.ts`
with the comment `// pptxgenjs loads Node-only modules at run time; keep it out of the route bundle.` and build again.

- [ ] **Step 6: Commit**

```bash
git add src/lib/export/pptx.ts src/lib/export/pptx.test.ts next.config.ts
git commit -m "feat(download): PowerPoint writer with native charts and tables"
```

---

### Task 4: PowerPoint in the route and the menu

**Files:**
- Modify: `src/app/api/download/[page]/[format]/route.ts`, `src/app/api/download/[page]/[format]/route.test.ts`
- Modify: `src/components/shell/download-menu.tsx`, `src/components/shell/download-menu.test.tsx`

**Interfaces:**
- Consumes: `PPTX_MIME`, `reportPptx` from `@/lib/export/pptx`.

- [ ] **Step 1: Write the failing tests**

In `route.test.ts`, next to the PDF case (around line 78), add:

```ts
it("gives a pptx with the PowerPoint headers and the .pptx file name", async () => {
  const res = await call("ooh", "pptx");
  expect(res.status).toBe(200);
  expect(res.headers.get("content-type")).toBe("application/vnd.openxmlformats-officedocument.presentationml.presentation");
  expect(res.headers.get("content-disposition")).toMatch(/attachment; filename="MediaMind_OOH-Media-Performance_All_\d{4}-\d{2}-\d{2}\.pptx"/);
  expect(res.headers.get("cache-control")).toBe("no-store");
  expect(res.headers.get("x-content-type-options")).toBe("nosniff");
  expect(Buffer.from(await res.arrayBuffer()).subarray(0, 2).toString("latin1")).toBe("PK");
});
```

Add `["ooh", "PPTX"]` and `["ooh", "ppt"]` to the list of refused page/format pairs at line 36 (they must stay 404).

In `download-menu.test.tsx`, where the PDF item is asserted, assert the fourth item: label "PowerPoint (.pptx)",
right after "PDF (.pdf)", href `/api/download/<page>/pptx<search>` (mirror the PDF assertion exactly, with pptx).

- [ ] **Step 2: Run to see them fail**

Run: `npx vitest run "src/app/api/download/[page]/[format]/route.test.ts" src/components/shell/download-menu.test.tsx`
Expected: FAIL (404 for pptx; no fourth item).

- [ ] **Step 3: Implement**

`route.ts`:
- `import { PPTX_MIME, reportPptx } from "@/lib/export/pptx";`
- `const FORMATS = ["xlsx", "csv", "pdf", "pptx"] as const;`
- Body and type:

```ts
const body =
  ext === "xlsx" ? new Uint8Array(reportXlsx(report))
  : ext === "csv" ? reportCsv(report)
  : ext === "pdf" ? new Uint8Array(await reportPdf(report))
  : new Uint8Array(await reportPptx(report));
const type = ext === "xlsx" ? XLSX_MIME : ext === "csv" ? CSV_TYPE : ext === "pdf" ? PDF_MIME : PPTX_MIME;
```

- Update the doc comment: "A page as shown, as Excel, CSV, PDF or PowerPoint: ...".

`download-menu.tsx` line 34:

```ts
const formats = [
  { ext: "xlsx", label: "Excel (.xlsx)" }, { ext: "csv", label: "CSV (.csv)" },
  { ext: "pdf", label: "PDF (.pdf)" }, { ext: "pptx", label: "PowerPoint (.pptx)" },
] as const;
```

Update the comment at line 13 to "(Excel, CSV, PDF or PowerPoint, with the filters it is showing)".

- [ ] **Step 4: Run the tests**

Run: `npx vitest run src/app/api/download src/components/shell src/lib/export` — PASS. `npx tsc --noEmit` — clean.

- [ ] **Step 5: Commit**

```bash
git add "src/app/api/download/[page]/[format]/route.ts" "src/app/api/download/[page]/[format]/route.test.ts" src/components/shell/download-menu.tsx src/components/shell/download-menu.test.tsx
git commit -m "feat(download): PowerPoint in the download route and the menu"
```

---

### Task 5: Real reports and the e2e walk for PowerPoint

**Files:**
- Create: `src/lib/export/pptx-real.test.ts`
- Modify: `e2e/downloads.spec.ts`

**Interfaces:**
- Consumes: `buildReport` and the page ids from `@/server/download/pages` (as the builder tests do), `reportPptx`,
  `planPptx`, `pdfMeasure`, and the e2e helpers already in `e2e/downloads.spec.ts` (`download`, `openMenu`,
  `loaded`, `stableBox`, `hasClientFiles`, `BUSINESS_COOKIE`).

- [ ] **Step 1: Real-report unit test**

`src/lib/export/pptx-real.test.ts`: for each of the 14 page ids, build the report the way the existing builder tests
do (same in-memory store set-up from the client files, same `describe.skipIf(!hasClientFiles)` guard; copy that
set-up from `src/server/download/builders/home.test.ts`), then:
- `planPptx(report, await pdfMeasure())`: every table slide has `size >= 8`, at most 15 non-total rows, and
  `headerHeight + sum(row heights) <= TABLE_BOTTOM - TABLE_TOP`; the sum of column widths equals the content width
  (12.333 in) within 0.001; every chart slide has as many labels as each series has values.
- `reportPptx(report)` returns a buffer starting with "PK", and the zip holds as many
  `ppt/slides/slideN.xml` files as the plan has slides and as many `ppt/charts/chartN.xml` files as chart slides.
- Time and size per page go to a file in the scratch directory, not the console (Vitest hides console output).
  Expected: each page under 2 seconds.

Run: `npx vitest run src/lib/export/pptx-real.test.ts` — PASS (or skipped where client files are absent; say which).

- [ ] **Step 2: e2e**

In `e2e/downloads.spec.ts`, after the PDF block, add a PowerPoint block modelled on the PDF tests:

```ts
// ---- PowerPoint: one page per section, signed out. ----
const pptxTitle = async (b: Buffer) => {
  const zip = await JSZip.loadAsync(b);
  const core = await zip.file("docProps/core.xml")!.async("string");
  return /<dc:title>([^<]*)<\/dc:title>/.exec(core)?.[1] ?? "";
};
const PPTX_PAGES = ["home", "atl", "digital-performance", "ooh", "calendar", "fy-spend", "channel-electronic", "billing-sheet", "billing-ooh"];
test("PowerPoint on one page per section, signed out: item after PDF, file name, zip and the title", async () => {
  // Same structure as the PDF test: for each id, open the menu, check names[pdf + 1] matches /^PowerPoint \(\.pptx\)/,
  // download "PowerPoint (.pptx)", file name /^MediaMind_[A-Za-z0-9-]+_All_\d{4}-\d{2}-\d{2}\.pptx$/,
  // bytes start with "PK", pptxTitle(bytes) equals the page heading.
});
test("PowerPoint with the Business filter on one business carries it in the file name", async ({ page, context, baseURL }) => {
  // Same as the PDF business test, with "PowerPoint (.pptx)" and .pptx.
});
```

Write both tests out in full by copying the two PDF tests (lines ~497-543) and changing only the format, label,
file extension, magic bytes ("PK", 2 bytes) and the title reader. Add `import JSZip from "jszip";` at the top.

Update the two 375 px menu tests (light and dark) so the item list is
`["Excel (.xlsx)", "CSV (.csv)", "PDF (.pdf)", "PowerPoint (.pptx)"]` and rename them to "four items inside the
viewport".

- [ ] **Step 3: Run e2e**

Run: `npx playwright test e2e/downloads.spec.ts` — PASS (the known `competitors.spec` failure is a different file).
Then the full run `npx playwright test` in the background; record pass/fail counts in the report. The phase3-walk
phone-menu test is known to be flaky under load: if it fails, run that file alone and report both results.

- [ ] **Step 4: Commit**

```bash
git add src/lib/export/pptx-real.test.ts e2e/downloads.spec.ts
git commit -m "test(download): PowerPoint on real reports, signed out, phone and dark mode"
```

---

## Self-review

- Spec coverage: menu (Task 4), cover/keys/chart/table slides and footer (Tasks 2-3), native charts with page colours
  and bar cap (Tasks 1-3), table rules and notes (Task 2), route and headers (Task 4), DM Sans and spare room (Tasks
  2-3), tests incl. e2e and real reports (Tasks 2-5), audit (Task 1, and at finish).
- Types: `PptxSlide`, `PptxPlan`, `planPptx`, `reportPptx`, `PPTX_MIME`, `seriesColor`, `CHART_PALETTE` are named
  the same in every task.
- No placeholders: the e2e step says to copy the two PDF tests in full with named substitutions; everything else has
  its code.
