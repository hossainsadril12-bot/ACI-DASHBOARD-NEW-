# Phase 5 part A: Download menu, Source Excel, Excel, CSV. Implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use subagent-driven-dev (recommended) or executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every report page (14) gets a "Download" menu with Source Excel (the original uploaded file), Excel and CSV
of the page as shown.

**Architecture:** One export builder per page turns that page's existing view into a neutral `Report` (title,
subtitle, filters, key numbers, typed tables). One Excel writer and one CSV writer turn any `Report` into a file.
Two public, rate-limited GET routes serve them. A small client `DownloadMenu` in each page header links to them with
the page's own query string.

**Tech Stack:** Next.js 16 App Router (cacheComponents), React 19, TS strict, Tailwind 4, shadcn on base-ui,
Vitest, Playwright. The `xlsx` package (SheetJS 0.20.3) is used only for its zip writer (`XLSX.CFB`) and to read files
back in tests. No new dependency.

Spec: `docs/spine/specs/2026-12-07-phase5-downloads-design.md`.

## Global Constraints

- Report pages, with their page ids: `home` (/), `atl` (/atl), `digital-performance`, `ooh`, `influencer`,
  `calendar`, `fy-spend`, `channel-electronic`, `channel-digital`, `channel-press-radio`, `billing-overview`,
  `billing-vendors`, `billing-sheet`, `billing-ooh`. No menu on 6.x or 7.x pages.
