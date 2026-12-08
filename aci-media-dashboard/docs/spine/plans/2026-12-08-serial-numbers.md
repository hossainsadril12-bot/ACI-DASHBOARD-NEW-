# Serial Numbers Without a Comma Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use subagent-driven-dev (recommended) or executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** SL serial numbers show as `2718`, not `2,718`, in every download of 5.3 Billing sheet and 5.4 OOH bills.

**Architecture:** A new report column kind `"serial"`. The shared cell formatter (`pdfCell`, used by PDF and PowerPoint) and the Excel writer learn it. Then the two builders declare their SL column with it.

**Tech Stack:** TypeScript strict, Vitest, SheetJS (tests only, already a dev dependency).

Spec: `docs/spine/specs/2026-12-08-serial-numbers-design.md`.

## Global Constraints

- Excel keeps SL as a number cell, with built-in number format 1 (`0`).
- PDF and PowerPoint: `2718`, rounded to a whole number, no grouping, left-aligned.
- CSV writes `2718` (no change to csv.ts).
- `"int"` columns keep their commas (`2,718`).
- `"serial"` is not a chart measure: leave `NUMERIC` sets in report.ts, pdf-plan.ts and pptx-plan.ts unchanged.
- Never touch `D:/media-mind-data`. Tests use their own temp stores.

**Security constraints.** No secrets in code. No route, input, upload, cookie or dependency is added. Formatting only.

---

### Task 1: The "serial" column kind in every writer

**Files:**
- Modify: `src/lib/export/report.ts:1` (ColumnKind)
- Modify: `src/lib/export/pdf-format.ts` (pdfCell switch)
- Modify: `src/lib/export/xlsx.ts:12-31` (styles)
- Modify: `src/lib/export/pptx-plan.ts:40` (FORMAT)
- Test: `src/lib/export/pdf-format.test.ts`, `src/lib/export/xlsx.test.ts`, `src/lib/export/csv.test.ts`, `src/lib/export/pdf-plan.test.ts`, `src/lib/export/pptx-plan.test.ts`

**Interfaces:**
- Produces: `ColumnKind = "text" | "int" | "dec" | "dec4" | "pct" | "date" | "serial"`.

- [ ] **Step 1: Write the failing tests**

In `src/lib/export/pdf-format.test.ts`, inside `describe("pdfCell")`, add:

```ts
  it("shows a serial number with no comma, and keeps the comma for int", () => {
    expect(pdfCell(2718, "serial")).toBe("2718");
    expect(pdfCell(1200000.6, "serial")).toBe("1200001");
    expect(pdfCell(2718, "int")).toBe("2,718");
    expect(pdfCell(null, "serial")).toBe("");
    expect(pdfCell("A-12", "serial")).toBe("A-12");
  });
```

