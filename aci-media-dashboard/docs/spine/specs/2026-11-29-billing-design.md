# 5.1 to 5.4 Billing and Statement pages

Approved by Sadril on 29 Nov 2026 (FRAME). Content reference: `docs/page-specs/03-billing-data-entry-settings-global.md`, sections 5.1 to 5.4 and G2 to G4. Our UI design; his template is content only.

## Goal

Four pages show his billing:

- 5.1 Billing Overview;
- 5.2 Vendor Statement;
- 5.3 Media Billing Data Sheet, every line and column of his Dashboard Media Final "Master" sheet;
- 5.4 OOH Media Bill Details, his Billboard Billing Status file or its Manual Entry edits.

Totals must match his files.

## Decisions (FRAME)

- **Filters.** Every page has the Business filter and a "Financial year" picker. The picker shows All years, then each FY found in the data, newest first, labelled "FY 2026-27". It lives in the address as `fy=2026` (start year) or `fy=all`. The default is the newest FY in the data.
- **One PO value definition everywhere (5.1, 5.2).** PO value is the sum of PO amounts, with each PO counted once (de-duplicated at upload as today). His app used a different sum in the cards and in the tables.
- **Dates come from the data.** 5.4's "status as of" is the active billboard version's date: an upload or a Manual Entry save, shown with `dayLabel`. Nothing is typed into the code.
- **Businesses come from the Businesses & Brands list** (`catalog.businessOf`). His hard-coded "Others = Foods, SCJ, …" footnote and the fixed Toiletries/Hygiene/Salt/Others rows are dropped. A business not on the list keeps its own name.
- **5.3 column picker (tracker p3-12).** A "Columns" menu lets anyone choose which of the 22 columns show. It works like the Manual Entry bills Columns menu: client-side, remembered in localStorage under `aci-billing-sheet-columns`. The default is all columns.
- **Units.** BDT Mn in cards and charts (`formatMn`). Whole BDT in statements and tables. 5.3 number cells keep his up-to-2-decimal look. Values are rounded only at display.
- **View controls in the address, all allowlisted:**
  - `fy`;
  - `vendor` (5.2);
  - `q` search text (5.3, 5.4; matched as plain text, case-insensitive, at most 100 characters);
  - `unbilled=1` (5.3);
  - `status` chip (5.4: all, open, or one legend status);
  - `all=1` (show all rows).

  Searches use GET forms with a submit button.
- **Charts are plain elements,** like the other Phase 3 pages.

## 5.1 Billing Overview

**Header.** Title "5.1 Billing Overview". Subline "Purchase orders, vendor bills and unbilled balance · BDT Mn, incl. VAT".

**Four cards:**
- "PO value": sub "N POs · M invoices".
- "Billed": sub "x% of PO value".
- "Unbilled balance": sub "N lines still open".
- "ASF + VAT on bills": sub "ASF x.xx · VAT y.yy".

**Chart "Billed vs unbilled by financial year"** (All years), or "Billed vs unbilled by month · FY 2026-27" (one FY):
- caption "BDT Mn · billed and unbilled" (amended 29 Nov 2026: his Unbilled cells do not always equal PO minus Bill, so the column stacks Billed and Unbilled from his cells, the label above is their sum, and the PO value is in the tooltip);
- stacked columns, Billed below and Unbilled on top, with the total above each column.

**Chart "Unbilled balance by media":**
- caption "BDT Mn · what vendors still have to bill";
- horizontal bars, largest first;
- "No unbilled balance." when there is none.

**Tables "By media" and "By business":**
- caption "BDT Mn";
- columns Media (or Business), PO value, Billed, Unbilled, Billed %;
- the Billed % column has a small bar and a whole percent, or "–" when there is no base.

**Note.** "One bill covering several brands is split equally across them, and one PO billed through several invoices counts its PO value once."

## 5.2 Vendor Statement

**Header.** Title "5.2 Vendor Statement". Subline "Statement of POs and bills for one vendor · BDT". Controls: FY, and a "Vendor" select (largest PO value first). An unknown vendor falls back to the largest.

**Four cards:**
- "PO value": sub "N PO / invoice lines".
- "Billed": sub "x% of PO value".
- "Unbilled balance": sub "N lines open".
- "Share of all POs": sub "rank n of N vendors".

**Statement card** "<Vendor> · statement · FY 2026-27":
- caption "One line per PO and invoice · running unbilled balance on the right";
- columns Month, PO no., Invoice, Business, Brand(s), Media, PO amount, Billed, Unbilled, ASF, VAT, Running unbilled;
- whole BDT; a zero Unbilled, ASF or VAT shows "–";
- a Total row;
- lines are sorted by month, then invoice number.

**"All vendors" card:**
- caption "Click a vendor to open its statement · BDT Mn";
- columns Vendor, Lines, PO value, Billed, Unbilled, Billed %;
- each row links to `?vendor=…`.