- Menu: outline button "Download" in the page header (after the page's own controls), DropdownMenu like
  `src/app/(modules)/ooh/sites-columns.tsx`. Groups in order: "Source Excel" (one item per file, its file name), a
  separator, "This page as shown" with "Excel (.xlsx)" and "CSV (.csv)". No menu on a page's "needs the file" empty
  state.
- Source Excel note text, exact: "Last uploaded file. Later edits are not in it." Greyed item text, exact:
  "No uploaded file".
- Excel: first sheet "Summary" (title, subtitle, each filter line, "Downloaded <d Mon yyyy>", blank row, then a
  "Key number | Value | Unit" block), then one sheet per table in page order. Heading row bold and frozen; total
  rows bold. Numbers are numbers. Percentages are fractions (0.25) shown with `0.0%`. Sheet names at most 31
  characters, no `[]:*?/\`, unique.
- CSV: UTF-8 with BOM, CRLF line ends, the Summary lines, a blank line, "Key numbers" with `label,value,unit` lines,
  then each table: blank line, its title line, heading line, rows. Numbers plain (no thousands separators). Fields
  with a comma, quote, CR or LF are quoted with doubled quotes.
- File name: `MediaMind_<Page-Title-Words-Hyphenated>_<business name hyphenated or All>_<YYYY-MM-DD>.<ext>`, today in
  Dhaka (`todayDhaka()`), only `[A-Za-z0-9-]` kept in the title and business parts.
- Downloads include every row and every column (ignore the 2.2 / 5.3 / 5.4 row limits and the Columns buttons).
- Downloads follow the business cookie (`getBusinessChoice()`) and the page's own query parsers. Unknown values fall
  back to the page default, exactly as the page does.
- No em-dashes in any new visible text or file content.
- Tests never touch `D:/media-mind-data`. Unit tests use `createTestStore()` and his real files under
  `Asset/xlsx` with `skipIf` when missing, as existing page tests do. e2e uses the Playwright temp store.

**Security constraints** (security-standard section 1 and 2, the ones this plan touches):
- Rule 1: no secrets in code, tests, docs or fixtures.
- Rule 3/4: the routes are public read routes like the pages (the PRD gives every viewer every section). They call
  `can(viewer, "read")` from `src/auth/policy.ts` so they follow per-person access when it is switched on. The Source
  Excel route accepts only a dataset key that is a known family (`fy`, `calendar`, `channel`, `billing`,
  `billboard`, `ooh-sites`, `atl:<name>`, `digital:<name>`) AND exists as an active dataset; it never accepts a file
  id. The admin-only `/api/uploads/[fileId]` stays admin only.
- Rule 9: route params validated on the server (page id allowlist, format allowlist `xlsx|csv`, dataset regex and
  existence, 200 characters max).
- Checklist items for the two new routes: per-IP rate limit (`namedRateLimiter("download-get", { limit: 120,
  windowMs: 60_000 })` and `clientKey(req)`), 429 with `Retry-After`; refusals are a plain text message with a status
  code, never a stack trace, SQL or path; `Content-Disposition: attachment` built by the shared
  `contentDisposition()`; `Cache-Control: no-store`; `X-Content-Type-Options: nosniff`.
- Rule 10: no module-level side effects (the limiter is made on first use).

---

## File structure and seams

- `src/lib/export/report.ts` (new): the `Report` type (the seam every builder and writer shares), `reportFileName`,
  `sheetNames`, `downloadedLine`.
- `src/lib/export/csv.ts` (new): `reportCsv(report): string`.
- `src/lib/export/xlsx.ts` (new): `reportXlsx(report): Uint8Array` (own small OOXML writer, zipped with `XLSX.CFB`).
- `src/lib/http/content-disposition.ts` (new): `contentDisposition(name)` moved out of the uploads route.
- `src/store/datasets.ts` (modify): `sourceFileFor(store, datasetKey)`.
- `src/server/download/sources.ts` (new): `isSourceKey`, `pageSources(store, page, ctx)`.
- `src/server/download/pages.ts` (new): `DOWNLOAD_PAGE_IDS`, `isDownloadPage`, `buildReport(page, ctx)` registry.
- `src/server/download/builders/*.ts` (new): one builder per page (or per section).
- `src/app/api/download/source/[dataset]/route.ts` and `src/app/api/download/[page]/[format]/route.ts` (new).
- `src/components/shell/download-menu.tsx` (new, client): `DownloadMenu({ page, sources })`.
- Each report page's header (modify): renders `<DownloadMenu>` when the page has data.

---

### Task 1: Report shape, file name, CSV and Excel writers

**Files:**
- Create: `src/lib/export/report.ts`, `src/lib/export/csv.ts`, `src/lib/export/xlsx.ts`
- Test: `src/lib/export/report.test.ts`, `src/lib/export/csv.test.ts`, `src/lib/export/xlsx.test.ts`

**Interfaces:**
- Produces (exact):

```ts
// src/lib/export/report.ts
export type ColumnKind = "text" | "int" | "dec" | "pct" | "date";
export type ReportColumn = { heading: string; kind: ColumnKind };
/** Numbers are raw (BDT, BDT Mn, counts as the heading says); pct is a fraction (0.25 = 25%); date is "YYYY-MM-DD". */
export type ReportValue = string | number | null;
export type ReportRow = { cells: ReportValue[]; total?: boolean };
export type ReportTable = { title: string; columns: ReportColumn[]; rows: ReportRow[] };
export type ReportKey = { label: string; value: ReportValue; unit: string; kind: ColumnKind };
export type Report = {
  title: string;          // the page h1, e.g. "OOH Media Performance"
  subtitle: string;       // the page subtitle
  business: string | null; // the business name in view, null = All
  filters: string[];      // in words, e.g. ["Business: Salt", "FY 2026-27"]
  downloadedOn: string;   // "YYYY-MM-DD", today in Dhaka
  keys: ReportKey[];
  tables: ReportTable[];
};
export function reportFileName(r: Pick<Report, "title" | "business" | "downloadedOn">, ext: "xlsx" | "csv"): string;
export function sheetNames(titles: string[]): string[]; // "Summary" is reserved and taken first by the writer
export function downloadedLine(isoDate: string): string; // "Downloaded 7 Dec 2026"

// src/lib/export/csv.ts
export const CSV_TYPE = "text/csv; charset=utf-8";
export function reportCsv(r: Report): string; // starts with "\uFEFF"

// src/lib/export/xlsx.ts
export const XLSX_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
export function reportXlsx(r: Report): Uint8Array;
```

- [ ] **Step 1: Write the failing tests.**

`report.test.ts`:
```ts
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
});

