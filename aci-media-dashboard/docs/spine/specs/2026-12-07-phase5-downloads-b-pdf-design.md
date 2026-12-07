# Phase 5: Downloads (part B: PDF)

Date: 7 Dec 2026. Framed with Sadril in chat on 7 Dec 2026, after part A was merged (main 499cefe).

## Why

PRD v2.1, section 7 "Downloads": "Excel (a sheet per table), CSV, PDF (key numbers, charts, tables) and PowerPoint in
the Media Department slide format." "Downloads follow the filters on screen." Acceptance: "Every download option
produces a file that opens in Excel, PDF reader or PowerPoint."

Part A built the Download menu, Source Excel, Excel and CSV on the 14 report pages, from one "report" per page
(`src/lib/export/report.ts`, builders in `src/server/download/builders/`). Part B adds PDF on the same reports.

## Decisions (Sadril, 7 Dec 2026)

1. Long lists: a table with more than 200 rows shows its first 200 rows, then the line
   "Showing 200 of 2,956 rows. The Excel download has them all." Shorter tables show every row.
2. Wide tables: the PDF shows about 10 main columns of the very wide tables, with the line
   "Showing 10 of 22 columns. The Excel download has them all." (Option C of the wireframe.)
3. Layout follows the black-and-white wireframe shown in chat on 7 Dec: A4 sideways, a summary page with filters and
   key numbers, then charts, then tables, with a footer on every page.
4. Earlier, for all of Phase 5: our own clean design in the dashboard's colours (same rule as the PowerPoint).

## Scope of part B

In scope:
- "PDF (.pdf)" in the Download menu's "This page as shown" group, on all 14 report pages.
- A PDF writer that turns any report into a PDF.
- Chart data added to the report shape, so the PDF draws the page's charts. Part C (PowerPoint) uses the same chart
  data for its real, editable charts.
- Tests: the PDF writer, the chart data of every page, the route, and an e2e per section.

Out of scope:
- PowerPoint (part C).
- Any change to Excel, CSV or Source Excel. They keep every row and every column.
- Downloads on 6.x Data Entry and 7.x Settings (not report pages).
- The OOH map picture (2.3). The PDF shows the division chart and tables, not the map.

## Design

### The menu

- "This page as shown" gets a third item after CSV: "PDF (.pdf)". Same link pattern as Excel and CSV:
  `/api/download/<page>/pdf?<the page's own query>`.
- The menu shows and hides exactly as in part A (no data, no menu).

### The page layout (A4 sideways)

- Page 1, summary:
  - Small line "Media Mind · ACI Limited", then the page title, then its subtitle.
  - The filters as small outlined chips ("Business: Salt", "FY 2026-27", "Month: Oct 2026"), the same words as the
    Excel Summary sheet.
  - "Downloaded 7 Dec 2026" on the right of the title.
  - The key numbers as cards in rows of up to 5: label, value, unit. Same values and units as the page.
- Then the page's charts, two side by side, each with its title. A chart never splits across pages.
- Then the tables, in page order. Each table has its title. The heading row repeats at the top of every page the
  table runs onto. Total rows are bold. Numbers are right-aligned.
- Footer on every page: "Media Mind · <page title> · <business, or All businesses>" on the left and
  "Page X of Y" on the right.
- Colours: the dashboard's own. Text in the app's dark grey, headings in the app's navy, thin grey rules, charts in
  the same colours as on the page (medium, platform and status colours; the app's chart colours elsewhere).
  White background (the PDF does not follow dark mode).
- Font: DM Sans, the app's own font. If a text has Bangla letters (none today; an admin could type a Bangla name),
  those letters use Noto Sans Bengali so they never show as empty boxes.

### Numbers in the PDF

Same look as the screen, not raw Excel numbers:
- BDT Mn and other decimals: 2 decimals with thousands commas (1,234.57).
- Whole BDT and counts: thousands commas (1,200,000).
- dec4 (latitude, longitude): 4 decimals.
- Percent: 1 decimal and a % sign (25.3%).
- Dates: "1 Jul 2026".
- Empty cells stay empty.

### Long and wide tables

- A table with more than 200 rows (not counting total rows) shows the first 200 rows and keeps its total rows at the
  end. Under it: "Showing 200 of 2,956 rows. The Excel download has them all." (with the real numbers).
- A wide table that the builder marks with main columns shows only those, in the same order as on the page. Under
  it: "Showing 10 of 22 columns. The Excel download has them all." When both apply, one line says both:
  "Showing 200 of 2,956 rows and 10 of 22 columns. The Excel download has them all."
- The main columns (set in each builder, the same for every business and filter):
  - 5.3 Master sheet (22): SL, Media/ Vendor, Business, Brand, Month, Media, PO Number,
    PO Amount (incl. VAT) (BDT), Bill Amount (BDT), Unbilled Amount (BDT).
  - 5.4 Bills (18): SL, Name of the Media/ Vendor, Business, Brand, Location, Start Date, End Date,
    PO Amount (BDT), Bill Amount (BDT), Status.
  - 2.2 Meta (24): Brand, Business, Month, Content Type, Reach, Impressions, CPM (USD), Clicks, CTR, Spent (USD).
  - 2.2 YouTube (20): Brand, Business, Month, Content Type, Impressions, CPM (USD), TrueView, Clicks, CTR,
    Spent (USD).
  - 2.2 TikTok (20): Brand, Business, Month, Content Type, Reach, Impressions, CPM (USD), Clicks, CTR, Cost (USD).
  - 2.3 All billboard sites (16): SL, Location, Division, Brand, Vendor, Status, Start, End,
    Contract cost (BDT), FY <year> (BDT).
  - Main columns are picked by heading name, so a month or FY heading that changes with the data still matches.
- Every other table keeps all its columns (the 17-column month tables of 3.2 and 4.1 to 4.3 included: they are
  short numbers). The text size starts at 8 pt and steps down to no less than 6.5 pt until the table fits the page
  width. Long text wraps onto more lines inside its cell; nothing is cut.

### Charts

- The report gets a list of charts. Each chart points at one of the report's tables (the chart data is already a
  table, for example "Spend by month"), names the column that gives the labels and the columns that give the
  series, and says its kind:
  - columns: vertical columns per month, the series stacked (monthly spend by medium, cost by month by business).
  - bars: horizontal bars per item, the series stacked (spend by brand, sites by division, bills by status).
  - lines: one line per series (GRP by month, SOV by month).
