# Serial numbers without a comma in downloads — design

Date: 8 Dec 2026. Approved by Sadril the same day.

## Problem

The SL column on 5.3 Media Billing Data Sheet and on 5.4 OOH Media Bill Details is declared as a whole-number
column (`kind: "int"`). Every download therefore adds a thousands comma: the screen shows `2718`, while the PDF and
PowerPoint show `2,718` and the Excel cell is formatted `#,##0`. Found in the live PowerPoint test on 8 Dec.

## Decisions

1. A new column kind, `"serial"`: a whole number shown with no thousands comma.
2. Excel keeps SL as a real number (Sadril's choice: "Number, no comma"). The cell uses Excel's built-in number
   format 1 (`0`), so it sorts as a number and shows `2718`.
3. PDF and PowerPoint show `2718`, rounded to a whole number, with no comma. A serial column is left-aligned in
   PDF and PowerPoint, like an ID (as 5.3 shows SL on screen; the 5.4 and 2.3 screens right-align SL, and the
   downloads now differ from them on alignment only).
4. CSV already writes whole numbers plainly (`2718`). No change, but a test pins it.
5. A serial column is never a chart series. The report check keeps refusing a non-measure series column.

## Scope

In scope:
- `src/lib/export/report.ts`: add `"serial"` to `ColumnKind`.
- `src/lib/export/pdf-format.ts`: `pdfCell` formats `"serial"` without grouping. PDF and PowerPoint both use it.
- `src/lib/export/xlsx.ts`: a serial style (normal and bold) with number format 1.
- `src/lib/export/pptx-plan.ts`: `FORMAT.serial = "0"` (type completeness only).
- `src/server/download/builders/billing.ts`: the 5.3 SL column becomes `"serial"`.
- `src/server/download/builders/ooh-bills.ts`: the 5.4 SL column becomes `"serial"`.
- `src/server/download/builders/ooh.ts`: the 2.3 OOH sites SL column becomes `"serial"`.

Out of scope:
- The pages on screen (they already show SL without a comma).
- Other whole-number columns such as GRP, Lines, Bills, Rank and counts. They keep their commas.
- SL columns that are already text, such as on the Channel pages.

## Tests

- `pdfCell(2718, "serial")` is `"2718"`, `pdfCell(1200000.6, "serial")` is `"1200001"`, and `pdfCell(2718, "int")` stays `"2,718"`.
- Excel: a serial cell is a number cell (`<v>2718</v>`) whose style uses `numFmtId="1"`. A bold total row in a serial column uses the bold serial style.
- CSV: a serial value is written `2718`.
- PDF plan and PowerPoint plan: a serial column is left-aligned, and its cell text is `2718`.
- Builders: the 5.3 and 5.4 SL columns have kind `"serial"`.
- Real data: the 5.3 PowerPoint table shows `2718`, not `2,718`.

## Security

No route, input, dependency or permission changes. Formatting only.