describe("downloadedLine", () => {
  it("writes the day in words", () => expect(downloadedLine("2026-12-07")).toBe("Downloaded 7 Dec 2026"));
});
```

`csv.test.ts`:
```ts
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
});
```

`xlsx.test.ts` (reads the file back with `xlsx` and checks the raw XML for styles):
```ts
import * as XLSX from "xlsx";
import { describe, expect, it } from "vitest";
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
const wb = XLSX.read(bytes, { type: "array", cellDates: false });
const xml = (path: string) => {
  const z = XLSX.CFB.read(Buffer.from(bytes), { type: "buffer" });
  const e = z.FileIndex.find((f, i) => z.FullPaths[i].endsWith(path));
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
});
```

- [ ] **Step 2: Run them to see them fail.** `npx vitest run src/lib/export` → FAIL (modules missing).

- [ ] **Step 3: Implement.**

`report.ts`: types above, plus:
```ts
const MON = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
const words = (s: string) => s.replace(/[^A-Za-z0-9]+/g, " ").trim().split(/\s+/).filter(Boolean).join("-");
export function reportFileName(r: Pick<Report, "title" | "business" | "downloadedOn">, ext: "xlsx" | "csv"): string {
  return `MediaMind_${words(r.title) || "Report"}_${(r.business && words(r.business)) || "All"}_${r.downloadedOn}.${ext}`;
}
export function downloadedLine(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  return `Downloaded ${d} ${MON[m - 1]} ${y}`;
}
export function sheetNames(titles: string[]): string[] {
  const used = new Set(["summary"]);
  return titles.map((t, i) => {
    const base = t.replace(/[[\]:*?/\\]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 31).trim() || `Table ${i + 1}`;
    let name = base, n = 2;
    while (used.has(name.toLowerCase())) { const suf = ` ${n++}`; name = base.slice(0, 31 - suf.length).trim() + suf; }
    used.add(name.toLowerCase());
    return name;
  });
}
```

`csv.ts`: `field(v, kind)`: null → ""; number with kind "pct" → `${round(v*100, 4)}%` (trim trailing zeros, e.g. 0.256 → "25.6%"); other numbers → `String(v)` (no separators; never exponent for normal money: use `Number.isInteger(v) ? String(v) : String(Math.round(v * 1e6) / 1e6)`); strings quoted when they contain `,` `"` `\r` `\n` (double the quotes). Lines: title, subtitle, filters..., downloadedLine, "", "Key numbers", `label,value,unit` per key; then per table: "", title, headings, rows. Join with "\r\n", prefix "\uFEFF". Table cells use the column's kind.

`xlsx.ts`: a small OOXML writer.
- Parts: `[Content_Types].xml`, `_rels/.rels`, `xl/workbook.xml`, `xl/_rels/workbook.xml.rels`, `xl/styles.xml`,
  `xl/worksheets/sheetN.xml`. Zip with `XLSX.CFB.utils.cfb_new({ type: "zip" })`, `cfb_add(c, "/<path>", Buffer)`,
  `XLSX.CFB.write(c, { fileType: "zip", type: "buffer", compression: true })`, return `new Uint8Array(buf)`.
- Fixed styles (cellXfs index): 0 normal; 1 bold text; 2 int `#,##0`; 3 bold int; 4 dec `#,##0.00`; 5 bold dec;
  6 pct `0.0%`; 7 bold pct; 8 date `d mmm yyyy`; 9 bold date. Two fonts: regular and bold (`<b/>`). Custom numFmts
  164 `#,##0.00`, 165 `0.0%`, 166 `d mmm yyyy` (`#,##0` is built-in id 3).