- Total rows of the table are not drawn. Each chart has a small legend when it has more than one series, and the
  unit under its title (for example "BDT Mn").
- The charts per page, the same as on screen:
  - Home: monthly spend by media (columns); spend by business or top brands (bars).
  - 2.1 ATL: GRP by month (columns); SOV by month (lines).
  - 2.2 Digital: spend by month and platform (columns); spend by business or brand (bars).
  - 2.3 OOH: cost by month by business (columns); sites by division (bars); FY spend by month (columns) when the
    FY file exists.
  - 2.4 Influencer: spend by month and platform (columns); spend by brand (bars).
  - 3.1 Calendar: the spend chart (columns).
  - 3.2 FY Media Spend: no chart (the page has none).
  - 4.1 to 4.3: monthly spend (columns); share by channel (bars).
  - 5.1: billed vs unbilled (columns); unbilled by media (bars).
  - 5.2 and 5.3: no chart (the pages have none).
  - 5.4: bills by status (bars); by vendor, paid vs awaiting (bars).
- Where a chart's table is not in the report yet, the builder adds it, so Excel gets that table too (for example
  "Sites by division" is already there; any missing chart table is added).

### How it is built

Chosen: approach 1.
- Approach 1 (chosen): a PDF writer on the server, built on the `pdfkit` library, turns any report into a PDF:
  the same pattern as part A's Excel and CSV writers. Charts are drawn as sharp vector shapes from the chart data.
  Fast (well under a second per page) and needs nothing on the server beyond Node.
- Approach 2 (not chosen): a headless Chrome on the server prints an HTML version of the page. Best text rendering,
  but the server package grows by about 300 MB, each PDF takes seconds, and it uses much more memory on a small
  server.
- Approach 3 (not chosen): the browser's own "Print to PDF". Not a real download, looks different in every browser,
  cannot be tested, and the client's people would have to pick print settings.

New pieces this adds to the app:
- `pdfkit` (MIT licence) as a dependency. Checked with npm audit before it lands; no known High or Critical
  advisories allowed.
- Two font files in the repository: DM Sans and Noto Sans Bengali (both SIL Open Font License, free to ship),
  taken from Google's official fonts repository.

### Route and safety

- The existing route `GET /api/download/<page>/<format>` accepts `pdf` as a third format (an allowlist), with the
  same reading of the business cookie and page query, the same per-IP rate limit, and the same headers:
  `Content-Type: application/pdf`, `Content-Disposition: attachment` with a safe file name, `Cache-Control: no-store`,
  `X-Content-Type-Options: nosniff`.
- File name: `MediaMind_<page>_<business or All>_<YYYY-MM-DD>.pdf`.
- Errors as in part A: plain message, no stack trace or path. No data is 404 "No data yet".
- No user text is run or interpreted; report text is only drawn as text.

### Copy

No em-dashes in any new visible text. New words: "PDF (.pdf)", "Showing 200 of 2,956 rows. The Excel download has
them all.", "Showing 10 of 22 columns. The Excel download has them all.", "Page X of Y", "All businesses".

## Tests

- Unit, PDF writer: the file starts with `%PDF-` and opens; page count grows with rows; the footer and page numbers
  are on every page; the 200-row cap and its line; main columns and their line; the combined line; total rows kept
  after the cap; text size never under 6.5 pt; a chart is never split across pages; Bangla text uses the Bangla
  font; number formats (BDT Mn, whole BDT, percent, dates, empty cells).
- Unit, chart data: for each of the 14 pages, the report's charts point at real tables and real columns, and match
  the page's chart list above (from his real files where the builder tests already use them).
- Route: `pdf` gives `application/pdf` with the right headers and file name; unknown format is still 404; the
  filters change the PDF.
- e2e: on one page per section, open the menu, download the PDF, check it is a real PDF with its page title inside;
  signed out works; the menu still fits at 375 px and in dark mode.

## Assumed

- One PDF per page, the same page as on screen; no "all pages in one PDF" report.
- The OOH map is not drawn in the PDF (part B); the division chart and tables carry the same facts.
- 200 rows and about 10 main columns are fixed rules, not settings.
