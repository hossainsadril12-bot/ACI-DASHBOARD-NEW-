# Upload checks: bad numbers, empty important cells, odd names

Date: 15 Dec 2026. Branch `upload-checks` from main 46f473f. Owner approved the design ("Yes, write it").

## Problem
The owner's main goal is clean data on upload. Today:
- A number cell that holds text is read as 0 with no word, in channel, FY, calendar, billboard and ATL. Billing uses `parseFloat`, so the text "12,000" becomes 12. Digital takes the first number in the text, so "12k" becomes 12.
- A row that has numbers but no name is skipped with no word. An empty main amount is read as 0 with no word, except in OOH sites, which already warns "no amount".
- A new name with a comma, digit or stray symbol shows only as "new brand to check", and one "Add all" click can save it.

## Decisions (from the grill)
1. Problems warn. They never block publishing.
2. Every warning ends with a how-to-fix line:
   - Billboard bills, channel cost, FY spend: "Fix it in Manual Entry after publishing."
   - OOH sites: "Fix it on the OOH page after publishing."
   - Billing master, activity calendar, digital, ATL: "Fix the cell in Excel and upload again."
   - There is no fix box on the check screen.
3. Text that clearly is a number is read as that number, with no warning:
   - Thousands commas and spaces around the number are allowed ("12,000", " 5000 ").
   - A lone dash ("-", "–", "—"), NA or N/A (any case), or an empty cell reads as 0, with no warning.
   - A clean number with an optional "Tk", "Tk.", "BDT" or "৳" in front (any case, optional space) and/or "/-" after ("Tk 5,000", "5000/-") reads as that number, with no warning.
   - Anything else reads as 0 and gets a warning. Examples: "12,000 tk", "abc", "tbd".
4. A new name is "odd" when it has any of these:
   - a symbol outside letters, digits, spaces and `& ' - . ( ) / +` (for example a comma, `; @ # * ?` or an emoji);
   - a symbol as its first or last character;
   - a digit inside a word of letters ("Sav1on");
   - only digits.

   The mark says why, for example "Looks odd: has a comma". Every "Add all" skips odd names, so each one must be added on purpose.
5. Empty important cells warn. Blank cells in a monthly grid mean "no spend that month", so they never warn.

## Approach
One shared cell checker in `src/lib/ingest/cells.ts`, used by every reader. Rejected: a second pass that scans the workbook again after reading, because it would copy each reader's column logic and could disagree with the reader.

## Design

### 1. The number reader (`cells.ts`)
`readNum(v: unknown): { n: number; junk: boolean }`:
- A JS number gives `{ n: v, junk: false }`.
- `null`, `""` or whitespace gives `{ n: 0, junk: false }`.
- A string goes through two steps. First, trim it. Second, drop commas only when they sit between digit groups (`/^-?\d{1,3}(,\d{3})+(\.\d+)?$/` or a plain `/^-?\d+(\.\d+)?$/`). If either pattern matches, the number is the value. If the string is a lone dash or NA or N/A (any case), the number is 0. Otherwise the result is `{ n: 0, junk: true }`.
- Any other type (a boolean, an error cell) gives `{ n: 0, junk: true }`.

Excel date cells are never number cells, so they are out of this path.

### 2. The issue collector (`src/lib/ingest/issues.ts`, new)
`issues(fix: FixHint)` returns a collector with these calls:
- `badNumber(row, column, raw)` records "Row 14, PO Amount: '12,000 tk' is not a number, read as 0."
- `readAs(row, column, raw, value)` records "Row 5, Spend: '12k' read as 12." Only digital uses it.
- `missingName(row, what)` records "Row 9: has amounts but no {what}, skipped."
- `missingAmount(row, column)` records "Row 12: {column} is empty, read as 0."
- `lines(): string[]` gives the warnings for `ReadResult.warnings`.

Each kind shows its first 5 cases, then one line "…and N more like this." The collector adds the fix line once, at the end, and only when there was at least one issue. `FixHint` is `"manual"` or `"excel"`, mapped to the two lines in decision 2. Rows use the Excel row number. Columns use the header text when the reader has it, else the column letter. Each message names the sheet when the file has more than one sheet.