- Text cells as inline strings: `<c r="A1" t="inlineStr" s="1"><is><t xml:space="preserve">…</t></is></c>`, with
  `& < > "` escaped and characters outside XML 1.0 removed. Numbers `<c r="B2" s="2"><v>326094</v></c>`. Dates as
  the Excel serial (`(Date.UTC(y,m-1,d) - Date.UTC(1899,11,30)) / 86400000`). A string in a numeric column is written
  as text. null → no cell.
- Summary sheet: rows title (bold), subtitle, filters, downloaded line, empty, "Key number | Value | Unit" (bold),
  then keys (value styled by its kind). Column widths `<cols>` 34, 16, 12.
- Table sheets: heading row bold, frozen
  (`<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>`),
  total rows bold (style +1). Column widths from the longest text in each column, clamped 8 to 60.
- Sheet names from `sheetNames(tables.map(t => t.title))`, XML-escaped in workbook.xml.

- [ ] **Step 4: Run the tests.** `npx vitest run src/lib/export` → PASS. Also open one output in a quick script
  with `XLSX.read` to check it parses (the tests do this).

- [ ] **Step 5: Commit.** `feat(export): report shape, Excel and CSV writers`

---

### Task 2: Source Excel (store helper, route, shared Content-Disposition)

**Files:**
- Create: `src/lib/http/content-disposition.ts` (+ test), `src/server/download/sources.ts` (+ test),
  `src/app/api/download/source/[dataset]/route.ts` (+ `route.test.ts`)
- Modify: `src/app/api/uploads/[fileId]/route.ts` (import the shared `contentDisposition`), `src/store/datasets.ts`
  (+ tests in `src/store/datasets.test.ts`)

**Interfaces:**
- Produces:

```ts
// src/lib/http/content-disposition.ts
export function contentDisposition(name: string): string; // moved verbatim from the uploads route

// src/store/datasets.ts
export type SourceFile = { fileId: number; fileName: string; edited: boolean };
/** The active version's own file (edited false); else the newest earlier version (id below the active one) that has
 *  a file (edited true); null when the dataset has no active version or no version with a file. */
export async function sourceFileFor(store: Store, datasetKey: string): Promise<SourceFile | null>;

// src/server/download/sources.ts
export function isSourceKey(key: string): boolean; // known family + length <= 200
export type SourceItem = { dataset: string; fileName: string | null; edited: boolean };
export type DownloadPageId = "home" | "atl" | "digital-performance" | "ooh" | "influencer" | "calendar" | "fy-spend"
  | "channel-electronic" | "channel-digital" | "channel-press-radio"
  | "billing-overview" | "billing-vendors" | "billing-sheet" | "billing-ooh";
/** The Source Excel items for a page, in menu order. ctx gives what decides the multi-file pages. */
export async function pageSources(store: Store, page: DownloadPageId, ctx: { atlFirst?: string | null; digitalBusinesses?: string[] | null }): Promise<SourceItem[]>;
```

Page to datasets: home → `fy`, `ooh-sites`, every active `atl:*` (by key), every active `digital:*`; atl → every
active `atl:*`, `atl:<atlFirst>` first when given; digital-performance and influencer → `digital:<slug>` for each slug
in `digitalBusinesses` (all active `digital:*` when null); ooh → `ooh-sites`; calendar → `calendar`; fy-spend → `fy`;
channel-* → `channel`; billing-overview/vendors/sheet → `billing`; billing-ooh → `billboard`. Only datasets with an
active version are listed. `fileName` null means "No uploaded file" (greyed). `isSourceKey`:
`/^(fy|calendar|channel|billing|billboard|ooh-sites)$/` or `/^(atl|digital):[^\/\\\u0000-\u001f]{1,100}$/`.

Route `GET /api/download/source/[dataset]` (dataset is `encodeURIComponent`-ed in the link):
1. rate limit (constraints) → 429 "Too many downloads. Try again in a minute." with `Retry-After`;
2. `can({ kind: isAdmin() ? "admin" : "viewer" … }, "read")` exactly as the policy module expects (read its
   signature; today read is always true);
