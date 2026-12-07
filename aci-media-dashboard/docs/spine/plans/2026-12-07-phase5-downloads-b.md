# Phase 5 part B: PDF download Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use subagent-driven-dev (recommended) or executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** "PDF (.pdf)" in the Download menu of all 14 report pages: a summary page with filters and key numbers, the page's charts, then its tables, built on the server from the same report as Excel and CSV.

**Architecture:** Part A gives every page a builder that returns a neutral `Report` (`src/lib/export/report.ts`). Part B adds chart data and "main columns" to that shape, a pure layout planner that turns a report into pages of positioned blocks (`planPdf`, tested with a fake text measure), and a renderer that draws the plan with `pdfkit` (`reportPdf`). The existing download route accepts `pdf` as a third format; the menu gets a third item. Each builder then declares its charts and, for six wide tables, its main columns.

**Tech Stack:** Next.js 16.4.6 App Router (route handlers, `serverExternalPackages`), TypeScript strict, `pdfkit` 0.21 (new), DM Sans and Noto Sans Bengali WOFF fonts from the `@fontsource` npm packages copied into `assets/fonts/`, Vitest, Playwright.

Spec: `docs/spine/specs/2026-12-07-phase5-downloads-b-pdf-design.md` (approved by Sadril, 7 Dec 2026).

## Global Constraints

- Report pages, with their page ids: `home`, `atl`, `digital-performance`, `ooh`, `influencer`, `calendar`, `fy-spend`,
  `channel-electronic`, `channel-digital`, `channel-press-radio`, `billing-overview`, `billing-vendors`,
  `billing-sheet`, `billing-ooh`.
- Menu: the "This page as shown" group gets a third item after "CSV (.csv)": exact label "PDF (.pdf)", link
  `/api/download/<page>/pdf<search>`, same pattern as Excel and CSV. Nothing else in the menu changes.
