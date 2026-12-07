# Phase 5: Downloads (part A: Download menu, Source Excel, Excel, CSV)

Date: 7 Dec 2026. Framed with Sadril in chat on 7 Dec 2026.

## Why

PRD v2.1, section 7 "Downloads":
- "Every report section has a Download menu."
- "Source Excel: the file exactly as it was uploaded (same format)."
- "Excel (a sheet per table), CSV, PDF (key numbers, charts, tables) and PowerPoint in the Media Department slide format."
- "Downloads follow the filters on screen (business, brand, month) and the user's access."
- Acceptance: "Every download option produces a file that opens in Excel, PDF reader or PowerPoint."

## Decisions (Sadril, 7 Dec 2026)

1. PowerPoint uses our own clean design (the dashboard's colours and style), not the client's coded layout. Same
   content: cover, key numbers, charts, tables. (Part C.)
2. PowerPoint charts are real, editable PowerPoint charts, not pictures. (Part C.)
3. Source Excel is for everyone with the link, as the PRD says. No sign-in needed.
4. Phase 5 is built in 3 parts, each merged and shown before the next: A = Download menu + Source Excel + Excel +
   CSV; B = PDF; C = PowerPoint.
5. When the data has edits after the last upload, Source Excel still gives the last uploaded file, with the note
   "Last uploaded file. Later edits are not in it."

## Scope of part A

In scope:
- A "Download" menu on the 15 report pages: Home, 2.1 ATL, 2.2 Digital, 2.3 OOH, 2.4 Influencer, 3.1 Calendar,
  3.2 FY Media Spend, 4.1 to 4.3 Channel, 5.1 to 5.4 Billing.
- Three formats in the menu: Source Excel, Excel, CSV.
- Unit tests per page's export content, route tests, and one e2e per format.

Out of scope (later parts or phases):
- PDF (part B) and PowerPoint (part C). The menu does not show them until they are built.
- Downloads on 6.x Data Entry and 7.x Settings pages (not report pages; the client's app has none there either).
- The old export routes (`/api/export/bills`, `/api/export/spend`) and the old pages: Phase 6 removes them.
- Per-person access: built but switched off (`PER_PERSON_ACCESS = false`). The download routes call the same read
  check the pages use, so they follow it when it is switched on.

## Design

### The menu

- An outline button "Download" in the page header, on the right, after the page's own controls. The same
  DropdownMenu control as the Columns button on 2.3 and 5.3.
- Two groups, in this order:
  - "Source Excel" (the original files). One item per source file, named by its file name.
  - "This page as shown": "Excel (.xlsx)" and "CSV (.csv)".
- When the page has no data yet (the "needs the file" empty state), the menu does not show.
- Viewers and the admin get the same menu.
- Phone: the same button; the menu fits at 375 px.

### Source Excel

- Gives back the original uploaded file, byte for byte, with its original file name.
- Which files each page offers:
  - Home: the FY spend file, the Billboard master sheet, every ATL category file and every Digital business file
    that has data, one item each.
  - 2.1 ATL: every category file (the category in view first).
  - 2.2 Digital and 2.4 Influencer: the Digital file of each business in view.
  - 2.3 OOH: the Billboard master sheet.
  - 3.1 Calendar: the Activity Calendar file.
  - 3.2 FY Media Spend: the FY spend file.
  - 4.1 to 4.3: the Channel Cost file (one file holds all three sheets).
  - 5.1 to 5.3: the Dashboard Media Final file.
  - 5.4: the Billboard Billing Status file.
- If the active data came from an upload, that file is given.
- If the active data has edits after the upload (a manual or edited version), the newest earlier version that has a
  file is given, and the item carries the note "Last uploaded file. Later edits are not in it."
- If the data was never uploaded as a file (manual entry only), the item shows greyed out with "No uploaded file".
- Source Excel does not follow the filters: it is the raw file.
- The route takes a dataset name, not a file id. A user can only get the file behind a page's own data, never an old
  or unrelated upload by guessing ids. The admin's Upload History download (by file id) stays admin only.

### Excel and CSV ("This page as shown")

- Built on the server from the same view the page renders, with the same filters: the business choice, and the
  page's own address filters (FY, month, category, platform, brand, media, quarter, status, vendor, and so on).
- "As shown" means the same filters and the same numbers. Two deliberate differences:
  - Every row is included. The "Show all" row limits on 2.2, 5.3 and 5.4 do not apply to downloads.
  - Every column is included. The Columns button on 2.3 and 5.3 only changes the screen.
- Excel:
  - A "Summary" sheet first: the page title, its subtitle, the filters in words (for example "Business: Salt",
    "FY 2026-27", "Month: Oct 2026"), "Downloaded 7 Dec 2026", then the key numbers (label, value, unit).
  - Then one sheet per table on the page, in page order. Chart data counts as a table (for example "Monthly spend
    by medium").
  - Money and counts are real numbers in Excel (not text), in the page's unit, with the unit in the column heading
    (for example "Spend (BDT Mn)"). Percentages are numbers with a % format. Dates are dates.
  - The heading row is bold and frozen. Total rows are bold.
  - Sheet names follow Excel's rules (31 characters at most, no `[]:*?/\`), unique within the file.
- CSV:
  - One file for the whole page: the same header lines as the Summary sheet, then "Key numbers", then each table
    under its own title line, with a blank line between tables.
  - UTF-8 with a byte-order mark so Excel opens Bangla and the taka sign correctly.
  - Numbers are plain (no thousands commas) so they stay numbers when opened.
- File name: `MediaMind_<page>_<business or All>_<YYYY-MM-DD>.xlsx` (or `.csv`), for example
  `MediaMind_OOH-Media-Performance_Salt_2026-12-07.xlsx`. The date is today in Dhaka.

### What each page exports (tables after the Summary sheet)

- Home: FY spend by month and medium; spend by brand (the brand table); the ATL snapshot; the Digital snapshot; the
  OOH snapshot figures and the sites ending soon.
- 2.1 ATL: the category overview; for the category in view, its key numbers, GRP by month, SOV by month, the
  competitive set and the ranking.
- 2.2 Digital: spend by month and platform; spend by brand; the Meta, YouTube and TikTok tables, all rows, with their
  totals.
- 2.3 OOH: sites by division; cost by month by business; all billboard sites (every column, Status included); the FY
  spend by month when the FY file exists.
- 2.4 Influencer: spend by month and platform; spend by brand; all posts.
- 3.1 Calendar: the spend chart data; the sheet for the chosen month (or FYTD), with notes.
- 3.2 FY Media Spend: the brand by month table with group totals and the grand total.
- 4.1 to 4.3: the channel table (12 months, total, share) with totals and contribution.
- 5.1: by media, by business, unbilled by media.
- 5.2: the vendor list; the statement of the vendor in view with its running balance.
- 5.3: the 22-column billing sheet, all rows, with totals.
- 5.4: bills by status; by vendor; all bills, with totals.

### How it is built

Chosen: the server builds the file from the page's view (approach 1).
- Approach 1 (chosen): one export builder per page turns its view into a neutral "report" shape (title, subtitle,
  filters, key numbers, tables of typed cells). One Excel writer and one CSV writer turn any report into a file. Parts
  B and C add a PDF writer and a PowerPoint writer for the same report shape. The numbers come from the same tested
  view functions as the screen, so a download can never disagree with the page, and each page's export is unit-tested
  against his real files.
- Approach 2 (not chosen): the browser reads the page on screen and writes the file (the client's app does this). It
  breaks when the screen layout changes, cannot be unit-tested, and turns formatted text back into numbers.
- Approach 3 (not chosen): one hand-written Excel route per page. Much more code, and PDF and PowerPoint would repeat
  it all.
- The xlsx writer is the `xlsx` package the app already uses. No new dependency in part A.

### Routes and safety

- `GET /api/download/<page>/<format>?<the page's own query>` for Excel and CSV, and
  `GET /api/download/source/<dataset>` for Source Excel.
- Public, like the pages. Each route reads the business cookie and the page's query with the page's own parsers
  (allowlists), so unknown values fall back to the page default.
- Rate-limited per IP with the app's existing limiter (the same kind as the OOH photo route).
- Responses carry `Content-Disposition: attachment` with a safe file name, `Cache-Control: no-store` and
  `X-Content-Type-Options: nosniff`.
- Errors return a plain message and a status code, never a stack trace or a path. An unknown page or dataset is 404.
  No data is 404 with "No data yet".

### Copy

No em-dashes in any new visible text. Plain words: "Download", "Source Excel", "This page as shown", "Excel (.xlsx)",
"CSV (.csv)", "Last uploaded file. Later edits are not in it.", "No uploaded file".

## Tests

- Unit: the report shape for each of the 15 pages, built from his real files where the page tests already use them
  (title, filters, key numbers, table headings, row counts, a few exact values that match the page); the Excel writer
  (sheet names, number cells, percent format, bold header and totals, frozen row); the CSV writer (BOM, quoting,
  plain numbers, blank line between tables); the file-name rule; the Source Excel choice (uploaded, edited after
  upload, manual only).
- Route: content type, Content-Disposition, no-store, nosniff, 404 for unknown page or dataset, 429 after the limit,
  filters from the query and the cookie change the file.
- e2e: on one page per section, open the menu, download Excel, CSV and Source Excel; the files open (parsed back with
  the `xlsx` package) and the numbers match the page; a viewer (signed out) can download; the menu fits at 375 px and
  in dark mode.

## Assumed

- "Every report section" means every report page, one menu per page, as in the client's app.
- The menu sits in the page header on every report page, including Home.
- Downloads include all rows and all columns, even when the screen limits them.