3. decode; `!isSourceKey` → 404 "Not found.";
4. `sourceFileFor` null → 404 "No uploaded file for this data yet.";
5. `getFile(store, fileId)` → bytes with `Content-Type` XLSX MIME, `Content-Disposition: contentDisposition(name)`,
   `Cache-Control: no-store`, `X-Content-Type-Options: nosniff`.
No admin check (viewers get Source Excel, decision 3).

- [ ] **Step 1: Failing tests.**
  - `content-disposition.test.ts`: plain name; a Bangla name keeps `filename*` UTF-8 and an ASCII `filename` with `_`;
    quotes and backslashes replaced.
  - `datasets.test.ts` (`createTestStore()`): upload version with file → `{ fileName, edited: false }`; then a manual
    version (no file) on the same key → the earlier file with `edited: true`; manual only → null; restore back to the
    upload → `edited: false`; unknown key → null; a later upload on another key never leaks into this key.
  - `sources.test.ts`: `isSourceKey` accepts `fy`, `atl:Savlon Soap`, `digital:salt`; refuses `../fy`, `atl:`,
    `x:y`, 201 characters, control characters. `pageSources` on a store with fy (upload), channel (manual only) and
    two atl keys: home lists fy and atl keys; channel-digital gives `[{ dataset: "channel", fileName: null }]`;
    atl with `atlFirst` puts that key first; ooh with no ooh-sites dataset gives [].
  - `route.test.ts` (call `GET` with a `Request` and `{ params: Promise.resolve({ dataset }) }`, store from
    `createTestStore()` the way `src/app/api/ooh/photos/[id]/route.test.ts` does it): 200 with the exact original
    bytes and headers for an uploaded dataset, as a signed-out viewer; 404 for `../etc`, for an unknown family, for a
    known key with no file; 429 on the 121st call in a minute from one IP (reset limiters in `beforeEach` with
    `resetNamedRateLimiters()`).
- [ ] **Step 2:** run, see FAIL.
- [ ] **Step 3:** implement. `sourceFileFor`: read `dataset.activeVersionId`; if null → null; the active version's
  `fileId` set → join `uploadFile.name` → `{ edited: false }`; else select the newest `datasetVersion` with the same
  key, `fileId` not null and `id < activeVersionId`, joined to `uploadFile.name` → `{ edited: true }`; else null.
  Move `contentDisposition` and import it in the uploads route (no behaviour change there).
- [ ] **Step 4:** run the new tests plus `src/app/api/uploads` tests → PASS.
- [ ] **Step 5: Commit.** `feat(download): Source Excel route for every viewer, last uploaded file when edited`

---

### Task 3: Report route, registry, Download menu, and the 2.3 OOH vertical slice

**Files:**
- Create: `src/server/download/pages.ts` (+ test), `src/server/download/builders/ooh.ts` (+ test),
  `src/app/api/download/[page]/[format]/route.ts` (+ `route.test.ts`), `src/components/shell/download-menu.tsx`
  (+ `download-menu.test.tsx`), `e2e/downloads.spec.ts`
- Modify: `src/app/(modules)/ooh/page.tsx` (header renders the menu when sites exist)

**Interfaces:**
- Consumes: Task 1 `Report`, `reportXlsx`, `reportCsv`, `reportFileName`, `XLSX_MIME`, `CSV_TYPE`; Task 2
  `pageSources`, `DownloadPageId`, `contentDisposition`.
- Produces:

```ts
// src/server/download/pages.ts
export type BuildCtx = { store: Store; business: { slug: string; name: string } | null; query: URLSearchParams; today: string };
export type ReportBuilder = (ctx: BuildCtx) => Promise<Report | null>; // null = the page has no data yet
export const DOWNLOAD_PAGE_IDS: readonly DownloadPageId[];
export function isDownloadPage(s: string): s is DownloadPageId;
export function registerBuilders(): Record<DownloadPageId, ReportBuilder>; // pages not built yet return null
export async function buildReport(page: DownloadPageId, ctx: BuildCtx): Promise<Report | null>;

// src/components/shell/download-menu.tsx ("use client")
export function DownloadMenu(props: { page: DownloadPageId; sources: SourceItem[] }): JSX.Element;
```

