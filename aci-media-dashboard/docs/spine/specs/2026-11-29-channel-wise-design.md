# 4 Channel Wise Spend pages (4.1 Electronic, 4.2 Digital, 4.3 Press & Radio)

Approved by Sadril on 29 Nov 2026 (FRAME, branch `phase3-channel`). Content reference: `docs/page-specs/02-ooh-calendar-fy-channel.md`, sections 4.1 to 4.3. Our UI design; his template is the content spec only.

## Goal

Show his Channel Cost file (or its Manual Entry edits) as three pages: TV channels, digital platforms, and newspapers and radio stations. All three share one layout. Totals must match his sheets.

## Decisions (FRAME)

- **Shared rules from 3.2 and 3.1:**
  - nothing is guessed for months not reported yet (those cells stay blank);
  - months come from the data;
  - the FY comes from `fyStartOf(active, now)`;
  - rows keep his sheet order;
  - names are shown exactly as in his sheet, with no brand-name conversion.
- **No Business filter** on these pages, as in the PRD: his Channel Cost file has no business column. The registry already sets `businessFilter: false` for 4.x.
- **The "updated" date is the active version's publish date,** for an upload or a Manual Entry save. It is never typed into the code.
- **View control:** "All (N)" | "With spend (n)", kept in the address as `rows=spend` (default all). Anything else means all.
- **Charts are plain elements** like the 3.1 chart. No chart library.

## Data

- **Dataset:** the active version of `channel`, holding `{ elec, dig, press }`. Each one is `{ rows: [{ sl, n, m[12] whole BDT (6 decimals stored, rounded only at display) }], notes: [[name, monthSum, sheetTotal | null]] }`.
- **Reported months:** month 1 up to the last month in which any row of that sheet has spend (counted per page).
- **Months after that:** blank cells.
- **Zero in a reported month:** "–".

## Page (same for each of the three)

Each page has its row noun: "Channel" (4.1), "Platform" (4.2), "Newspaper / station" (4.3).

**Header.**
- Titles: "4.1 Electronic Media", "4.2 Digital Media", "4.3 Press & Radio".
- Sublines: "TV spend by channel · FY 2026-27 · BDT · updated 11 Nov 2026", "Digital spend by platform · …", "Newspaper and radio spend by name · …".
- Control: segmented "All (35)" | "With spend (24)".

**Four cards.**
1. **"FY spend to date":** the total of all months, shown with `formatMn`. Sub line "Jul'26 to Oct'26 · FY 2026-27", or "No spend yet".
2. **"Oct'26 spend":** the last month with spend. Sub line "▲ 12% vs Sep'26" or "▼ 8% vs Sep'26", as a whole percent against the month before. It is blank when there is no earlier month or that month was 0.
3. **"Channels with spend":** rows with any spend, using the plural noun "Channels", "Platforms" or "Newspapers / stations". Sub line "of 35 listed".
4. **"Top channel":** the biggest row's name (noun in lower case: "Top platform", "Top newspaper / station"). Sub line "4.12 BDT Mn · 18% of total". Shows "–" when there is no spend.

**Two chart cards** side by side on desktop (3:2), stacked on a phone.
- **"Monthly spend":** sub line "BDT Mn · months with data". One column per reported month, with the 2-decimal value above each column, the month label below, and a `title` tooltip.
- **"Share by channel":** sub line "FY to date, BDT Mn". Horizontal bars for rows with spend, biggest first. Each bar shows the value in Mn, and its `title` gives "NN.N% of total". The list scrolls after 300px.

**Table card "Channel × month".**
- Sub line: "BDT · darker cells = higher spend · same layout as the sheet".
- Columns: "SL", the row noun, the 12 month labels, "Total", "%", "In Million".
- Rows keep his sheet order. With "With spend", rows with no spend are hidden.
- **Month cells:** whole BDT with thousands separators, with a tint of the accent that gets stronger with the value, scaled to the biggest cell in the table. A 0 in a reported month shows "–", and a not-reported month is blank.
- **Row columns:** "Total" is bold whole BDT, or "–" when 0. "%" is the row's share of the FY total to 1 decimal. "In Million" has 2 decimals.
- **Totals row "Total":** the column totals, the grand total, "100%" and Mn.
- **Shaded row "Contribution":** each reported month's share of the FY-to-date total, as a whole percent.
- **Footnote** (only when the sheet has notes): "Totals here add up every month. In the sheet, the Total column is blank or different for <name> (<sum>), … ."
- The table scrolls inside its card, and the SL and name columns stay sticky.

**Empty states.**
- No `channel` data: `NoDataYet` with file "Channel Cost" and card `channel`.
- The sheet for this page has no rows: an `EmptyState` with "No <rows> in the Channel Cost file yet.", where `<rows>` is the plural noun in lower case ("channels", "platforms", "newspapers / stations").

Viewers and the admin see the same page. Nothing on it is editable; Manual Entry 6.2 is where the numbers are changed.

## Out of scope

- Downloads (Phase 5).
- A Business filter.
- Projections.
- Brand-name conversion of channel names.

## Tests

**Unit (pure builder):**
- reported months per sheet, and blank future months;
- the cards (change %, top row, counts, no spend);
- table totals, the % column, the contribution row and the tint scale;
- the "with spend" filter;
- the chart series;
- the footnote from notes;
- parsing of the address parameter.

**Unit with his real file:**
- for each of the three sheets, every row's total and every month column total equal his sheet's own Total row and month cells, as displayed whole BDT;
- where his Total column differs (the notes), the page follows the months and the footnote names the row.

**Playwright:**
- From the empty store, `/channel/electronic` shows "No data yet" naming the Channel Cost file.
- With his real file:
  - the cards and the Totals row match his cells on all three pages;
  - "With spend" hides the zero rows;
  - months after the last reported month are blank;
  - at 375px the page does not scroll sideways.