- Page: A4 landscape, 841.89 x 595.28 pt, margins 36 pt. White background; the PDF does not follow dark mode.
- Page 1: small line "Media Mind · ACI Limited", the page title, its subtitle, "Downloaded <d Mon yyyy>" (the
  existing `downloadedLine()`), the filters as outlined chips (the report's `filters` strings, exactly), then the key
  numbers as cards, up to 5 per row: label, value, unit.
- Then the charts, two side by side, each with its title and unit; a chart never splits across pages. Then the
  tables in report order, each with its title; the heading row repeats on every page a table runs onto; total rows
  bold; numbers right-aligned.
- Footer on every page: left "Media Mind · <report title> · <business name, or All businesses>", right
  "Page X of Y".
- Number text in the PDF: `dec` 2 decimals with thousands commas (1,234.57); `int` whole with thousands commas
  (1,200,000); `dec4` 4 decimals, no commas; `pct` value x 100 with 1 decimal and "%" (0.253 -> "25.3%"); `date`
  "YYYY-MM-DD" -> "1 Jul 2026"; null and non-finite -> empty; a string in a number column is shown as it is.
- Long tables: more than 200 non-total rows -> keep rows in order while fewer than 200 non-total rows are kept, keep
  every total row. Note under the table, exact: "Showing 200 of 2,956 rows. The Excel download has them all."
- Wide tables: a table with `main` headings shows only those columns, in the table's column order. Note, exact:
  "Showing 10 of 22 columns. The Excel download has them all." Both at once, exact:
  "Showing 200 of 2,956 rows and 10 of 22 columns. The Excel download has them all." Counts use thousands commas.
- Table text size: 8 pt, then 7.5, 7, 6.5, the first that fits the page width. Never under 6.5 pt. Long text wraps
  inside its cell; nothing is cut in a table.
- Main columns (by heading, set in the builders):
  - 5.3 "Master sheet": SL, Media/ Vendor, Business, Brand, Month, Media, PO Number, PO Amount (incl. VAT) (BDT),
    Bill Amount (BDT), Unbilled Amount (BDT).
  - 5.4 "Bills": SL, Name of the Media/ Vendor, Business, Brand, Location, Start Date, End Date, PO Amount (BDT),
    Bill Amount (BDT), Status.
  - 2.2 "Meta": Brand, Business, Month, Content Type, Reach, Impressions, CPM (USD), Clicks, CTR, Spent (USD).
  - 2.2 "YouTube": Brand, Business, Month, Content Type, Impressions, CPM (USD), TrueView, Clicks, CTR, Spent (USD).
  - 2.2 "TikTok": Brand, Business, Month, Content Type, Reach, Impressions, CPM (USD), Clicks, CTR, Cost (USD).
  - 2.3 "All billboard sites": SL, Location, Division, Brand, Vendor, Status, Start, End, Contract cost (BDT), and the
    builder's own FY column heading (`FY <fyShort> (BDT)`).
- Charts, the same as on screen (titles and units as the page's chart cards show them):
  Home 2 (monthly spend by media: columns; business or top brands: bars); 2.1 ATL 2 when a category is in view
  (GRP by month: columns; SOV by month: lines); 2.2 2 (spend by month and platform: columns; business or brand:
  bars); 2.3 up to 3 (cost by month by business: columns; sites by division: bars; FY spend by month: columns when
  the FY file exists); 2.4 2 (spend by month and platform: columns; spend by brand: bars); 3.1 1 (spend chart:
  columns); 3.2 none; 4.1 to 4.3 2 (monthly: columns; share: bars); 5.1 2 (billed vs unbilled: columns; unbilled by
  media: bars); 5.2 none; 5.3 none; 5.4 2 (by status: bars in status colours; by vendor paid vs awaiting: bars).
- Colours (hex): text #374151, muted #6b7280, headings #1e293b, rules #d1d5db, card border #e5e7eb, table header
  fill #f3f4f6. Named series colours (case-insensitive name match): TV #0d9488, Digital #e11d48, Print #f59e0b,
  Press #f59e0b, OOH #0284c7, Radio #7c3aed, Meta #1d4ed8, YouTube #dc2626, TikTok #1f2937. Palette for other series,
  in order: #5b4bd8, #2bb3a3, #e0a33a, #d2455a, #3f86c9, #6b7280, #8b5cf6, #14b8a6.
- File name: `MediaMind_<Title-Words>_<Business or All>_<YYYY-MM-DD>.pdf` from the existing `reportFileName()`.
- Excel, CSV and Source Excel do not change (except tables that Tasks 5 and 6 add for a chart, which Excel and CSV
  then include, as every report table).
- No em-dashes in any new visible text or file content.
- Tests never touch `D:/media-mind-data`. Unit tests use `createTestStore()` and his real files under `Asset/xlsx`
  with `skipIf(!hasClientFiles)`, as the part A builder tests do. e2e uses the Playwright temp store.
- Next.js 16 differs from older versions: read `node_modules/next/dist/docs/` for any config key used
  (`serverExternalPackages`, `outputFileTracingIncludes`) before writing it.

**Security constraints** (security-standard section 1 and 2, the ones this plan touches):
- Rule 1: no secrets in code, tests, docs or fixtures.
- Rule 3/4: the download route stays a public read route like the pages, with `can(viewer, "read")`. No new route.
- Rule 9: the format is checked against the allowlist `xlsx | csv | pdf`; any other value is 404 "Not found.".
- Rule 10: no module-level side effects; fonts are read on first use and cached in a module variable.
- Checklist for the changed route: the same per-IP limiter (`namedRateLimiter("download-get", { limit: 120,
  windowMs: 60_000 })`), 429 with `Retry-After`, plain-text refusals with no stack trace or path,
  `Content-Disposition` from `contentDisposition()`, `Cache-Control: no-store`, `X-Content-Type-Options: nosniff`.
- New dependency (Task 3): `pdfkit` only, at 0.21.x. `npm audit --omit=dev` must show no High or Critical advisory in
  pdfkit or its dependencies. Fonts come from the npm registry packages `@fontsource/dm-sans@5.3.1` and
  `@fontsource/noto-sans-bengali@5.3.1` (SIL Open Font License); copy the files, do not add these packages as
  dependencies. Commit their OFL licence text next to the fonts.
- Report text is only drawn as text; nothing from a report is evaluated.

---

## File structure and seams

- `src/lib/export/report.ts` (modify): the report shape. Seam: the types `ReportChart`, `ChartKind`, the new optional
  fields `Report.charts` and `ReportTable.main`, `chartProblems(r)`, `mainColumnIndexes(t)`, and `reportFileName`
  accepting `"pdf"`.
- `src/lib/export/pdf-format.ts` (create): one function `pdfCell(value, kind): string`, the PDF's number text.
- `src/lib/export/pdf-plan.ts` (create): the deep module of part B. Seam: `planPdf(report, measure): PdfPlan` and the
  `PdfPlan` / `PdfBlock` types, plus `wrapText` and `limitNote`. Pure: no pdfkit, no fs. Every layout rule (caps, main
  columns, sizes, wrapping, page breaks, chart pairs) lives here and is tested here.
- `src/lib/export/pdf.ts` (create): the renderer. Seam: `reportPdf(report): Promise<Buffer>` and `PDF_MIME`. Draws a
  plan with pdfkit; holds colours and fonts; no layout decisions of its own.
- `assets/fonts/` (create): `dm-sans-400.woff`, `dm-sans-700.woff`, `noto-sans-bengali-400.woff`,
  `noto-sans-bengali-700.woff`, `OFL-dm-sans.txt`, `OFL-noto-sans-bengali.txt`.
- `next.config.ts` (modify): `serverExternalPackages: ["pdfkit"]` and an output-tracing include of `./assets/fonts/**`
  for the download route.
- `src/app/api/download/[page]/[format]/route.ts` (modify): `pdf` format.
- `src/components/shell/download-menu.tsx` (modify): the "PDF (.pdf)" item.
- `src/server/download/builders/*.ts` (modify): charts and main columns per page.
- `e2e/downloads.spec.ts` (modify): PDF checks.

---

### Task 1: Chart data, main columns and PDF number text in the report shape

**Files:**
- Modify: `src/lib/export/report.ts`
- Create: `src/lib/export/pdf-format.ts`
- Test: `src/lib/export/report.test.ts` (extend), `src/lib/export/pdf-format.test.ts` (create)

**Interfaces:**
- Consumes: the part A types in `report.ts` (`Report`, `ReportTable`, `ReportColumn`, `ColumnKind`, `ReportValue`).
- Produces:
  ```ts
  export type ChartKind = "columns" | "bars" | "lines";
  export type ReportChart = {
    title: string;            // the page's chart title, e.g. "Monthly spend by media"
    unit: string;             // e.g. "BDT Mn"
    kind: ChartKind;          // columns and bars stack their series; lines draw one line per series
    table: number;            // index into report.tables
    label: number;            // column index of the category labels (a text or date column)
    series: number[];         // column indexes of the series (int, dec, dec4 or pct columns), at least one
    colors?: (string | null)[];      // per series "#rrggbb"; null or absent = the writer's colour
    labelColors?: (string | null)[]; // one-series bars only: per non-total row "#rrggbb" (5.4 status colours)
  };
  // ReportTable gains:  main?: string[];   // headings the PDF shows; absent = every column
  // Report gains:       charts?: ReportChart[];
  export function chartProblems(r: Report): string[];
  export function mainColumnIndexes(t: ReportTable): number[];
  export function reportFileName(r: Pick<Report, "title" | "business" | "downloadedOn">, ext: "xlsx" | "csv" | "pdf"): string;
  // pdf-format.ts
  export function pdfCell(v: ReportValue, kind: ColumnKind): string;
  ```

- [ ] **Step 1: Write the failing tests**

Add to `src/lib/export/report.test.ts`:

```ts
import { chartProblems, mainColumnIndexes, reportFileName, type Report, type ReportTable } from "./report";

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
```

Create `src/lib/export/pdf-format.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { pdfCell } from "./pdf-format";

describe("pdfCell", () => {
  it("formats each kind as the screen does", () => {
    expect(pdfCell(1234.567, "dec")).toBe("1,234.57");
    expect(pdfCell(-0.5, "dec")).toBe("-0.50");
    expect(pdfCell(1200000, "int")).toBe("1,200,000");
    expect(pdfCell(1200000.6, "int")).toBe("1,200,001");
    expect(pdfCell(23.81234567, "dec4")).toBe("23.8123");
    expect(pdfCell(0.253, "pct")).toBe("25.3%");
    expect(pdfCell(1, "pct")).toBe("100.0%");
    expect(pdfCell("2026-07-01", "date")).toBe("1 Jul 2026");
    expect(pdfCell("12/07/26 typed", "date")).toBe("12/07/26 typed");
    expect(pdfCell("Savlon", "text")).toBe("Savlon");
    expect(pdfCell(12, "text")).toBe("12");
  });
  it("leaves empty and broken values empty, and shows a string in a number column as it is", () => {
    expect(pdfCell(null, "dec")).toBe("");
    expect(pdfCell(Number.NaN, "int")).toBe("");
    expect(pdfCell(Number.POSITIVE_INFINITY, "pct")).toBe("");
    expect(pdfCell("n/a", "dec")).toBe("n/a");
  });
});
```

- [ ] **Step 2: Run them to see them fail**

Run: `npx vitest run src/lib/export/report.test.ts src/lib/export/pdf-format.test.ts`
Expected: FAIL (`chartProblems` and `pdfCell` not exported; `"pdf"` not assignable).

- [ ] **Step 3: Implement**

In `src/lib/export/report.ts`, add the `ChartKind` and `ReportChart` types above, add `main?: string[]` to
`ReportTable` and `charts?: ReportChart[]` to `Report`, widen `reportFileName`'s `ext` to `"xlsx" | "csv" | "pdf"`,
and add:

```ts
const NUMERIC: ReadonlySet<ColumnKind> = new Set(["int", "dec", "dec4", "pct"]);

/** Every way a chart can fail to point at real data; [] when all charts are drawable. Builder tests assert []. */
export function chartProblems(r: Report): string[] {
  const out: string[] = [];
  for (const c of r.charts ?? []) {
    const p = (m: string) => out.push(`Chart "${c.title}": ${m}`);
    const t = r.tables[c.table];
    if (!t) { p(`table ${c.table} does not exist`); continue; }
    const lk = t.columns[c.label]?.kind;
    if (lk !== "text" && lk !== "date") p(`label column ${c.label} is not text or date`);
    if (c.series.length === 0) p("no series");
    for (const s of c.series) if (!NUMERIC.has(t.columns[s]?.kind as ColumnKind)) p(`series column ${s} is not a number column`);
    if (c.colors && c.colors.length !== c.series.length) p(`${c.colors.length} colours for ${c.series.length} series`);
    if (c.labelColors) {
      if (c.series.length !== 1) p("label colours need one series");
      else {
        const n = t.rows.filter((row) => !row.total).length;
        if (c.labelColors.length !== n) p(`${c.labelColors.length} label colours for ${n} rows`);
      }
    }
  }
  return out;
}

/** The columns the PDF shows: the main headings in the table's own order; every column when main is absent. */
export function mainColumnIndexes(t: ReportTable): number[] {
  const all = t.columns.map((_, i) => i);
  if (!t.main) return all;
  const want = new Set(t.main);
  return all.filter((i) => want.has(t.columns[i].heading));
}
```

Create `src/lib/export/pdf-format.ts`:

```ts
import type { ColumnKind, ReportValue } from "./report";

const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const fixed = (n: number, d: number, group: boolean) =>
  n.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d, useGrouping: group });

/** A report value as the PDF shows it: the screen's number look, not Excel's raw numbers. */
export function pdfCell(v: ReportValue, kind: ColumnKind): string {
  if (v === null) return "";
  if (typeof v === "number") {
    if (!Number.isFinite(v)) return "";
    switch (kind) {
      case "int": return fixed(Math.round(v), 0, true);
      case "dec": return fixed(v, 2, true);
      case "dec4": return fixed(v, 4, false);
      case "pct": return `${fixed(v * 100, 1, false)}%`;
      default: return String(v);
    }
  }
  if (kind === "date") {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v);
    if (m) return `${Number(m[3])} ${MON[Number(m[2]) - 1]} ${m[1]}`;
  }
  return v;
}
```

- [ ] **Step 4: Run the tests and the type check**

Run: `npx vitest run src/lib/export` then `npx tsc --noEmit`
Expected: all PASS; no type errors (Excel and CSV writers ignore the new optional fields).

- [ ] **Step 5: Commit**

```bash
git add src/lib/export/report.ts src/lib/export/report.test.ts src/lib/export/pdf-format.ts src/lib/export/pdf-format.test.ts
git commit -m "feat(download): chart data, main columns and PDF number text in the report"
```

---

### Task 2: The PDF layout planner

**Files:**
- Create: `src/lib/export/pdf-plan.ts`
- Test: `src/lib/export/pdf-plan.test.ts`

**Interfaces:**
- Consumes: `Report`, `ReportChart`, `ReportKey`, `mainColumnIndexes`, `downloadedLine` from `report.ts`; `pdfCell` from
  `pdf-format.ts`.
- Produces:
  ```ts
  export type Measure = { width(text: string, size: number, bold: boolean): number };
  export const PAGE = { width: 841.89, height: 595.28, margin: 36, footer: 24 } as const;
  export const CONTENT_WIDTH: number;   // PAGE.width - 2 * PAGE.margin
  export const CONTENT_BOTTOM: number;  // PAGE.height - PAGE.margin - PAGE.footer
  export const TABLE_SIZES = [8, 7.5, 7, 6.5] as const;
  export const ROW_CAP = 200;
  export type PlannedRow = { cells: string[][]; total: boolean; height: number }; // cells[i] = wrapped lines of column i
  export type PdfBlock =
    | { kind: "header"; y: number; height: number }
    | { kind: "keys"; y: number; height: number; keys: ReportKey[] }            // one row of up to 5 cards
    | { kind: "charts"; y: number; height: number; charts: ReportChart[] }      // 1 or 2 side by side
    | { kind: "tableTitle"; y: number; height: number; title: string }
    | { kind: "tableRows"; y: number; height: number; table: number; size: number; columns: number[];
        widths: number[]; align: ("left" | "right")[]; header: string[][]; headerHeight: number; rows: PlannedRow[] }
    | { kind: "note"; y: number; height: number; text: string };
  export type PdfPlan = { pages: { blocks: PdfBlock[] }[]; footerLeft: string };
  export function wrapText(text: string, width: number, size: number, bold: boolean, m: Measure): string[];
  export function limitNote(shownRows: number, allRows: number, shownCols: number, allCols: number): string | null;
  export function chartHeight(c: ReportChart, r: Report): number;
  export function planPdf(r: Report, m: Measure): PdfPlan;
  ```

Rules the planner implements (every number here is fixed):
- y is measured from the page top in points. Content runs from `PAGE.margin` to `CONTENT_BOTTOM`. The gap between
  blocks is 14.
- `header` (page 1 only): height 84 when the report has filters, else 62.
- `keys`: one block per row of up to 5 cards, height 52 each.
- `charts`: in report order, paired two per block; a chart whose `chartHeight` is over 260 gets a block of its own.
  `chartHeight`: `columns` and `lines` 220; `bars` `min(CONTENT_BOTTOM - PAGE.margin, max(220, 50 + n * 12))` where n
  is the number of non-total rows of its table. A pair's block height is the larger of the two. A block that does not
  fit under the current y starts a new page.
- Tables in report order. A table with no rows is skipped. Rows kept: walk rows in order; keep a total row always;
  keep a non-total row while fewer than `ROW_CAP` non-total rows are kept. Columns: `mainColumnIndexes(table)`.
  Cell text is `pdfCell(value, column.kind)`; headings as they are.
- Column widths, for each size in `TABLE_SIZES` in turn (cell padding 4 left + 4 right; bold for headings and total
  rows): `min` = the widest single word of the heading and every kept cell, `want` = the widest whole cell text,
  capped at 180, the heading's widest word counted too. If `sum(want) <= CONTENT_WIDTH`, widths = want plus the free
  space shared in proportion to want. Else if `sum(min) <= CONTENT_WIDTH`, widths = min plus the free space shared in
  proportion to `(want - min)`. Else try the next size. At 6.5 pt with `sum(min) > CONTENT_WIDTH`, widths = min scaled
  down to `CONTENT_WIDTH` (words then break by characters).
- `wrapText`: break at spaces; a word wider than the width is broken into the most characters that fit per line; an
  empty string is one empty line. Line height is `size * 1.3`; a row's height is `lines * size * 1.3 + 6`.
- Alignment: right for `int`, `dec`, `dec4`, `pct`; left for `text` and `date`.
- A `tableTitle` (height 18) is placed only if the title, the header and the first row fit together; else a new page
  starts. Rows fill the page; when the next row does not fit, the block ends and a new `tableRows` block on a new page
  repeats the header. A row taller than a whole page is placed alone on its page.
- After a table, a `note` (height 14) with `limitNote(...)` when it is not null (it must fit under the last rows or
  goes to the next page).
- `limitNote`: rows part when `shownRows < allRows`, columns part when `shownCols < allCols`; counts with thousands
  commas; texts exactly as in Global Constraints; null when neither.
- `footerLeft`: `Media Mind · ${r.title} · ${r.business ?? "All businesses"}`.
- A report with no keys, charts or tables still has one page (the header).

- [ ] **Step 1: Write the failing tests**

Create `src/lib/export/pdf-plan.test.ts` with a fake measure (each character 0.5 x size wide, bold 0.55 x size):

```ts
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
});

describe("planPdf", () => {
  it("an empty report is one page with the header and the footer text", () => {
    const p = planPdf(rep({ business: "Salt" }), m);
    expect(p.pages).toHaveLength(1);
    expect(p.pages[0].blocks.map((b) => b.kind)).toEqual(["header"]);
    expect(p.footerLeft).toBe("Media Mind · OOH Bill Details · Salt");
    expect(planPdf(rep(), m).footerLeft).toBe("Media Mind · OOH Bill Details · All businesses");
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
});
```

- [ ] **Step 2: Run to see it fail**

Run: `npx vitest run src/lib/export/pdf-plan.test.ts`
Expected: FAIL (module not found).

- [ ] **Step 3: Implement `src/lib/export/pdf-plan.ts`** to the rules above. Keep it pure (no imports beyond
  `./report` and `./pdf-format`). Suggested inner helpers: `keptRows(t)`, `cellText(t, cols)`,
  `fitColumns(heads, cells, totals, m)` returning `{ size, widths }`, `rowHeight(lines, size)`, and a small cursor
  `{ pages, y, newPage(), fits(h), place(block) }`.

- [ ] **Step 4: Run the tests**

Run: `npx vitest run src/lib/export/pdf-plan.test.ts` then `npx tsc --noEmit`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/export/pdf-plan.ts src/lib/export/pdf-plan.test.ts
git commit -m "feat(download): PDF layout planner (caps, main columns, sizes, page breaks, chart pairs)"
```

---

### Task 3: The PDF renderer, pdfkit and the fonts

**Files:**
- Create: `src/lib/export/pdf.ts`, `src/lib/export/pdf.test.ts`
- Create: `assets/fonts/dm-sans-400.woff`, `assets/fonts/dm-sans-700.woff`, `assets/fonts/noto-sans-bengali-400.woff`,
  `assets/fonts/noto-sans-bengali-700.woff`, `assets/fonts/OFL-dm-sans.txt`, `assets/fonts/OFL-noto-sans-bengali.txt`
- Modify: `package.json`, `package-lock.json` (pdfkit), `next.config.ts`

**Interfaces:**
- Consumes: `planPdf`, `PAGE`, `CONTENT_WIDTH`, `PdfPlan`, `PdfBlock`, `Measure` (Task 2); `pdfCell` (Task 1);
  `Report`, `ReportChart`, `downloadedLine` (report.ts).
- Produces:
  ```ts
  export const PDF_MIME = "application/pdf";
  export async function reportPdf(r: Report): Promise<Buffer>;
  /** Exposed for tests: the colour of series i of chart c (named colour, then c.colors, then the palette). */
  export function seriesColor(c: ReportChart, name: string, i: number): string;
  ```

- [ ] **Step 1: Add pdfkit and the fonts**

```bash
npm install pdfkit@0.21.0
npm install -D @types/pdfkit
npm audit --omit=dev
```
Expected: audit shows no High or Critical advisory in pdfkit, fontkit, linebreak, png-js, fflate or @noble/*. If
`@types/pdfkit` does not match 0.21's API for a call you need, declare the narrow type locally instead.

Get the fonts without adding them as dependencies (in a scratch folder outside the repo):

```bash
mkdir -p "$TMPDIR/fonts-pack" && cd "$TMPDIR/fonts-pack"
npm pack @fontsource/dm-sans@5.3.1 @fontsource/noto-sans-bengali@5.3.1
tar -xzf fontsource-dm-sans-5.3.1.tgz && mv package dm && tar -xzf fontsource-noto-sans-bengali-5.3.1.tgz && mv package bn
```
Copy into `assets/fonts/`: `dm/files/dm-sans-latin-400-normal.woff` -> `dm-sans-400.woff`,
`dm/files/dm-sans-latin-700-normal.woff` -> `dm-sans-700.woff`,
`bn/files/noto-sans-bengali-bengali-400-normal.woff` -> `noto-sans-bengali-400.woff`,
`bn/files/noto-sans-bengali-bengali-700-normal.woff` -> `noto-sans-bengali-700.woff`, and each package's `LICENSE`
-> `OFL-dm-sans.txt`, `OFL-noto-sans-bengali.txt`. (If a file name differs, list `files/` and pick the latin and the
bengali subset, weights 400 and 700, `.woff` not `.woff2`.)

- [ ] **Step 2: Next config**

Read `node_modules/next/dist/docs/01-app/03-api-reference/05-config/01-next-config-js/serverExternalPackages.md` and
`output.md`. Add to `next.config.ts`:

```ts
  // pdfkit reads its own data files from its folder at run time, so it must not be bundled.
  serverExternalPackages: ["pdfkit"],
  // The PDF fonts are read with fs; make sure a standalone build copies them.
  outputFileTracingIncludes: { "/api/download/[page]/[format]": ["./assets/fonts/**"] },
```

- [ ] **Step 3: Write the failing tests** `src/lib/export/pdf.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import type { Report } from "./report";
import { planPdf } from "./pdf-plan";
import { reportPdf, seriesColor } from "./pdf";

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
const pageCount = (b: Buffer) => (text(b).match(/\/Type \/Page\b/g) ?? []).length;

describe("reportPdf", () => {
  it("is a real PDF with the title in its info and as many pages as the plan", async () => {
    const r = rep({ tables: [{ ...rep().tables[0], rows: rows(400) }] });
    const b = await reportPdf(r);
    expect(text(b).startsWith("%PDF-")).toBe(true);
    expect(text(b).trimEnd().endsWith("%%EOF")).toBe(true);
    expect(text(b)).toContain("/Title (Home)");
    expect(pageCount(b)).toBeGreaterThan(1);
  });
  it("embeds DM Sans, and Noto Sans Bengali only when a text has Bangla letters", async () => {
    const plain = text(await reportPdf(rep()));
    expect(plain).toMatch(/\/BaseFont \/[A-Z]{6}\+DMSans/);
    expect(plain).not.toMatch(/NotoSansBengali/);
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
```

Name matching for `seriesColor`: strip a trailing unit in brackets (" (BDT Mn)", " (BDT)", " (USD)") and compare the
rest case-insensitively with the named colours in Global Constraints.

The page count must match the plan: also add a test that `pageCount(await reportPdf(r))` equals
`planPdf(r, measure).pages.length` for the 400-row report, where `measure` is the real one the renderer uses
(export it as `pdfMeasure(): Promise<Measure>` if needed for the test).

- [ ] **Step 4: Run to see them fail**

Run: `npx vitest run src/lib/export/pdf.test.ts`
Expected: FAIL (module not found).

- [ ] **Step 5: Implement `src/lib/export/pdf.ts`**

- `new PDFDocument({ size: "A4", layout: "landscape", margin: 0, autoFirstPage: false, info: { Title: r.title,
  Author: "Media Mind", Subject: r.filters.join(" · ") } })`; collect `data` chunks into a Buffer on `end`.
- Fonts: read the four WOFF files with `fs.readFileSync(path.join(process.cwd(), "assets/fonts", name))` on first
  use, cache them in a module variable, register as `dm`, `dm-bold`, `bn`, `bn-bold`. Do not use pdfkit's built-in
  Helvetica for any text.
- Text runs: split each string with `/([\u0980-\u09FF]+)/`; Bangla runs use `bn`/`bn-bold`, the rest `dm`/`dm-bold`.
  Draw run by run with `doc.text(run, x, y, { lineBreak: false })` advancing x by `widthOfString`. The real `Measure`
  sums run widths the same way, so the planner's wrapping matches what is drawn. Lines come from the plan; pdfkit
  never wraps on its own.
- Draw each block in plan order, per page (`doc.addPage()` per plan page):
  - header: "Media Mind · ACI Limited" 8 pt muted; title 18 pt bold headings colour; subtitle 9 pt text colour;
    `downloadedLine(r.downloadedOn)` 8 pt muted right-aligned on the title line; filter chips 7.5 pt in rounded
    (radius 8) 0.5 pt #9ca3af outlines, wrapping to a second line when needed.
  - keys: up to 5 cards across `CONTENT_WIDTH` with 8 pt gaps, 0.75 pt #e5e7eb border, radius 4; label 7.5 muted,
    value 14 bold (`pdfCell(value, kind)`), unit 7.5 muted after the value.
  - charts: each chart in its box (half width minus 7 when paired, full width when alone): title 9 pt bold, unit
    7 pt muted, legend (squares 6 pt + series name without its unit) when more than one series; plot area below.
    - columns: stacked from 0 (negative values drawn as 0), 4 light grid lines (#e5e7eb) with axis values 6.5 pt
      muted, category labels 6.5 pt under each column (every label; shrink the font no further), the column total
      above each column 6.5 pt with `pdfCell(total, firstSeriesKind)`.
    - bars: one row per non-total table row, label at the left (up to 30% of the width, text cut with "…" if needed:
      cutting is allowed in charts only), stacked bars, the row total at the bar's end; one-series bars use
      `labelColors[i]` when given.
    - lines: one line per series with 2 pt dots; a null breaks the line; same axis and labels as columns.
    - Total rows of the chart's table are never drawn.
  - tableTitle: 10 pt bold headings colour.
  - tableRows: header row filled #f3f4f6, bold, wrapped lines from the plan; rows 0.5 pt #e5e7eb rule under each;
    total rows bold with a 0.75 pt #9ca3af rule above; text colour #374151; cell padding 4 pt; align per plan.
  - note: 7.5 pt italic-free muted text.
- Footer on every page: 0.5 pt rule at `PAGE.height - PAGE.margin - 16`, `plan.footerLeft` at the left and
  `Page X of Y` at the right, 7 pt muted.
- `seriesColor` as specified; the palette and named colours are module constants.

- [ ] **Step 6: Run the tests and a size check**

Run: `npx vitest run src/lib/export` then `npx tsc --noEmit`
Expected: PASS. Then write a 2,000-row, 22-column report to a temp file once (not committed) and open it in a PDF
reader to look at it; record in the report that it opened, its page count and its size.

- [ ] **Step 7: Commit**

```bash
git add package.json package-lock.json next.config.ts assets/fonts src/lib/export/pdf.ts src/lib/export/pdf.test.ts
git commit -m "feat(download): PDF renderer with pdfkit, DM Sans and a Bangla fallback font"
```

---

### Task 4: PDF in the route and the menu

**Files:**
- Modify: `src/app/api/download/[page]/[format]/route.ts`, `src/components/shell/download-menu.tsx`
- Test: `src/app/api/download/[page]/[format]/route.test.ts`, `src/components/shell/download-menu.test.tsx`

**Interfaces:**
- Consumes: `reportPdf`, `PDF_MIME` (Task 3); `reportFileName(r, "pdf")` (Task 1).
- Produces: `GET /api/download/<page>/pdf` and the menu item "PDF (.pdf)".

- [ ] **Step 1: Write the failing tests**

In `route.test.ts`, following the file's existing setup for the xlsx and csv cases, add:

```ts
it("pdf: a PDF with the PDF headers and the .pdf file name", async () => {
  const res = await GET(req("/api/download/fy-spend/pdf"), params("fy-spend", "pdf"));
  expect(res.status).toBe(200);
  expect(res.headers.get("Content-Type")).toBe("application/pdf");
  expect(res.headers.get("Content-Disposition")).toMatch(/attachment; filename="MediaMind_FY-Media-Spend_All_\d{4}-\d{2}-\d{2}\.pdf"/);
  expect(res.headers.get("Cache-Control")).toBe("no-store");
  expect(res.headers.get("X-Content-Type-Options")).toBe("nosniff");
  expect(Buffer.from(await res.arrayBuffer()).subarray(0, 5).toString("latin1")).toBe("%PDF-");
});
it("an unknown format is still 404", async () => {
  expect((await GET(req("/api/download/fy-spend/docx"), params("fy-spend", "docx"))).status).toBe(404);
});
```
(Use the helper names the file already has for building the request and params; if its fixture page is not
`fy-spend`, use the page and file-name title it already uses for the xlsx case.)

In `download-menu.test.tsx`, extend the existing items test: the "This page as shown" group lists exactly
"Excel (.xlsx)", "CSV (.csv)", "PDF (.pdf)" in that order, and the PDF link is `/api/download/<page>/pdf<search>`.

- [ ] **Step 2: Run to see them fail**

Run: `npx vitest run "src/app/api/download/[page]/[format]/route.test.ts" src/components/shell/download-menu.test.tsx`
Expected: FAIL (404 for pdf; no PDF item).

- [ ] **Step 3: Implement**

Route: `const FORMATS = ["xlsx", "csv", "pdf"] as const;`; body and type:

```ts
    const body =
      ext === "xlsx" ? new Uint8Array(reportXlsx(report))
      : ext === "csv" ? reportCsv(report)
      : new Uint8Array(await reportPdf(report));
    const type = ext === "xlsx" ? XLSX_MIME : ext === "csv" ? CSV_TYPE : PDF_MIME;
```
and update the doc comment ("as Excel, CSV or PDF"). Menu: `const formats = [{ ext: "xlsx", label: "Excel (.xlsx)" },
{ ext: "csv", label: "CSV (.csv)" }, { ext: "pdf", label: "PDF (.pdf)" }] as const;` and update the top comment.

- [ ] **Step 4: Run the tests**

Run the two test files again, then `npx tsc --noEmit`.
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add "src/app/api/download/[page]/[format]/route.ts" "src/app/api/download/[page]/[format]/route.test.ts" src/components/shell/download-menu.tsx src/components/shell/download-menu.test.tsx
git commit -m "feat(download): PDF in the download route and the menu"
```

---

### Task 5: Charts and main columns: Home, 2.1 ATL, 2.2 Digital, 2.3 OOH, 2.4 Influencer

**Files:**
- Modify: `src/server/download/builders/home.ts`, `atl.ts`, `digital.ts`, `ooh.ts`, `influencer.ts`
- Test: the matching `*.test.ts` next to each

**Interfaces:**
- Consumes: `ReportChart`, `chartProblems`, `ReportTable.main` (Task 1).
- Produces: `charts` on these five reports; `main` on the 2.2 Meta, YouTube, TikTok tables and the 2.3 "All billboard
  sites" table.

For each page, read the page's chart components to get each chart's exact title, unit line and which data it draws:
- Home: `src/app/(modules)/home-body.tsx` (`MonthlyChart`, `BarsChart`).
- 2.1: `src/app/(modules)/atl/detail.tsx` and `atl-charts.tsx` (`GrpChart`, `SovChart`).
- 2.2: `src/app/(modules)/digital-performance/digital-page.tsx` and `digital-charts.tsx`.
- 2.3: `src/app/(modules)/ooh/ooh-body.tsx` (`StackedColumns` x2, `BarsChart`).
- 2.4: `src/app/(modules)/influencer/influencer-page.tsx`.

Rules:
- A chart points at a report table with the same data the page chart draws. Use the existing table when it has that
  data (for example Home "FY spend by month", Digital "Spend by month", OOH "Sites by division", ATL "<cat> GRP by
  month"). When the page chart's data is not a table yet (for example Home's business or top-brands chart), add a
  table titled as the chart, built from the same view field the page chart reads, placed right after the table it
  belongs with. Do not change existing tables.
- `title` and `unit` as the chart card shows them (unit = the unit part of its description, for example "BDT Mn").
- Kinds: monthly or by-month charts are `columns`, except ATL SOV by month which is `lines`; per-item charts are
  `bars`.
- Leave `colors` out where the series names are media or platforms (the writer's named colours match the page);
  pass `colors` only where the page uses its own fixed colours for named series.
- `main` exactly as listed in Global Constraints. In 2.3 take the FY column heading from the same variable the column
  uses.
- When a chart's table is empty for this view, leave that chart out (a chart never points at an empty table).

- [ ] **Step 1: Write the failing tests.** In each builder test, in the block that already builds the report from his
  real files (`describe.skipIf(!hasClientFiles)`), add for the main view and for one business:

```ts
it("declares the page's charts, all drawable", async () => {
  const r = (await homeReport(ctx(store)))!;
  expect(chartProblems(r)).toEqual([]);
  expect(r.charts!.map((c) => [c.title, c.kind, r.tables[c.table].title])).toEqual([
    ["Monthly spend by media", "columns", "FY spend by month"],
    // the second Home chart: the title the page shows and the table you added for it
  ]);
});
```
Fill the expected list from what the page shows (as the comment says); the list is the test. For 2.2 and 2.3 also
assert `main`:

```ts
expect(r.tables.find((t) => t.title === "Meta")!.main).toEqual(["Brand", "Business", "Month", "Content Type", "Reach", "Impressions", "CPM (USD)", "Clicks", "CTR", "Spent (USD)"]);
expect(mainColumnIndexes(r.tables.find((t) => t.title === "Meta")!)).toHaveLength(10);
```
(and the YouTube, TikTok and "All billboard sites" lists from Global Constraints, each with `toHaveLength(10)` on
`mainColumnIndexes`, which proves every main heading exists in the table.) For ATL also assert that with no category
in view there are no ATL detail charts. For the empty-store tests that already exist, nothing changes.

- [ ] **Step 2: Run to see them fail**

Run: `npx vitest run src/server/download/builders/home.test.ts src/server/download/builders/atl.test.ts src/server/download/builders/digital.test.ts src/server/download/builders/ooh.test.ts src/server/download/builders/influencer.test.ts`
Expected: FAIL (`charts` undefined).

- [ ] **Step 3: Implement** the charts and main columns in the five builders.

- [ ] **Step 4: Run the tests** (same command) and `npx tsc --noEmit`. Expected: PASS. Then run the export tests
  `npx vitest run src/lib/export src/server/download` to see Excel and CSV still pass with any added tables.

- [ ] **Step 5: Commit**

```bash
git add src/server/download/builders
git commit -m "feat(download): charts and main columns for Home, ATL, Digital, OOH and Influencer"
```

---

### Task 6: Charts and main columns: 3.1 Calendar, 4.1 to 4.3 Channel, 5.1 Overview, 5.3 Sheet, 5.4 OOH bills

**Files:**
- Modify: `src/server/download/builders/calendar.ts`, `channel.ts`, `billing.ts`, `ooh-bills.ts`
- Test: the matching `*.test.ts`

**Interfaces:**
- Consumes: `ReportChart`, `chartProblems`, `mainColumnIndexes`, `ReportTable.main` (Task 1).
- Produces: `charts` on Calendar, the three Channel pages, 5.1 and 5.4; `main` on 5.3 "Master sheet" and 5.4 "Bills".
  3.2, 5.2 and 5.3 get no charts.

Read the page charts:
- 3.1: `src/app/(modules)/calendar/page.tsx` and `spend-chart.tsx` (`SpendChart`); its data table is "Spend by month".
- 4.x: `src/app/(modules)/channel/channel-charts.tsx` (`MonthlyChart`, `ShareChart`); tables "Contribution by month"
  and "Share by <noun>" (check each draws the same numbers as its chart; if not, add a table titled as the chart).
- 5.1: `src/app/(modules)/billing/overview/overview-body.tsx` (`BilledChart`, `UnbilledChart`); tables
  "Billed vs unbilled" and "Unbilled by media".
- 5.4: `src/app/(modules)/billing/ooh/ooh-body.tsx` (`StatusChart`, `VendorChart`); tables "By status" and
  "By vendor". The status chart passes `labelColors` from the same status colours the page uses
  (`src/lib/pages/ooh-bills.ts`), one per non-total row, as "#rrggbb".

Rules: the same as Task 5 (titles and units as the cards show them; existing tables when they hold the chart's data;
add a table titled as the chart otherwise; no chart on an empty table; leave `colors` out for media names). Main
columns exactly as in Global Constraints for "Master sheet" and "Bills".

- [ ] **Step 1: Write the failing tests** in each builder test's real-file block:

```ts
it("declares the page's charts, all drawable", async () => {
  const r = (await oohBillsReport(ctx(store)))!;
  expect(chartProblems(r)).toEqual([]);
  expect(r.charts!.map((c) => [c.title, c.kind, r.tables[c.table].title])).toEqual([
    // [the status chart title the page shows, "bars", "By status"], [the vendor chart title, "bars", "By vendor"]
  ]);
  const status = r.charts![0];
  expect(status.labelColors).toHaveLength(r.tables[status.table].rows.filter((x) => !x.total).length);
});
it("names the 10 main columns of the bills table", async () => {
  const bills = (await oohBillsReport(ctx(store)))!.tables.find((t) => t.title === "Bills")!;
  expect(bills.main).toEqual(["SL", "Name of the Media/ Vendor", "Business", "Brand", "Location", "Start Date", "End Date", "PO Amount (BDT)", "Bill Amount (BDT)", "Status"]);
  expect(mainColumnIndexes(bills)).toHaveLength(10);
});
```
Do the same for Calendar (1 chart), each Channel page (2), 5.1 (2), and for 5.3 the main columns of "Master sheet"
with `toHaveLength(10)` and `r.charts ?? []` empty. Fill the expected chart lists from the page cards.

- [ ] **Step 2: Run to see them fail**

Run: `npx vitest run src/server/download/builders/calendar.test.ts src/server/download/builders/channel.test.ts src/server/download/builders/billing.test.ts src/server/download/builders/ooh-bills.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement.**

- [ ] **Step 4: Run** the same tests, `npx vitest run src/lib/export src/server/download`, and `npx tsc --noEmit`.
  Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/server/download/builders
git commit -m "feat(download): charts and main columns for Calendar, Channel and Billing"
```

---

### Task 7: e2e walk for the PDF

**Files:**
- Modify: `e2e/downloads.spec.ts`

**Interfaces:**
- Consumes: everything above, through the browser and the route.

- [ ] **Step 1: Add the tests**, reusing the spec's existing seed, sign-out and request helpers (read the file first):
  - For one page per section (`home`, `atl`, `digital-performance`, `ooh` when the seed has sites, `calendar`,
    `fy-spend`, `channel-electronic`, `billing-sheet`, `billing-ooh`): open the page signed out, open the Download
    menu, check the item "PDF (.pdf)" is there after "CSV (.csv)", click it with `page.waitForEvent("download")`, and
    check the suggested file name ends with `.pdf` and matches `MediaMind_<Title-Words>_All_<date>.pdf`. Read the
    saved file: it starts with `%PDF-`, and its latin1 text contains `/Title (<the page h1>)`.
  - With the Business filter set to one business (as the spec's existing filter test does), the PDF file name carries
    that business.
  - At 375 px wide, light and dark, the open menu with its three items fits inside the viewport (reuse the existing
    `stableBox` helper and checks).
- [ ] **Step 2: Run** `npx playwright test e2e/downloads.spec.ts`. Expected: PASS.
- [ ] **Step 3: Run the whole unit suite** `npx vitest run` and the full e2e `npx playwright test`. Expected: all
  pass except the known old `competitors.spec` failure; record the numbers in the report.
- [ ] **Step 4: Commit**

```bash
git add e2e/downloads.spec.ts
git commit -m "test(download): PDF on one page per section, signed out, phone and dark mode"
```