- Route `GET /api/download/[page]/[format]`: rate limit (same named limiter as Task 2) → read check → `page`
  allowlist and `format` in `xlsx|csv` else 404 "Not found." → `buildReport(page, { store, business:
  await getBusinessChoice(), query: new URL(req.url).searchParams, today: todayDhaka() })` → null gives 404
  "No data yet." → file with `Content-Disposition: contentDisposition(reportFileName(report, format))`, type
  `XLSX_MIME` or `CSV_TYPE`, `no-store`, `nosniff`. A thrown error is caught: 500 "Could not build this download.",
  logged with `console.error` (no detail in the body).
- `DownloadMenu`: trigger `buttonVariants({ variant: "outline", size: "sm" })` with a download icon (lucide
  `Download`, the icon set the app already uses) and the text "Download", `data-testid="download-menu"`;
  `DropdownMenuContent align="end"`; a group label "Source Excel" with one item per source: an `<a>` to
  `/api/download/source/${encodeURIComponent(dataset)}` showing the file name, and under it the note
  "Last uploaded file. Later edits are not in it." when `edited`; a source with `fileName` null shows a greyed,
  non-link item "No uploaded file". Then a separator, group label "This page as shown", items "Excel (.xlsx)" and
  "CSV (.csv)" linking to `/api/download/${page}/${format}${window.location.search}` (read the search at click time,
  so the current filters go with it; the server render uses an empty search). Menu content min width 16rem, max
  width `calc(100vw - 2rem)`, long file names wrap (`break-all`). Items are real links with the `download`
  attribute. With no sources the "Source Excel" group is left out.
- OOH builder (`builders/ooh.ts`): same recipe as `src/app/(modules)/ooh/page.tsx` (sites from `OOH_SITES_KEY`,
  catalog, fy dataset, `parseOohParams` on the query, `today`). Null when there are no sites. Report:
  - title "OOH Media Performance", subtitle as the page's, business, filters `["Business: <name or All>", "FY <yyyy-yy>"]`;
  - keys from `view.kpis` with raw numbers (look for the raw twin of each text value in the builder; add a raw
    field to the view only if none exists, with a unit test);
  - tables: "Sites by division" (Division, Sites, Cost (BDT), Share (pct)) with the total row; "Cost by month"
    (Month, one column per business, Total) when present; "All billboard sites" with every column of the sites table
    except Photo and Map pin, plus Latitude and Longitude (SL int, Location, City, Division, Brand, Size / format,
    Vendor, Business, Status (Live / Upcoming / Ended / No dates), Start (date), End (date), Contract cost (BDT) int,
    Per month (BDT) int, FY <yy-yy> (BDT) int); "FY spend by month" when the FY report exists.
- Page wiring: `ooh/page.tsx` header passes `<DownloadMenu page="ooh" sources={await pageSources(store, "ooh", {})} />`
  as the last header child, only when the page has sites.