### 3. Readers
Every number cell that is read today with `typeof v === "number" ? … : 0`, `parseFloat` or `xnum` switches to `readNum`, and junk goes to the collector.

| Reader | Number cells | "Has amounts but no name" | Empty main amount |
|---|---|---|---|
| channel | months 3-14, total col 15 | channel name (col 2) | none (grid) |
| fy | months 3-14, previous year col 16 | medium when a brand is set | none (grid) |
| calendar | TV, Digital, Print, OOH | brand (col 2) | none (grid) |
| billing | cols 8, 10, 11, 12, 13, 15, 16 (0-based) | brand (col 1, 0-based) | PO amount (col 8) |
| billboard | PO amount, bill amount, diff | vendor (col 2) | PO amount |
| atl | GRP, ACD, nGRP, spend, reach, spots, CPRP | brand | none (grid) |
| digital | spend and result cells read by `xnum` (see note) | brand (col 1) | none (grid) |
| ooh-sites | cost, lat, lng, sl | location | cost (already warns, keep it) |

Digital note: the client's own reader takes the first number from text on purpose ("0.34 USD" is 0.34), and the real files rely on it. Digital keeps that reading. When a cell's text is more than a clean number, it warns with the value used: "Row 5, Spend: '12k' read as 12." A cell with no number at all reads as 0 and warns as junk.

"Has amounts" means at least one of the row's number cells is non-zero or junk. Billing keeps its raw sheet view (`br.r`) as it is, but its computed amounts (`bl`) use `readNum`, so "12,000" is no longer 12.

The checks must not change any value that the real files read today. Today's warnings stay as they are. The new lines come after them.

### 4. Odd names (`src/lib/names-normal.ts`)
`oddNameReason(name: string): string | null` is pure, so client code can use it. It returns one of these, or `null`:
- "Looks odd: has a comma"
- "Looks odd: has the symbol X"
- "Looks odd: starts or ends with a symbol"
- "Looks odd: a number inside a word"
- "Looks odd: only numbers"

The first rule that matches wins. It runs on new names only, meaning names that are not on the list yet. The reason shows wherever the new names themselves are listed:
- the "Review and add" brand list that the check screen's "new brands" line opens (`NewBrands` in `file-controls.tsx`);
- the new businesses rows (`NewBusinesses` in `file-controls.tsx`);
- the ATL brands view (`atl-brands-view.tsx`);
- the new competitors list (`new-competitors.tsx`).

Two refinements on the rules:
- A last `)` or first `(` is fine when the name holds its pair, so "shower gel (skinzen)" passes.
- Bangla vowel signs count as letters.

Each "Add all" (brands, competitors, "Add all as new" businesses) and the brands "Tick all" leave odd names out. Its count and label count only what it adds. An odd name keeps its own one-by-one add. When names are skipped, a line says "N names look odd and were left out of Add all."

## Safety test
A new test runs all of the client's real files (`D:/ACI Dashboard Research/Asset/xlsx`, read-only, skipped when absent, the same as the current answer-key tests). It checks two things. First, every reader's data is identical to what main reads today: a snapshot is taken from main before the reader changes. Second, the real files produce no bad-number warnings, unless a real file truly holds junk, which the test then lists by name. The existing answer-key tests must stay green.

## Out of scope
- A fix box on the check screen.
- Catching a plausible but wrong number.
- New Manual Entry editors for billing, calendar, digital or ATL.
- Odd-name checks on other text columns (vendor, location, size). Only brand, competitor and business names get them.
- Blocking publish for any of these warnings.

## Done means
These all pass on this branch:
- unit tests for `readNum`, the collector and `oddNameReason`;
- per-reader tests with a junk cell, a "12,000" text cell and a nameless row;
- the real-files snapshot test;
- full vitest, `tsc` and `npx next build`.

After that comes a live browser test with subtitles on a test store. It uploads a file with junk cells and an odd name, sees the warnings and the fix line, and sees that "Add all" skips the odd name. The report is saved in `.spine`. Then the owner merges `--no-ff` and pushes.