**Empty.** "No vendor activity for these filters." The All vendors card still shows.

## 5.3 Media Billing Data Sheet

**Header.** Title "5.3 Media Billing Data Sheet". Subline "Every line and every column of the Dashboard Media Final sheet · BDT".

**Controls:**
- FY;
- a Search box with label "Search", placeholder "Vendor, brand, media, PO, invoice", and a "Search" button;
- "All lines" | "Unbilled only";
- the "Columns" menu.

**Card "Billing lines":**
- caption "Same order as the sheet · N of M lines shown";
- the 22 headings from his file's row 1, in his order;
- number columns right-aligned, with grouping and up to 2 decimals;
- "Bill qty" shown as a 1-decimal percent when it is numeric;
- Remarks and Location wrap;
- a sticky header, max height 640px, scrolling both ways;
- a footer "Column totals (as in the sheet)" with whole-number totals under the 9 number columns;
- the first 100 lines, then "Show all N lines" / "Show first 100".

**Footnote.** "Column totals add the sheet as it is. Where one bill covers several brands, or one PO is billed in parts, the sheet repeats the amount on each row; 5.1 and 5.2 count those once."

## 5.4 OOH Media Bill Details

**Header.** Title "5.4 OOH Media Bill Details". Subline "OOH / billboard bills and their payment status · status as of <version date> · BDT".

**Controls:**
- "Financial year (by submit date)";
- a Search box with placeholder "Vendor, PO, bill, brand, location".

**Five cards** (they follow FY and Business, not chips or search):
- "Bills": sub "N not yet paid".
- "PO amount": sub "for these bills".
- "Bill amount": sub "Paid x.xx BDT Mn".
- "Awaiting payment": sub "N bills · <statuses present>", or "none".
- "PO balance after these bills": sub "Bill Difference column".

**Chart "Bill amount by status":**
- caption "BDT Mn · status from the colour legend in the sheet";
- one bar per legend status in legend order, each with its coloured tag;
- each bar labelled "x.xx BDT Mn · n".

**Chart "Bill amount by vendor":**
- caption "BDT Mn · dark = paid, light = awaiting payment";
- stacked bars per vendor, largest first.

**Statement card "OOH / billboard billing statement":**
- caption "Same columns as the sheet · newest first · N of M bills";
- status chips: "All", "Not yet paid", then each legend status with its count;
- the 18 columns as in the content reference;
- dates shown as "1 Jan 2025"; unreadable dates show his original text in grey;
- an amber "check" tag when End is before Start;
- rows that are not paid get a faint amber tint;
- a Total row;
- the first 60 bills, then "Show all".

**Footnote.** "Dates his sheet holds as text are shown as written, in grey. A "check" tag marks a bill whose End date is before its Start date."

## Empty states

- No data: `NoDataYet`.
  - 5.1 to 5.3: file "Dashboard Media Final", card `billing`.
  - 5.4: file "Billboard Billing Status", card `billboard`.
- Filters match nothing: the cards show zeros and the tables show "No billing lines for these filters." (5.4: "No bills for these filters.").

Viewer and admin see the same pages. Editing stays in 6.2 Manual Entry.

## Out of scope

- Downloads (Phase 5).
- Editing bills (already in 6.2).
- Changing the upload de-duplication rules. One upload (6.1) note: the PO-spread check now rounds sums of unrounded shares (kept to 6 decimals) instead of summing shares already rounded to whole BDT; same result on his current file, pinned by the answer-key test.

## Tests

**Unit (pure builders):**
- FY list and filter;
- the Business filter via the catalog;
- KPI sums with de-duplication;
- the one PO value definition across cards and tables;
- the vendor statement order, running balance and fallback;
- vendor ranking;
- 5.3 search, the unbilled filter, column totals and paging;
- 5.4 status counts and chips, search, KPIs, tint flags, the check tag and dates;
- parameter allowlisting.

**Unit with his real files:**
- 5.1 PO value, Billed, Unbilled, ASF and VAT for All years equal plain sums over his Master sheet with the same de-duplication rule;
- 5.3 column totals equal the plain column sums of his Master sheet;
- 5.4 Bills = 169, and its PO amount, Bill amount and Bill Difference totals equal his sheet's column sums.

**Playwright:**
- From the empty store, all four pages show "No data yet" with the right file.
- With his two files, these match his sums:
  - the 5.1 cards;
  - the 5.2 vendor fallback and statement Total;
  - the 5.3 totals row;
  - the 5.4 Bills count;
- 5.3 search narrows the lines;
- the 5.3 Columns menu hides a column and remembers it after reload;
- the 5.4 "Not yet paid" chip narrows the bills;
- at 375px there is no page sideways scroll.