- [ ] **Step 1: Failing tests.**
  - `pages.test.ts`: `isDownloadPage` accepts all 14 ids and refuses `ooh/../x`, `OOH`, ``; `buildReport` for a page
    with no builder yet returns null.
  - `builders/ooh.test.ts`: with his Billboard master sheet loaded into `createTestStore()` (as `src/lib/pages/ooh.test.ts`
    or the OOH server tests do), the report has the title, the filters for business null and `fy=2027`, the "All
    billboard sites" table with 40 rows and the 15 headings above, SL 1 first, Status values only from the four words,
    a cost cell equal to the page's value for that site, and the division total equal to the KPI site count; with a
    business chosen, only that business's sites.
  - `route.test.ts`: 404 for an unknown page or format; xlsx 200 with the file name pattern
    `MediaMind_OOH-Media-Performance_All_\d{4}-\d{2}-\d{2}\.xlsx` and the headers; csv 200 starting with the BOM;
    `?fy=2027` changes the FY filter line; a business cookie (`aci-business=<slug>`) changes the business line (mock
    or set `cookies()` the way existing route tests do; if none do, factor the business lookup through a parameter
    the test can pass); 404 "No data yet." on an empty store; 429 after the limit.
  - `download-menu.test.tsx` (`renderToStaticMarkup`, the menu opened via the content component or by rendering the
    content list function you extract for testability): links, the note text, the greyed item, no "Source Excel"
    label with no sources, the exact texts.
- [ ] **Step 2:** run, FAIL.
- [ ] **Step 3:** implement as above.
- [ ] **Step 4:** unit tests PASS. e2e `e2e/downloads.spec.ts` test 1 (OOH): open `/ooh?fy=2027` on the e2e store
  with the master sheet uploaded (reuse `e2e/ooh-helpers.ts`), click Download, see the two groups; click "Excel
  (.xlsx)" with `page.waitForEvent("download")`, read the file with `xlsx`: sheet names start with "Summary" and
  include "All billboard sites", row count equals the sites table row count on the page; CSV download starts with
  the BOM; Source Excel downloads a file whose bytes equal the uploaded master sheet; the same three work signed out.
- [ ] **Step 5: Commit.** `feat(download): Download menu with Excel and CSV, first on 2.3 OOH`

---

### Task 4: Builders and menus for Home, 2.1 ATL, 2.2 Digital, 2.4 Influencer

**Files:** Create `src/server/download/builders/home.ts`, `atl.ts`, `digital.ts`, `influencer.ts` (+ a test each);
modify the four pages' headers and `registerBuilders()`.

Each builder repeats its page's recipe (see each `page.tsx`: datasets, catalog, `getUsdRate`, business, the page's
`parse…Params` on `ctx.query`) and maps the view to a `Report`. Use raw numbers; percentages as fractions. Null when
the page shows its empty state.

- Home (`homeView`, `oohSnapshot`): title "Home"; filters business; keys from the FY cards (raw), tables "FY spend by
  month" (Month + one column per medium, BDT Mn dec), "Spend by brand" (Brand, Business, each medium, FYTD, Last FY,
  % of last FY), "ATL snapshot" and "Digital snapshot" (Figure, Value), "OOH snapshot" (Figure, Value) and
  "Sites ending soon" (Location, Brand, End date) when sites exist. Menu sources: `pageSources(store, "home", {})`.
- 2.1 ATL (`atlView`): filters business, month, category in view; keys = the detail cards of the category in view;
  tables "Categories" (overview rows), "<category> GRP by month", "<category> SOV by month", "<category> competitive
  set" (with total row), "<category> ranking". Sources: `pageSources(store, "atl", { atlFirst: <category key in view> })`.