In `src/lib/export/xlsx.test.ts`, next to the dec4 test, add (it uses the file's existing `R`, `XLSX`, `reportXlsx`, `reportCsv` imports):

```ts
  it("writes a serial as a number with no thousands comma in Excel and CSV", () => {
    const e: Report = {
      ...R,
      tables: [{ title: "T", columns: [{ heading: "SL", kind: "serial" }], rows: [{ cells: [2718] }, { cells: [2719], total: true }] }],
    };
    const w = XLSX.read(reportXlsx(e), { type: "array", cellNF: true });
    expect(w.Sheets.T.A2.v).toBe(2718);
    expect(w.Sheets.T.A2.t).toBe("n");
    expect(w.Sheets.T.A2.z).toBe("0");
    expect(w.Sheets.T.A3.z).toBe("0");
    expect(reportCsv(e)).toContain("\r\n2718\r\n");
  });
```

In `src/lib/export/pptx-plan.test.ts`, after "shows main columns only and right-aligns numbers", add (uses the file's `planPptx`, `report`, `m`):

```ts
  it("left-aligns a serial column and shows it without a comma", () => {
    const t: ReportTable = {
      title: "Sheet",
      columns: [{ heading: "SL", kind: "serial" }, { heading: "Lines", kind: "int" }],
      rows: [{ cells: [2718, 2718] }],
    };
    const s = planPptx(report({ tables: [t] }), m).slides[1];
    if (s.kind !== "table") throw new Error("table slide");
    expect(s.columns.map((c) => [c.heading, c.align])).toEqual([["SL", "left"], ["Lines", "right"]]);
    expect(s.rows[0].cells).toEqual(["2718", "2,718"]);
  });
```

In `src/lib/export/pdf-plan.test.ts`, after "shows only main columns, in table order, and notes it", add (uses the file's `planPdf`, `rep`, `of`, `m`):

```ts
  it("left-aligns a serial column and shows it without a comma", () => {
    const t = { title: "Sheet", columns: [{ heading: "SL", kind: "serial" as const }], rows: [{ cells: [2718] }] };
    const p = planPdf(rep({ tables: [t] }), m);
    expect(of(p, "tableRows")[0].align).toEqual(["left"]);
    expect(JSON.stringify(of(p, "tableRows")[0])).toContain('"2718"');
    expect(JSON.stringify(of(p, "tableRows")[0])).not.toContain("2,718");
  });
```

If a helper in either plan test file has a different name, use the one the neighbouring tests use. Keep the assertions.

- [ ] **Step 2: Run the tests to see them fail**

Run: `npx vitest run src/lib/export/pdf-format.test.ts src/lib/export/xlsx.test.ts src/lib/export/pdf-plan.test.ts src/lib/export/pptx-plan.test.ts`
Expected: FAIL. TypeScript-wise `"serial"` is not a ColumnKind yet; at runtime pdfCell returns `"2718"` via `String(v)` but Excel uses an undefined style, and the plans right-align nothing new. At least the xlsx test fails (`s="NaN"`).

- [ ] **Step 3: Implement**

`src/lib/export/report.ts` line 1:

```ts
export type ColumnKind = "text" | "int" | "dec" | "dec4" | "pct" | "date" | "serial";
```

Add a comment on the line after `ReportValue`'s comment: `/** serial is a whole number shown with no thousands comma (an SL number). */` placed above `export type ReportColumn`.

`src/lib/export/pdf-format.ts`, in the number switch, after `case "int"`:

```ts
      case "serial": return fixed(Math.round(v), 0, false);
```

`src/lib/export/xlsx.ts`:

```ts
// cellXfs index: 0 normal; 1 bold text; 2 int; 3 bold int; 4 dec; 5 bold dec; 6 pct; 7 bold pct; 8 date; 9 bold date; 10 dec4; 11 bold dec4; 12 serial; 13 bold serial
const STYLE_OF: Record<ColumnKind, number> = { text: 0, int: 2, dec: 4, pct: 6, date: 8, dec4: 10, serial: 12 };
```

and in `STYLES` change `'<cellXfs count="12">'` to `'<cellXfs count="14">'` and the format list to:

```ts
  [0, 0, 3, 3, 164, 164, 165, 165, 166, 166, 167, 167, 1, 1]
```

(numFmtId 1 is Excel's built-in `0`.)

`src/lib/export/pptx-plan.ts` line 40:

```ts
const FORMAT: Record<ColumnKind, string> = { int: "#,##0", dec: "#,##0.00", dec4: "0.0000", pct: "0%", text: "General", date: "General", serial: "0" };
```

Do not add `"serial"` to any `NUMERIC` / `NUMERIC_KINDS` set.

- [ ] **Step 4: Run the tests to see them pass, then type-check**

Run: `npx vitest run src/lib/export` then `npx tsc --noEmit`
Expected: all pass, no type errors.

- [ ] **Step 5: Commit**

```bash
git add src/lib/export
git commit -m "feat(download): serial column kind, a whole number with no comma

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

### Task 2: SL on 5.3 and 5.4 uses "serial"

**Files:**
- Modify: `src/server/download/builders/billing.ts:161`
- Modify: `src/server/download/builders/ooh-bills.ts:37`
- Test: `src/server/download/builders/billing.test.ts:244`, `src/server/download/builders/ooh-bills.test.ts:110`, `src/lib/export/pptx-real.test.ts`

**Interfaces:**
- Consumes: `ColumnKind` with `"serial"` (Task 1).

- [ ] **Step 1: Change the tests first**

`billing.test.ts` line 244: the SL expectation `i === 0 ? "int"` becomes `i === 0 ? "serial"`.

`ooh-bills.test.ts` around line 110: the first entry of the expected kinds list, `"int"`, becomes `"serial"`.

`pptx-real.test.ts`: in the test that builds the real 5.3 (billing-sheet) deck, add an assertion that the table slide's text holds no comma-grouped SL. Find the slide XML the test already reads for the Master sheet table and add:

```ts
    expect(masterXml).toMatch(/<a:t>\d{4}<\/a:t>/); // an SL such as 2718
    expect(masterXml).not.toMatch(/<a:t>\d,\d{3}<\/a:t>/); // never 2,718 in a whole-number-only cell
```

Name `masterXml` after whatever variable holds that slide's XML. If the test does not yet read the Master sheet slide, read it the same way the test reads other slides (via its jszip helper), choosing the slide whose text contains `Master sheet`. Note: amounts are decimals (`178,365.00`), so the `\d,\d{3}<` pattern (no decimals) only matches a comma-grouped whole number.

- [ ] **Step 2: Run to see them fail**

Run: `npx vitest run src/server/download/builders/billing.test.ts src/server/download/builders/ooh-bills.test.ts src/lib/export/pptx-real.test.ts`
Expected: FAIL on the SL kind and the real-deck comma check.

- [ ] **Step 3: Implement**

`billing.ts` line 161: `i === RAW.SL ? col(c.heading, "int")` becomes `i === RAW.SL ? col(c.heading, "serial")`.

`ooh-bills.ts` line 37: the first entry of `kinds`, `"int"`, becomes `"serial"`.

- [ ] **Step 4: Run to see them pass, then the full suite**

Run: `npx vitest run src/server/download src/lib/export` then `npx vitest run` and `npx tsc --noEmit`
Expected: all pass.

- [ ] **Step 5: Commit**

```bash
git add src/server/download/builders src/lib/export/pptx-real.test.ts
git commit -m "fix(download): SL on 5.3 and 5.4 shows without a thousands comma

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```
