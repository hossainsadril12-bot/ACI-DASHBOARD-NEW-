# Phase 5: Downloads (part C: PowerPoint)

Date: 8 Dec 2026. Framed with Sadril in chat on 8 Dec 2026, after part B (PDF) was merged (main d3cbc8b).

## Why

PRD v2.1, section 7 "Downloads": "... and PowerPoint in the Media Department slide format." "Downloads follow the
filters on screen." Acceptance: "Every download option produces a file that opens in Excel, PDF reader or
PowerPoint."

Parts A and B built the Download menu, Excel, CSV and PDF on the 14 report pages from one report per page
(`src/lib/export/report.ts`, builders in `src/server/download/builders/`). Part B added chart data and main columns to
the report. Part C adds PowerPoint on the same reports.

## Decisions

Earlier (Sadril, 7 Dec 2026, Phase 5 spec):
1. PowerPoint uses our own clean design (the dashboard's colours and style), not the client's coded layout. Same
   content: cover, key numbers, charts, tables.
2. PowerPoint charts are real, editable PowerPoint charts, not pictures.

New (Sadril, 8 Dec 2026):
3. Long tables: one slide per table with its first 15 rows, and the line
   "First 15 of 128 rows. Full list in the Excel download." Shorter tables show every row.
4. Font: DM Sans, the dashboard's font, on every slide. Known trade-off, accepted: a PC without DM Sans shows
   PowerPoint's swapped font. Text boxes keep spare room so a wider swapped font is less likely to spill.
5. One chart per slide.
6. The slide wireframe shown in chat on 8 Dec is approved: cover, key numbers, one slide per chart, one slide per
   table (first 15 rows), DM Sans, 16:9.

## Scope of part C

In scope:
- "PowerPoint (.pptx)" in the Download menu's "This page as shown" group, after "PDF (.pdf)", on all 14 report pages.
- A PowerPoint writer that turns any report into a .pptx file with real charts.
- Tests: the slide planner, the writer, the route, and an e2e per section.

Out of scope:
- Any change to Excel, CSV, PDF or Source Excel, or to the report builders' data.
- Downloads on 6.x Data Entry and 7.x Settings (not report pages).
- The OOH map picture (2.3), as in the PDF.
- Embedding the DM Sans font file in the .pptx (PowerPoint font embedding is not possible from the library; see
  decision 4).
- Speaker notes, slide animations, a logo image.

## Design

### The menu

- "This page as shown" gets a fourth item after PDF: "PowerPoint (.pptx)". Same link pattern:
  `/api/download/<page>/pptx?<the page's own query>`.
- The menu shows and hides exactly as in parts A and B.

### The deck (16:9, 13.33 x 7.5 inches)

Every slide: white background, DM Sans, text in the app's dark grey (#374151), titles in the app's navy (#1e293b),
thin grey rules (#d1d5db), margins of 0.5 inch.

1. Cover slide:
   - Small line "Media Mind · ACI Limited".
   - The page title, large; the page subtitle under it.
   - The business: its name, or "All businesses".
   - The filters as small outlined chips, the same words as the PDF and the Excel Summary sheet.
   - "Downloaded 8 Dec 2026".
   - No footer and no slide number on the cover.
2. Key numbers slide(s): title "Key numbers", cards in rows of 4, at most 8 cards (2 rows) per slide; more keys go on
   the next slide with the same title. Each card: label, value, unit, the same values and formats as the PDF. A page
   with no key numbers has no key numbers slide.
3. One slide per chart, in the report's chart order: the chart title on top, the unit under it ("BDT Mn"), then the
   chart filling the rest of the slide.
4. One slide per table, in the report's table order: the table title on top, then the table, then the note line when
   rows or columns are cut.
5. Footer on every slide but the cover: "Media Mind · <page title> · <business, or All businesses>" on the left and
   the slide number "2 / 9" on the right.

### Charts (real PowerPoint charts)

- Made with the library's native charts, so the client can click a chart in PowerPoint and edit its data.
- Kinds, from the report's chart data:
  - columns: vertical columns, the series stacked.
  - bars: horizontal bars, the series stacked, the first row at the top (the page's order).
  - lines: one line per series.
- Total rows of the table are not drawn.
- Colours: the same as the PDF. Medium and platform names use their fixed colours (TV, Digital, Print/Press, OOH,
  Radio, Meta, YouTube, TikTok); then the chart's own colours (for example 5.1 Unbilled amber, 5.4 Paid and Awaiting);
  then the app's chart palette. One-series bars with per-row colours (5.4 bills by status) keep a colour per bar.
- A legend at the bottom when the chart has more than one series.
- Value axis numbers: thousands commas; decimals as the column kind says (pct as 0%).
- A bars chart with more than 15 items draws the first 15 (the page's order), and the line
  "First 15 of 40 items. Full list in the Excel download." sits under the chart.
- A chart whose table has no rows is left out (no empty slide).

### Tables

- Columns: the table's main columns when the builder set them (the same 10 as the PDF), otherwise every column.
- Rows: at most 15 rows that are not total rows, then the table's total rows (bold) at the end.
- Text size starts at 12 pt and steps down (12, 11, 10, 9, 8) until the columns fit the slide width and the rows fit
  the slide height. Long text wraps inside its cell. If 15 rows still do not fit at 8 pt, the slide shows as many rows
  as fit, and the note says the real number.
- The heading row has a light grey fill (#f3f4f6) and bold text. Numbers are right-aligned. Numbers use the same look
  as the PDF (BDT Mn with 2 decimals and commas, whole BDT and counts with commas, percent with 1 decimal, dates as
  "1 Jul 2026", empty cells empty).
- The note line under the table, with the real numbers:
  - rows cut: "First 15 of 128 rows. Full list in the Excel download."
  - columns cut: "10 of 22 columns. All columns in the Excel download."
  - both: "First 15 of 128 rows and 10 of 22 columns. Everything is in the Excel download."
- A table with no rows is left out (no empty slide).
- Widths are measured with the real DM Sans metrics (the same measure the PDF uses), with 10% spare room per cell for
  a swapped font (decision 4).

### How it is built

Chosen: approach 1.
- Approach 1 (chosen): a PowerPoint writer on the server built on `pptxgenjs` (MIT licence), the most used library for
  making .pptx files in JavaScript. It makes native charts and tables. A pure planner decides every slide and layout
  rule; the writer only places what the plan says. Same pattern as the PDF.
- Approach 2 (not chosen): write the PowerPoint XML by hand. No new dependency, but charts in raw OOXML are a lot of
  code to get right.
- Approach 3 (not chosen): put the PDF's chart pictures on slides. Not editable; breaks decision 2.

Shared with the PDF, moved into `src/lib/export/` modules the PDF already uses: the series colours, the cell number
look, and the text measure.

### Route and safety

- The existing route `GET /api/download/<page>/<format>` accepts `pptx` as a fourth format (allowlist), with the same
  business cookie, page query, rate limit and headers:
  `Content-Type: application/vnd.openxmlformats-officedocument.presentationml.presentation`,
  `Content-Disposition: attachment` with a safe file name, `Cache-Control: no-store`, `X-Content-Type-Options: nosniff`.
- File name: `MediaMind_<page>_<business or All>_<YYYY-MM-DD>.pptx`.
- Errors as in parts A and B: plain message, no stack trace or path. No data is 404 "No data yet".
- Report text is only placed as text; nothing is run. No images, no links, no outside fetches in the deck.
- `pptxgenjs` is checked with npm audit before it lands; no known High or Critical advisories allowed.

### Copy

No em-dashes in any new visible text. New words: "PowerPoint (.pptx)", "Key numbers",
"First 15 of 128 rows. Full list in the Excel download.", "10 of 22 columns. All columns in the Excel download.",
"First 15 of 128 rows and 10 of 22 columns. Everything is in the Excel download.",
"First 15 of 40 items. Full list in the Excel download.", "2 / 9", "All businesses".

## Tests

- Unit, planner: cover first; key slides of at most 8 cards, none when there are no keys; one slide per chart and per
  table in order; empty tables and charts left out; 15-row cap with total rows kept; main columns; the three note
  texts; text size steps down for a wide table and never under 8 pt; fewer rows when 15 do not fit at 8 pt, and the
  note then says so; bars charts capped at 15 items with the note; slide numbers and footer text.
- Unit, writer: the file is a zip that opens; slide count matches the plan; each chart is a native chart part
  (`ppt/charts/chartN.xml`) of the right kind (bar with column or bar direction, line), stacked where it should be;
  series colours in the chart XML; DM Sans in the slides; the cover has the page title; the table cells hold the PDF
  number look.
- Route: `pptx` gives the PowerPoint type with the right headers and file name; an unknown format is still 404.
- e2e: on one page per section, signed out, the item sits right after PDF, the file name is right, the file is a zip
  with the page title inside; the Business filter carries into the file name; the menu still fits at 375 px in light
  and dark mode.

## Assumed

- One deck per page, the same page as on screen; no "all pages in one deck".
- 15 rows, 15 bar items and 8 key cards per slide are fixed rules, not settings.
- No logo image (no client logo file was given); the cover uses the "Media Mind · ACI Limited" line, as the PDF does.