- 2.2 Digital (`digitalView` with the query's params and `all: true` forced): filters business, platform, brand,
  month; keys = cards (USD as on the page, unit "USD"); tables "Spend by month" (Month + per platform), "Spend by
  brand", and "Meta", "YouTube", "TikTok" tables with every row and the total row. Text cells that carry numbers
  (`Cell.text`) must be written from the raw value: find the raw number in the view's source rows, or add a raw value
  next to `text` in the view (with a unit test). Sources: `pageSources(store, "digital-performance", { digitalBusinesses: view.businesses slugs })`.
- 2.4 Influencer (`influencerView`): filters business, platform; keys = cards (BDT Mn at the stored USD rate, same as
  the page); tables "Spend by month", "Spend by brand", "Posts" (every post, `postCells` columns with raw numbers).
  Sources: same rule as 2.2.

Tests per builder (with his real files where the page tests use them): title, filters, table titles and headings,
row counts equal the page's (all rows), two exact values equal to what the page shows, business filter narrows.
e2e: add to `e2e/downloads.spec.ts` a Home test and a 2.2 test (Excel opens, the "Meta" sheet row count equals the
page's count with Show all).

Commit: `feat(download): Home, ATL, Digital and Influencer downloads`

---

### Task 5: Builders and menus for 3.1 Calendar, 3.2 FY Media Spend, 4.1 to 4.3 Channel

**Files:** Create `builders/calendar.ts`, `fy-spend.ts`, `channel.ts` (+ tests); modify those pages' headers
(`channel-page.tsx` once for all three) and the registry.

- 3.1 Calendar (`calendarView`): filters business, view, media, sheet month or FYTD; keys = cards; tables
  "Spend by month" (chart columns, BDT Mn per medium), "Sheet <month or FYTD>" (group, brand, medium columns, total,
  with group and grand total rows bold) and "Notes" (Month, Note) when notes exist. The Oct'26 grand total must equal
  39.327 (his answer key). Sources: calendar.
- 3.2 FY Media Spend (`fySpendView`): filters business, media; keys = cards per medium; table "Brand by month"
  (Group, Brand, 12 months, FYTD, Last FY, % of last FY; null months stay empty, group totals and grand total bold).
  Sources: fy.
- 4.x Channel (`channelView` with `sheetKey` elec, dig or pr, `rows` param): no business filter (filters line
  "Business: not used on this page" is NOT written; only the rows filter); keys = cards; tables "<channel page title>"
  (SL, Name, 12 months, Total, Share) with totals and contribution rows; "Share by channel" (chart data). Sources:
  channel.

Tests as in Task 4, plus the 39.327 check. e2e: one Channel page and the Calendar page in `downloads.spec.ts`.

Commit: `feat(download): Calendar, FY Media Spend and Channel downloads`

---

### Task 6: Builders and menus for 5.1 to 5.4 Billing

**Files:** Create `builders/billing.ts` (5.1 to 5.3) and `builders/ooh-bills.ts` (5.4) (+ tests); modify the four
pages' headers and the registry.

- 5.1 (`billingOverview`): filters business, FY, vendor; keys = cards; tables "By media", "By business",
  "Unbilled by media" (PO, Billed, Unbilled, Billed %).
- 5.2 (`vendorStatement`): keys = vendor cards; tables "Vendors" (BDT Mn) and "Statement <vendor>" (BDT, running
  balance, total row) when a vendor is in view.
- 5.3 (`billingSheet` with `all: true` forced): filters business, FY, quarter, unbilled only; the 22 columns with
  every row and the totals row. `rows` are formatted strings today: write numbers from the raw source (`br` rows) or
  add raw values to the view (with a unit test); every money column must be numeric in Excel.
- 5.4 (`oohBills` with `all: true` forced): filters business, FY, quarter, status; keys = cards; tables "By status",
  "By vendor", "Bills" (every bill, dates as dates; "unread" dates written as their text) with the total row.
- Sources: billing (5.1 to 5.3), billboard (5.4).

Tests as in Task 4. e2e: 5.3 (Excel row count equals the page's matched count, all 22 headings) and 5.4.

Commit: `feat(download): Billing downloads`

---

### Task 7: Walk, phone, dark mode, viewer

**Files:** Modify `e2e/downloads.spec.ts`.

- [ ] A walk over all 14 pages on the seeded e2e store: each page with data shows the Download menu; Excel and CSV
  download and parse; the Summary sheet title equals the page h1; a page in its empty state has no menu.
- [ ] Signed out: the same menu; Source Excel works.
- [ ] 375 px: the menu opens inside the viewport (no sideways page scroll, the menu's right edge within 375), in
  light and dark mode.
- [ ] Run the full Playwright suite; known old failures (competitors, sample-data) only.
- [ ] Commit: `test(download): walk every report page, phone, dark mode and viewer`
