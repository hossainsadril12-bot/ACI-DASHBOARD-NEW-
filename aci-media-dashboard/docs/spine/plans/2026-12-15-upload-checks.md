# Upload Checks Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use subagent-driven-dev (recommended) or executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Upload readers warn on number cells holding junk text, on rows with amounts but no name, and on empty main amounts. They read clean text numbers ("12,000") correctly. New names that look odd get a mark, and every "Add all" skips them.

**Architecture:** There are three deep modules with small seams:
- `readNum` in `src/lib/ingest/cells.ts` reads one cell as a number.
- `issues()` in the new `src/lib/ingest/issues.ts` collects problems and turns them into warning lines.
- `oddNameReason` in `src/lib/names-normal.ts` says why a name looks odd.

Each of the 8 readers calls the first two. The data-entry "Add all" logic and name lists call the third. A real-files baseline test guards that the client's 22 files read exactly as they do today.

**Tech Stack:** Next.js 16, React 19, TypeScript, Vitest, SheetJS (xlsx 0.20.3), Tailwind, shadcn/base-ui.

Spec: `docs/spine/specs/2026-12-15-upload-checks-design.md`. App root (run every command here): `D:/ACI Dashboard Research/aci-media-dashboard/.claude/worktrees/atl-competitors/aci-media-dashboard`. Branch `upload-checks`.

## Global Constraints

- Problems warn. They never block publishing. Never throw `ReadError` for any check in this plan.
- The fix lines, verbatim:
  - `"manual"`: `Fix it in Manual Entry after publishing.` Used by billboard, channel and fy.
  - `"ooh"`: `Fix it on the OOH page after publishing.` Used by ooh-sites.
  - `"excel"`: `Fix the cell in Excel and upload again.` Used by billing, calendar, digital and atl.
- Clean text numbers read as numbers, with no warning:
  - commas between digit groups and spaces around the number are allowed ("12,000", " 5000 ");
  - a lone dash `-`, `–` or `—`, `NA` or `N/A` (any case), or an empty cell, reads as 0 with no warning;
  - a clean number with an optional `Tk`, `Tk.`, `BDT` or `৳` prefix (any case, optional space) and/or a `/-` suffix reads as that number with no warning;
  - anything else reads as 0 and warns.
- Digital keeps its own first-number reading (`xnum`). When text is more than a clean number, it warns `read as N`. Text with no number reads as 0 and warns as junk.
- Each kind of warning shows its first 5 lines, then `…and N more like this.` The fix line comes once, at the end, only when there was at least one issue.
- New warning lines are appended after a reader's existing warnings. Existing warnings keep their text and order.
- The odd-name rule runs on new names only. Every "Add all" (and the brands "Tick all") leaves odd names out. An odd name can still be added one by one.
- No data value the client's real files read today may change, except where a task names the change and the baseline test lists it.
- Never touch `D:/media-mind-data`. Tests use in-memory workbooks (`makeXlsx`) or the read-only client files in `Asset/` (gitignored).
- The baseline JSON lives in `Asset/` (gitignored) and holds client data. Never commit it, and never copy client values into committed test files beyond what the existing tests already do.
- Never commit `.spine/`, `.claude/`, `test-results`, `playwright-report` or `.env*`. Stage files by name, never `git add -A`.
- The commit trailer is `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- **Security (security-standard section 1, the parts this code can touch):**
  - No secrets in code or commits.
  - Tests never touch the real data dir or a real database.
  - User-supplied cell text is shown as React text only, never as HTML (no `dangerouslySetInnerHTML`).
  - This plan adds no route, upload endpoint, cookie, service or dependency.

---

### Task 1: Real-files baseline test

**Files:**
- Create: `src/lib/ingest/real-files-baseline.test.ts`
- Not committed: `Asset` junction and `Asset/reader-baseline-2026-12-15.json`

**Interfaces:**
- Consumes: `detectFileType` (`./detect`), `READERS`, `READER_NEEDS_STYLES` (`./readers`), `ATL_CATEGORIES`, `atlBrands`, `readAtlTitle` (`./readers/atl`), `suggestAtlCategory`, `suggestOwnBrands` (`./suggestions`), `openWorkbook` (`./workbook`), `clientFiles`, `hasClientFiles` (`./test-workbooks`).
- Produces: two maps in the test file that later tasks edit. `CHANGED_DATA: Record<string, string>` maps a file to the reason its data changes on purpose. `NEW_WARNINGS: Record<string, string[]>` maps a file to the new warning lines it is expected to give.

- [ ] **Step 1: Link the client files into the worktree (read-only use)**

The worktree has no `Asset/` folder. The real files live in the main checkout. From the app root, run in bash:

```bash
[ -e Asset ] || cmd //c mklink /J Asset "D:\\ACI Dashboard Research\\aci-media-dashboard\\Asset"
ls Asset/xlsx | head -3
git check-ignore -v Asset/xlsx
```
Expected: three .xlsx names, and `git check-ignore` prints the `.gitignore` rule `aci-media-dashboard/Asset/`.

- [ ] **Step 2: Write the baseline test**

```ts
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { detectFileType } from "./detect";
import type { ReaderContext } from "./read-result";
import { READERS, READER_NEEDS_STYLES } from "./readers";
import { ATL_CATEGORIES, atlBrands, readAtlTitle } from "./readers/atl";
import { suggestAtlCategory, suggestOwnBrands } from "./suggestions";
import { openWorkbook, type Workbook } from "./workbook";
import { clientFiles, hasClientFiles } from "./test-workbooks";

/** What every reader gave for the client's 22 files on main 46f473f, before the upload checks. Gitignored: client data. */
const BASELINE = path.resolve("Asset/reader-baseline-2026-12-15.json");
const NOW = new Date("2026-12-15T06:00:00Z");
const DIGITAL_BIZ: Record<string, { slug: string; name: string }> = {
  "Hygiene_Business.xlsx": { slug: "hygiene", name: "Hygiene" },
  "Salt_Business.xlsx": { slug: "salt", name: "Salt" },
  "Toiletries_Business_Digital_Media_Data_FY_26-27.xlsx": { slug: "toiletries", name: "Toiletries" },
};

/** Files whose data changes on purpose, with the reason (a clean text number now read as its number). */
const CHANGED_DATA: Record<string, string> = {};
/** New warning lines each real file is expected to give, after its old warnings. */
const NEW_WARNINGS: Record<string, string[]> = {};

type Snap = { type: string; datasetKey: string; label: string; summary: string; months: string[]; rowCount: number; data: unknown; warnings: string[] };

function context(rel: string, wb: Workbook): ReaderContext {
  if (!rel.startsWith("atl/")) return { fileName: path.basename(rel), now: NOW, business: DIGITAL_BIZ[rel] ?? null };
  const title = readAtlTitle(wb);
  const c = ATL_CATEGORIES.find((x) => x[1] === suggestAtlCategory(title)!.name)!;
  return { fileName: "x.xlsx", now: NOW, atlCategory: { slug: c[0], name: c[1], business: c[2], ownBrands: suggestOwnBrands(title, atlBrands(wb)) } };
}

function readAll(): Record<string, Snap> {
  const out: Record<string, Snap> = {};
  for (const { rel, bytes } of clientFiles()) {
    const d = detectFileType(openWorkbook(new Uint8Array(bytes)));
    if (d.status !== "sure") throw new Error(`${rel}: not detected for sure`);
    const wb = openWorkbook(new Uint8Array(bytes), { styles: READER_NEEDS_STYLES.has(d.type) });
    const r = READERS[d.type]!(wb, context(rel, wb));
    out[rel] = JSON.parse(JSON.stringify({ type: r.type, datasetKey: r.datasetKey, label: r.label, summary: r.summary, months: r.months, rowCount: r.rowCount, data: r.data, warnings: r.warnings })) as Snap;
  }
  return out;
}

describe.skipIf(!hasClientFiles)("the client's real files read as they did before the upload checks", () => {
  if (process.env.WRITE_BASELINE === "1") {
    it("writes the baseline", () => {
      fs.writeFileSync(BASELINE, JSON.stringify(readAll()));
      expect(fs.existsSync(BASELINE)).toBe(true);
    });
    return;
  }
  it("has a baseline (run once on unchanged readers with WRITE_BASELINE=1)", () => expect(fs.existsSync(BASELINE), BASELINE).toBe(true));
  const base = fs.existsSync(BASELINE) ? (JSON.parse(fs.readFileSync(BASELINE, "utf8")) as Record<string, Snap>) : {};
  const now = fs.existsSync(BASELINE) ? readAll() : {};
  it.each(Object.keys(base))("%s", (rel) => {
    const { warnings: oldW, ...oldData } = base[rel];
    const { warnings: newW, ...newData } = now[rel];
    if (!CHANGED_DATA[rel]) expect(newData).toEqual(oldData);
    expect(newW).toEqual([...oldW, ...(NEW_WARNINGS[rel] ?? [])]);
  });
});
```

- [ ] **Step 3: Write the baseline on the unchanged readers, then run the check**

```bash
WRITE_BASELINE=1 npx vitest run src/lib/ingest/real-files-baseline.test.ts
npx vitest run src/lib/ingest/real-files-baseline.test.ts
```
Expected: the first run passes and writes `Asset/reader-baseline-2026-12-15.json`. The second run passes 23 tests (the "has a baseline" test plus 22 files). If a file fails to detect, stop and report it.

- [ ] **Step 4: Commit (test file only)**

```bash
git status --short Asset src/lib/ingest
git add src/lib/ingest/real-files-baseline.test.ts
git commit -m "test(ingest): real-files baseline guards reader output before the upload checks

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```
Expected: `git status` shows no `Asset` entry, because it is ignored.

---

### Task 2: `readNum` and the issue collector

**Files:**
- Modify: `src/lib/ingest/cells.ts` (add `readNum`)
- Create: `src/lib/ingest/issues.ts`
- Test: `src/lib/ingest/cells.test.ts` (create), `src/lib/ingest/issues.test.ts` (create)

**Interfaces:**
- Produces:
  - `readNum(v: unknown): { n: number; junk: boolean }` in `cells.ts`
  - `isBlank(v: unknown): boolean` in `cells.ts`: true for `null`, `undefined`, or a string that is empty after trimming.
  - In `issues.ts`:
    - `type FixHint = "manual" | "excel"`
    - `FIX_LINE: Record<FixHint, string>`
    - `type Where = { row: number; sheet?: string }`
    - `colLetter(c: number): string` (1 to A, 27 to AA)
    - `issues(fix: FixHint): Issues`, where `Issues = { badNumber(at: Where, column: string, raw: unknown): void; readAs(at: Where, column: string, raw: unknown, value: number): void; missingName(at: Where, what: string): void; missingAmount(at: Where, column: string): void; lines(): string[] }`

- [ ] **Step 1: Write the failing tests**

`src/lib/ingest/cells.test.ts`:
```ts
import { describe, expect, it } from "vitest";
import { isBlank, readNum } from "./cells";

describe("readNum", () => {
  it.each([
    [1200, 1200], [0, 0], [-3.5, -3.5],
    ["12,000", 12000], [" 5000 ", 5000], ["1,234,567.89", 1234567.89], ["-2,500", -2500], ["0.75", 0.75], [".5", 0.5],
  ])("reads %j as %d, no warning", (v, n) => expect(readNum(v)).toEqual({ n, junk: false }));
  it.each([[null], [undefined], [""], ["   "], ["-"], ["–"], ["—"], [" - "]])("reads %j as 0, no warning", (v) =>
    expect(readNum(v)).toEqual({ n: 0, junk: false }));
  it.each([["12,000 tk"], ["abc"], ["N/A"], ["12,00"], ["1,2345"], ["12k"], ["#N/A"], [true], [Number.NaN], [Infinity]])("reads %j as junk, 0", (v) =>
    expect(readNum(v)).toEqual({ n: 0, junk: true }));
});

describe("isBlank", () => {
  it("is true only for null, undefined and empty text", () => {
    expect([null, undefined, "", "  "].map(isBlank)).toEqual([true, true, true, true]);
    expect([0, "-", "x"].map(isBlank)).toEqual([false, false, false]);
  });
});
```

`src/lib/ingest/issues.test.ts`:
```ts
import { describe, expect, it } from "vitest";
import { FIX_LINE, colLetter, issues } from "./issues";

describe("issues", () => {
  it("gives no lines, and no fix line, when there was nothing", () => expect(issues("excel").lines()).toEqual([]));
  it("words each kind, names the sheet when given, and ends with the fix line once", () => {
    const i = issues("manual");
    i.badNumber({ row: 14 }, "PO Amount", "12,000 tk");
    i.readAs({ row: 5, sheet: "Meta" }, "Spend", "12k", 12);
    i.missingName({ row: 9, sheet: "Electronic" }, "channel name");
    i.missingAmount({ row: 12 }, "PO Amount");
    expect(i.lines()).toEqual([
      "Row 14, PO Amount: '12,000 tk' is not a number, read as 0.",
      "Sheet \"Meta\", row 5, Spend: '12k' read as 12.",
      "Sheet \"Electronic\", row 9: has amounts but no channel name, skipped.",
      "Row 12: PO Amount is empty, read as 0.",
      "Fix it in Manual Entry after publishing.",
    ]);
  });
  it("shows the first 5 of a kind, then how many more", () => {
    const i = issues("excel");
    for (let r = 1; r <= 8; r++) i.badNumber({ row: r }, "Spend", "x");
    const l = i.lines();
    expect(l).toHaveLength(7);
    expect(l[4]).toBe("Row 5, Spend: 'x' is not a number, read as 0.");
    expect(l[5]).toBe("…and 3 more like this.");
    expect(l[6]).toBe(FIX_LINE.excel);
  });
  it("drops an exact repeat, and cuts long values to 40 characters", () => {
    const i = issues("excel");
    i.missingName({ row: 3 }, "brand");
    i.missingName({ row: 3 }, "brand");
    i.badNumber({ row: 4 }, "Spend", "a".repeat(50));
    expect(i.lines()).toEqual([
      `Row 4, Spend: '${"a".repeat(40)}…' is not a number, read as 0.`,
      "Row 3: has amounts but no brand, skipped.",
      FIX_LINE.excel,
    ]);
  });
  it("letters columns like Excel", () => expect([1, 26, 27, 52, 703].map(colLetter)).toEqual(["A", "Z", "AA", "AZ", "AAA"]));
});
```
The kind order in `lines()` is fixed: badNumber, readAs, missingName, missingAmount. Within a kind, lines keep the order they were added.

- [ ] **Step 2: Run them to see them fail**

Run: `npx vitest run src/lib/ingest/cells.test.ts src/lib/ingest/issues.test.ts`
Expected: FAIL. `readNum`, `isBlank` and `./issues` are not defined.

- [ ] **Step 3: Implement**

Append to `src/lib/ingest/cells.ts`:
```ts
const PLAIN_NUM = /^-?(\d+(\.\d+)?|\.\d+)$/;
const GROUPED_NUM = /^-?\d{1,3}(,\d{3})+(\.\d+)?$/;
const LONE_DASH = /^[-–—]$/;

/** Null, undefined, or text that is empty once trimmed. */
export const isBlank = (v: unknown): boolean => v == null || (typeof v === "string" && v.trim() === "");

/**
 * A cell as a number. A number is itself; blank or a lone dash is 0; text that is only a number ("12,000", " 5000 ")
 * is that number. Anything else is 0 and junk, so the reader can warn.
 */
export function readNum(v: unknown): { n: number; junk: boolean } {
  if (typeof v === "number") return Number.isFinite(v) ? { n: v, junk: false } : { n: 0, junk: true };
  if (isBlank(v)) return { n: 0, junk: false };
  if (typeof v === "string") {
    const t = v.trim();
    if (LONE_DASH.test(t)) return { n: 0, junk: false };
    if (PLAIN_NUM.test(t) || GROUPED_NUM.test(t)) return { n: Number(t.replace(/,/g, "")), junk: false };
  }
  return { n: 0, junk: true };
}
```

Create `src/lib/ingest/issues.ts`:
```ts
/** The problems a reader found in cells, as warning lines for the Check before publishing screen. Never blocks. */

export type FixHint = "manual" | "excel";
export const FIX_LINE: Record<FixHint, string> = {
  manual: "Fix it in Manual Entry after publishing.",
  excel: "Fix the cell in Excel and upload again.",
};
export type Where = { row: number; sheet?: string };
export type Issues = {
  badNumber(at: Where, column: string, raw: unknown): void;
  readAs(at: Where, column: string, raw: unknown, value: number): void;
  missingName(at: Where, what: string): void;
  missingAmount(at: Where, column: string): void;
  lines(): string[];
};

const MAX_SHOWN = 5;
const MAX_VALUE = 40;
const KINDS = ["badNumber", "readAs", "missingName", "missingAmount"] as const;

/** 1 → "A", 27 → "AA". */
export function colLetter(c: number): string {
  let s = "";
  for (let n = c; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
}

const place = (at: Where) => (at.sheet ? `Sheet "${at.sheet}", row ${at.row}` : `Row ${at.row}`);
const shown = (raw: unknown) => {
  const t = String(raw).trim();
  return t.length > MAX_VALUE ? `${t.slice(0, MAX_VALUE)}…` : t;
};

export function issues(fix: FixHint): Issues {
  const found: Record<(typeof KINDS)[number], string[]> = { badNumber: [], readAs: [], missingName: [], missingAmount: [] };
  const add = (k: (typeof KINDS)[number], line: string) => { if (!found[k].includes(line)) found[k].push(line); };
  return {
    badNumber: (at, column, raw) => add("badNumber", `${place(at)}, ${column}: '${shown(raw)}' is not a number, read as 0.`),
    readAs: (at, column, raw, value) => add("readAs", `${place(at)}, ${column}: '${shown(raw)}' read as ${value}.`),
    missingName: (at, what) => add("missingName", `${place(at)}: has amounts but no ${what}, skipped.`),
    missingAmount: (at, column) => add("missingAmount", `${place(at)}: ${column} is empty, read as 0.`),
    lines() {
      const out: string[] = [];
      for (const k of KINDS) {
        out.push(...found[k].slice(0, MAX_SHOWN));
        if (found[k].length > MAX_SHOWN) out.push(`…and ${found[k].length - MAX_SHOWN} more like this.`);
      }
      if (out.length) out.push(FIX_LINE[fix]);
      return out;
    },
  };
}
```

- [ ] **Step 4: Run the tests**

Run: `npx vitest run src/lib/ingest/cells.test.ts src/lib/ingest/issues.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/ingest/cells.ts src/lib/ingest/cells.test.ts src/lib/ingest/issues.ts src/lib/ingest/issues.test.ts
git commit -m "feat(ingest): readNum reads clean text numbers and flags junk; issues() words reader warnings

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 3: Channel, FY and calendar readers

**Files:**
- Modify: `src/lib/ingest/readers/channel.ts`, `src/lib/ingest/readers/fy.ts`, `src/lib/ingest/readers/calendar.ts`
- Test: `src/lib/ingest/readers/channel.test.ts`, `fy.test.ts`, `calendar.test.ts` (add cases)
- Maybe modify: `src/lib/ingest/real-files-baseline.test.ts` (`CHANGED_DATA` / `NEW_WARNINGS`)

**Interfaces:**
- Consumes: `readNum`, `isBlank` from `../cells`, and `issues`, `colLetter` from `../issues` (Task 2).
- Produces: no new exports. The readers' `warnings` gain the issue lines at the end.

The rule for every number cell these readers read today with `typeof v === "number" ? … : 0`: read it with `readNum(v).n` (keep the existing `round(…, 6)` / `r6`), and when `readNum(v).junk`, call `iss.badNumber(at, column, v)`. "Has amounts" means at least one of the row's number cells is non-zero by `readNum`, or is junk.

- **Channel** (`issues("manual")`, `at = { row: r, sheet: sh }`):
  - Number cells: columns 3-14 and the total column 15.
  - Column name: the header month label (`monthLabel(headerMonth(ws, 2, c) ?? headerMonth(ws, 1, c))`), else `"Total"` for column 15, else `colLetter(c)`.
  - Nameless rows: split today's skip into two steps. First, `/^(total|contribution)$/i` on column A still skips silently. Second, when column B is blank and the row has amounts, call `iss.missingName(at, "channel name")` and skip.
- **FY** (`issues("manual")`, `at = { row: r }`):
  - Number cells: columns 3-14 and the previous-year column 16.
  - Column name: the header-row text `xstr(ws.v(hr, c))`, else `colLetter(c)`.
  - Nameless rows: when `med` is blank or no brand is set yet, and the row has amounts, call `iss.missingName(at, b ? "media" : "brand")`, then skip as today.
- **Calendar** (`issues("excel")`, `at = { row: r, sheet: ws.name }`):
  - Number cells: the TV, Digital, Print and OOH columns found in `col`.
  - Column name: `"TV"`, `"Digital"`, `"Print"`, `"OOH"`.
  - Nameless rows: when column B is blank (and not "Total") and the row has amounts, call `iss.missingName(at, "brand")`, then skip.

The readers append `...iss.lines()` after their existing warnings.

- [ ] **Step 1: Write the failing tests**

Add to `src/lib/ingest/readers/channel.test.ts`, inside `describe("Channel Cost read errors", …)`:
```ts
  it("reads a text number as its number, and warns on junk and on a nameless row with amounts", () => {
    const months = ["July'26", "Aug'26", "Sep'26", "Oct'26", "Nov'26", "Dec'26", "Jan'27", "Feb'27", "Mar'27", "Apr'27", "May'27", "Jun'27", "Total"];
    const b = makeXlsx([{ name: "Electronic", rows: [["SL", "Channel Name", ...months], [],
      [1, "ATN Bangla", "12,000", "5k", 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 12000],
      [2, null, 300, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 300],
      ["Total", null, 999, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 999]] }]);
    const r = readChannel(open(b));
    expect(r.data.elec.rows.map((x) => [x.n, x.m[0], x.m[1]])).toEqual([["ATN Bangla", 12000, 0]]);
    expect(r.warnings.slice(-3)).toEqual([
      "Sheet \"Electronic\", row 3, Aug'26: '5k' is not a number, read as 0.",
      "Sheet \"Electronic\", row 4: has amounts but no channel name, skipped.",
      "Fix it in Manual Entry after publishing.",
    ]);
  });
```
The test file has a row 2 that is blank, so the data rows are 3, 4 and 5. Row 5 is "Total", so it gives no warning.

Add to `src/lib/ingest/readers/fy.test.ts` (build on the file's existing synthetic FY layout; the header row has "Brand" in column A and "Media" in column B):
```ts
  it("reads a text number as its number, and warns on junk and on a row with amounts but no media", () => {
    const head = ["Brand", "Media", "July", "Aug", "Sep", "Oct", "Nov", "Dec", "Jan", "Feb", "Mar", "Apr", "May", "Jun", "Total", "FY 25-26"];
    const b = makeXlsx([{ name: "Final Report 2026-27", rows: [head,
      ["Savlon Soap", "TV", "1.5", "N/A", 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, null, 3],
      [null, null, 2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, null, 0]] }]);
    const r = readFy(open(b));
    expect(r.data.map((x) => [x.b, x.med, x.m[0], x.m[1]])).toEqual([["Savlon Soap", "TV", 1.5, 0]]);
    expect(r.warnings.slice(-3)).toEqual([
      "Row 2, Aug: 'N/A' is not a number, read as 0.",
      "Row 3: has amounts but no media, skipped.",
      "Fix it in Manual Entry after publishing.",
    ]);
  });
```

Add to `src/lib/ingest/readers/calendar.test.ts`:
```ts
  it("reads a text number as its number, and warns on junk and on a nameless row with amounts", () => {
    const b = makeXlsx([{ name: "Nov'26", rows: [["CB Media Activity Nov 2026"], ["Business", "Brand", "Media"], [null, null, "TV", "Digital", "Print", "OOH"],
      ["Toiletries", "Savlon Soap", "1,000", "abc", 0, 0], [null, null, 0.5, 0, 0, 0], ["Grand Total", null, 1000.5, 0, 0, 0]] }]);
    const r = readCalendar(open(b));
    expect(r.data.months[0].rows.map((x) => [x.b, x.v[0], x.v[1]])).toEqual([["Savlon Soap", 1000, 0]]);
    expect(r.warnings.slice(-3)).toEqual([
      "Sheet \"Nov'26\", row 4, Digital: 'abc' is not a number, read as 0.",
      "Sheet \"Nov'26\", row 5: has amounts but no brand, skipped.",
      "Fix the cell in Excel and upload again.",
    ]);
  });
```

- [ ] **Step 2: Run them to see them fail**

Run: `npx vitest run src/lib/ingest/readers/channel.test.ts src/lib/ingest/readers/fy.test.ts src/lib/ingest/readers/calendar.test.ts`
Expected: the 3 new tests FAIL. The text numbers read as 0, and there are no issue lines.

- [ ] **Step 3: Implement the rule above in the three readers**

Channel row loop, the shape to follow:
```ts
const iss = issues("manual"); // once, before the sheet loop
// inside the row loop:
const a = ws.v(r, 1), b = ws.v(r, 2);
if (/^(total|contribution)$/i.test(xstr(a))) continue;
const at = { row: r, sheet: sh };
const cells = Array.from({ length: 13 }, (_, i) => ({ c: i + 3, v: ws.v(r, i + 3), rn: readNum(ws.v(r, i + 3)) }));
const hasAmounts = cells.some((x) => x.rn.n !== 0 || x.rn.junk);
if (isBlank(b)) { if (hasAmounts) iss.missingName(at, "channel name"); continue; }
for (const x of cells) if (x.rn.junk) iss.badNumber(at, colName(ws, x.c), x.v);
const m = cells.slice(0, 12).map((x) => round(x.rn.n, 6));
const st = cells[12].rn, s = m.reduce((t, v) => t + v, 0);
if (Math.abs(s - st.n) > 1) notes.push([xstr(b), Math.round(s), typeof cells[12].v === "number" ? cells[12].v : null]);
```
`colName` is a small local helper using the rule above. The notes' third element stays `null` when the total cell is not a JS number, as today. Do the same for FY and calendar.

- [ ] **Step 4: Run the reader tests and the baseline**

```bash
npx vitest run src/lib/ingest/readers/channel.test.ts src/lib/ingest/readers/fy.test.ts src/lib/ingest/readers/calendar.test.ts
npx vitest run src/lib/ingest/real-files-baseline.test.ts
```
Expected: the reader tests PASS.

For the baseline, any failure must be resolved one of three ways, and each one reported in your report:
- (a) A real file's total or subtotal row now gives `missingName`. Narrow the rule so that kind of row is skipped silently, and say which rule.
- (b) A real file holds real junk or a nameless row. Add the exact new lines to `NEW_WARNINGS[file]`.
- (c) A clean text number now reads as its number. Add `CHANGED_DATA[file] = "<column> held text numbers, now read"`.

Never edit the baseline JSON.

- [ ] **Step 5: Commit**

```bash
git add src/lib/ingest/readers/channel.ts src/lib/ingest/readers/fy.ts src/lib/ingest/readers/calendar.ts src/lib/ingest/readers/channel.test.ts src/lib/ingest/readers/fy.test.ts src/lib/ingest/readers/calendar.test.ts src/lib/ingest/real-files-baseline.test.ts
git commit -m "feat(ingest): channel, FY and calendar warn on junk numbers and nameless rows

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 4: Billing and billboard readers

**Files:**
- Modify: `src/lib/ingest/readers/billing.ts`, `src/lib/ingest/readers/billboard.ts`
- Test: `src/lib/ingest/readers/billing.test.ts`, `billboard.test.ts` (add cases)
- Maybe modify: `src/lib/ingest/real-files-baseline.test.ts`

**Interfaces:**
- Consumes: `readNum`, `isBlank` (`../cells`); `issues` (`../issues`).
- Produces: no new exports.

- **Billing** (`issues("excel")`, `at = { row: <Excel row> }`, column names from the header row `H`, 0-based index `i` gives `H[i]`):
  - Keep the Excel row number for each kept line. Add a `rowNo: number[]` parallel to `R`.
  - `n` becomes `(v: unknown) => readNum(v).n`. This is a named data change: text "12,000" was 12 and is now 12000.
  - Junk check once per kept line, over 0-based columns 8, 10, 11, 12, 13, 15 and 16: `iss.badNumber(at, H[i], v)`.
  - Empty main amount: when column 8 (`H[8]`, PO amount incl. VAT) is blank, call `iss.missingAmount(at, H[8])`.
  - Nameless rows: today a row with a blank column 1 (`H[1]`, "Media/ Vendor") is skipped. When any of the columns above has amounts, call `iss.missingName(at, H[1].trim() || "vendor")` before skipping.
  - The raw sheet view (`br.r`) stays as it is.
  - Append `...iss.lines()` after the "month couldn't be read" warning.
- **Billboard** (`issues("manual")`, `at = { row: r }`, column name = header text `xstr(ws.v(hr, c))` or `colLetter(c)`):
  - `n(c)` becomes `readNum(ws.v(r, c)).n`. Junk in columns 5, 6 and 7 calls `iss.badNumber`.
  - Empty main amount: a kept row with a blank column 5 (PO amount) calls `iss.missingAmount(at, <col 5 header>)`.
  - Nameless rows: a row skipped today (`a == null` and column 2 blank) that has amounts in columns 5-7 calls `iss.missingName(at, "vendor")`.
  - Append `...iss.lines()` after the existing warnings.

- [ ] **Step 1: Write the failing tests**

Add to `src/lib/ingest/readers/billing.test.ts` (`H` is the header array already in that file):
```ts
describe("Billing master upload checks", () => {
  const line = (over: Record<number, unknown>) => { const v: unknown[] = Array(22).fill(null); v[1] = "Desh TV"; v[2] = "Toiletries"; v[3] = "Savlon"; v[4] = "Nov'26"; v[5] = "TVC"; v[6] = "PO1"; v[9] = "INV1"; v[8] = 1000; v[10] = 1000; Object.entries(over).forEach(([k, x]) => { v[+k] = x; }); return v; };
  it("reads '12,000' as 12000, warns on junk, an empty PO amount and a nameless line with amounts", () => {
    const b = makeXlsx([{ name: "Master", rows: [H,
      line({ 8: "12,000", 6: "PO1", 9: "INV1" }),
      line({ 6: "PO2", 9: "INV2", 10: "1,000 tk" }),
      line({ 6: "PO3", 9: "INV3", 8: null }),
      line({ 1: null, 6: "PO4", 9: "INV4" })] }]);
    const r = readBilling(open(b));
    expect(r.data.bl.map((x) => [x[7], x[9]])).toEqual([["PO1", 12000], ["PO2", 1000], ["PO3", 0]]);
    expect(r.warnings).toEqual([
      `Row 3, ${H[10]}: '1,000 tk' is not a number, read as 0.`,
      `Row 5: has amounts but no ${H[1]}, skipped.`,
      `Row 4: ${H[8]} is empty, read as 0.`,
      "Fix the cell in Excel and upload again.",
    ]);
  });
});
```
Check the `bl` PO value index: index 9 is the PO amount share (`r6(n(x[8]) * share)`), and index 7 is the PO number. If the PO-spread pass changes PO2's value index 9 (it only touches POs with 2 or more invoices), these unique POs are unaffected.

Add to `src/lib/ingest/readers/billboard.test.ts`, using that file's existing synthetic bill layout:
- one row with PO amount `"12,000"`, which must read as `poa` 12000 with no warning;
- one row with bill amount `"pending"`;
- one row with a blank PO amount;
- one row with SL and vendor blank but a PO amount of 500.

Assert the new last lines equal exactly:
```ts
[
  `Row <r2>, <bill amount header>: 'pending' is not a number, read as 0.`,
  `Row <r4>: has amounts but no vendor, skipped.`,
  `Row <r3>: <PO amount header> is empty, read as 0.`,
  "Fix it in Manual Entry after publishing.",
]
```
Fill `<r…>` with the real Excel row numbers and `<… header>` with the header texts of the fixture you build. Write them as literals in the test, not as placeholders.

- [ ] **Step 2: Run them to see them fail**

Run: `npx vitest run src/lib/ingest/readers/billing.test.ts src/lib/ingest/readers/billboard.test.ts`
Expected: the new tests FAIL. Billing reads "12,000" as 12, and there are no issue lines.

- [ ] **Step 3: Implement the rules above**

Billing keeps the row numbers like this:
```ts
const R: unknown[][] = [], rowNo: number[] = [];
const iss = issues("excel");
const AMOUNT_COLS = [8, 10, 11, 12, 13, 15, 16];
for (let r = 2; r <= ws.maxRow; r++) {
  const v: unknown[] = [];
  for (let c = 1; c <= 22; c++) { const cl = ws.cell(r, c); v.push(cl.date ? cl.date.toISOString().slice(0, 10) : cl.v); }
  const hasAmounts = AMOUNT_COLS.some((i) => { const k = readNum(v[i]); return k.n !== 0 || k.junk; });
  if (isBlank(v[1])) { if (hasAmounts) iss.missingName({ row: r }, H[1].trim() || "vendor"); continue; }
  for (const i of AMOUNT_COLS) if (readNum(v[i]).junk) iss.badNumber({ row: r }, H[i], v[i]);
  if (isBlank(v[8])) iss.missingAmount({ row: r }, H[8]);
  R.push(v); rowNo.push(r);
}
```
Today's skip test is `v[1] == null || !xstr(v[1])`, which is the same as `isBlank(v[1])` for strings. A non-string non-null value (a number vendor) was kept before, and stays kept.

- [ ] **Step 4: Run the reader tests and the baseline**

```bash
npx vitest run src/lib/ingest/readers/billing.test.ts src/lib/ingest/readers/billboard.test.ts
npx vitest run src/lib/ingest/real-files-baseline.test.ts
```
Expected: the reader tests PASS, and the billing answer-key test still passes. Resolve any baseline failure by the same three rules as Task 3 Step 4, and report each one.

- [ ] **Step 5: Commit**

```bash
git add src/lib/ingest/readers/billing.ts src/lib/ingest/readers/billboard.ts src/lib/ingest/readers/billing.test.ts src/lib/ingest/readers/billboard.test.ts src/lib/ingest/real-files-baseline.test.ts
git commit -m "feat(ingest): billing reads text numbers right; billing and billboard warn on junk, empty PO amount, nameless rows

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 5: ATL, digital and OOH sites readers

**Files:**
- Modify: `src/lib/ingest/readers/atl.ts`, `src/lib/ingest/readers/digital.ts`, `src/lib/ingest/readers/ooh-sites.ts`
- Test: `src/lib/ingest/readers/atl.test.ts`, `digital.test.ts`, `ooh-sites.test.ts` (add cases)
- Maybe modify: `src/lib/ingest/real-files-baseline.test.ts`

**Interfaces:**
- Consumes: `readNum`, `isBlank` (`../cells`); `issues` (`../issues`); the existing `xnum` in `digital.ts`.
- Produces: no new exports.

- **ATL** (`issues("excel")`, `at = { row: r }`):
  - `g(r, ...ks)` returns the first key whose column holds a non-blank, non-junk value by `readNum`, as `readNum(v).n`. Otherwise it returns 0.
  - A junk cell met on the way calls `iss.badNumber(at, \`${monthLabel(bk.m)} ${xstr(ws.v(hr, col))}\`, v)`.
  - Nameless rows: `if (!b) continue;` becomes this. When the row has any non-zero or junk number in the block's columns (`Object.values(hd)`), call `iss.missingName(at, "brand")`, then continue. The collector drops the repeat across month blocks.
  - Append `...iss.lines()` after the GRP and reach warnings.
- **Digital** (`issues("excel")`, `at = { row: r, sheet: plat }`):
  - The row gate `typeof s_ !== "number" && typeof i_ !== "number"` becomes `xnum(s_) == null && xnum(i_) == null`, so a clean text spend no longer drops the row. This is a named data change only when a real file has it.
  - For each numeric field (`m` keys not in `content`, `link`, `bid`) with a string value `v` where `readNum(v).junk`: when `xnum(v) != null`, call `iss.readAs(at, <header text>, v, xnum(v))`, otherwise call `iss.badNumber(at, <header text>, v)`. The stored value stays `xnum(v)` (absent when null), as today.
  - The header text is the key's original header. Use the key as written in `h`, or `colLetter(c)`.
  - Nameless rows: when `b` is still null (no brand seen yet on this sheet) and the row passes the gate, call `iss.missingName(at, "brand")` and skip the row.
  - Append `...iss.lines()` at the very end, after the "rows have no month" warning.
- **OOH sites** (`issues("manual")`, `at = { row: r }`):
  - `num(c)` keeps returning `""` for blank or junk. Junk (`readNum(v).junk`) calls `iss.badNumber(at, <header text of c>, v)`.
  - The existing per-site warnings stay, including "no amount". Do not add `missingAmount` here.
  - Nameless rows: a row with a blank location that has a non-blank cost, latitude or longitude calls `iss.missingName(at, "location")`.
  - Append `...iss.lines()` after the existing warnings.

- [ ] **Step 1: Write the failing tests**

ATL, in `src/lib/ingest/readers/atl.test.ts`: build a synthetic file the way the existing synthetic ATL tests in that file do (use `SOAP` as the context). Use one month block with a brand row whose GRP is `"1,234.5"` and whose spend is `"tbd"`, and one row with a blank brand but GRP 50. Assert:
- that brand's `grp` is `1234.5`;
- the last lines are exactly `Row <r>, <Mon'yy> <spend header>: 'tbd' is not a number, read as 0.`, then `Row <r2>: has amounts but no brand, skipped.`, then `Fix the cell in Excel and upload again.`

Use the real row numbers and header text as literals.

Digital, in `src/lib/ingest/readers/digital.test.ts`: on the file's existing synthetic layout (`SALT` business), use a Meta row with spend `"12k"` and impressions `"abc"`. Assert:
- the ad's `spend` is 12;
- the ad has no `impressions` key;
- the lines include `Sheet "Meta", row <r>, <Spend header>: '12k' read as 12.` and `Sheet "Meta", row <r>, <Impressions header>: 'abc' is not a number, read as 0.`;
- the last line is `Fix the cell in Excel and upload again.`

Add a second row with spend `"1,500"` text and no impressions, and assert it is read (spend 1500) with no line for it.

OOH sites, in `src/lib/ingest/readers/ooh-sites.test.ts`: using the existing synthetic layout, add a row with cost `"5,000 tk"` and a row with a blank location but a cost of 900. Assert:
- the junk row's `cost` is `""`, and it still gets the old `…: no amount` warning;
- the last lines are `Row <r>, <cost header>: '5,000 tk' is not a number, read as 0.`, then `Row <r2>: has amounts but no location, skipped.`, then `Fix it in Manual Entry after publishing.`

- [ ] **Step 2: Run them to see them fail**

Run: `npx vitest run src/lib/ingest/readers/atl.test.ts src/lib/ingest/readers/digital.test.ts src/lib/ingest/readers/ooh-sites.test.ts`
Expected: the new tests FAIL.

- [ ] **Step 3: Implement the rules above**

The ATL `g` shape:
```ts
const g = (r: number, ...ks: string[]) => {
  for (const k of ks) {
    const col = hd[k];
    if (!col) continue;
    const v = ws.v(r, col), rn = readNum(v);
    if (rn.junk) { iss.badNumber({ row: r }, `${monthLabel(bk.m)} ${xstr(ws.v(hr, col))}`, v); continue; }
    if (!isBlank(v)) return rn.n;
  }
  return 0;
};
```

- [ ] **Step 4: Run the reader tests and the baseline**

```bash
npx vitest run src/lib/ingest/readers/atl.test.ts src/lib/ingest/readers/digital.test.ts src/lib/ingest/readers/ooh-sites.test.ts
npx vitest run src/lib/ingest/real-files-baseline.test.ts
```
Expected: PASS, and the ATL and digital answer-key tests still pass. Resolve any baseline failure by the three rules in Task 3 Step 4, and report each one.

- [ ] **Step 5: Commit**

```bash
git add src/lib/ingest/readers/atl.ts src/lib/ingest/readers/digital.ts src/lib/ingest/readers/ooh-sites.ts src/lib/ingest/readers/atl.test.ts src/lib/ingest/readers/digital.test.ts src/lib/ingest/readers/ooh-sites.test.ts src/lib/ingest/real-files-baseline.test.ts
git commit -m "feat(ingest): ATL, digital and OOH sites warn on junk numbers and nameless rows

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 6: `oddNameReason` and Add all leaves odd names out

**Files:**
- Modify: `src/lib/names-normal.ts`
- Modify: `src/app/(modules)/data-entry/logic.ts` (`addAllAsNew`, `addAllCompetitors`, `competitorSection`, `tickShown`, plus a new `oddLeftOutLine`)
- Modify: `src/app/(modules)/data-entry/atl-batch.ts` (`addAllSetup`)
- Test: `src/lib/names-normal.test.ts` (create if missing, else add), `src/app/(modules)/data-entry/logic.test.ts`, `src/app/(modules)/data-entry/atl-batch.test.ts`

**Interfaces:**
- Produces:
  - `oddNameReason(name: string): string | null` in `src/lib/names-normal.ts` (pure).
  - `oddLeftOutLine(n: number): string | null` in `logic.ts`. It gives `"1 name looks odd and was left out of Add all."` or `"N names look odd and were left out of Add all."`, or null for 0.
  - `competitorSection` returns `{ rows, offered, adding, odd }`, where `offered` counts only non-odd names and `odd` counts odd offered names.
- Behaviour:
  - `addAllAsNew`, `addAllCompetitors` and `addAllSetup` (both competitors and brand ticks) and `tickShown` skip names where `oddNameReason(name) !== null`.
  - An odd brand keeps its current `ticked` value.

The rules, in this order, on the name with its spaces squeezed (first match wins; blank gives null):
1. Any character that is not a letter (`\p{L}`), a mark (`\p{M}`, needed for Bangla), a digit (`\p{N}`), a space, or one of `& ' - . ( ) / +`. A comma gives `"Looks odd: has a comma"`. Any other character gives `` `Looks odd: has the symbol ${ch}` ``. Iterate with `for…of`, so an emoji is one character.
2. The first or last character is not a letter, mark or digit, giving `"Looks odd: starts or ends with a symbol"`. A last `)` is fine when the name has a `(`, and a first `(` is fine when it has a `)`. So "shower gel (skinzen)" passes.
3. `/\p{L}\p{N}+\p{L}/u` gives `"Looks odd: a number inside a word"` ("Sav1on" yes; "7Up" and "Pran 100ml" no).
4. Only digits and spaces gives `"Looks odd: only numbers"`.

- [ ] **Step 1: Write the failing tests**

`src/lib/names-normal.test.ts` (add these):
```ts
import { describe, expect, it } from "vitest";
import { oddNameReason } from "./names-normal";

describe("oddNameReason", () => {
  it.each([
    ["Savlon, Soap", "Looks odd: has a comma"],
    ["Lux@Home", "Looks odd: has the symbol @"],
    ["Fresh 😀", "Looks odd: has the symbol 😀"],
    ["Savlon.", "Looks odd: starts or ends with a symbol"],
    ["-Lux", "Looks odd: starts or ends with a symbol"],
    ["Sav1on", "Looks odd: a number inside a word"],
    ["12345", "Looks odd: only numbers"],
    ["12 345", "Looks odd: only numbers"],
    ["Dettol+", "Looks odd: starts or ends with a symbol"],
  ])("%s → %s", (name, why) => expect(oddNameReason(name)).toBe(why));
  it.each([["Savlon Soap"], ["Food & Beverage"], ["shower gel (skinzen)"], ["Pond's"], ["7Up"], ["Pran 100ml"],
    ["ACI Pure Salt / Iodized"], ["সেভলন"], [""], ["   "]])("%s is fine", (name) => expect(oddNameReason(name)).toBeNull());
});
```

Add to `src/app/(modules)/data-entry/logic.test.ts`, using the file's existing `preview()`/draft helpers:
- `addAllAsNew` over `newBusinesses` `[{name:"CB Core"},{name:"Bad, Name"}]` adds only "CB Core".
- `addAllCompetitors` with `newCompetitors` `["Lux","Sav1on"]` adds only "Lux".
- `competitorSection` gives `offered: 1, odd: 1`, and the row's `names` still lists both.
- `tickShown([{name:"Lux",ticked:false},{name:"Lux@Home",ticked:false}] as BrandDraft[], "")` ticks only "Lux" and leaves "Lux@Home" unticked.
- `oddLeftOutLine(0)` is null, `oddLeftOutLine(1)` is `"1 name looks odd and was left out of Add all."`, and `oddLeftOutLine(3)` is `"3 names look odd and were left out of Add all."`

Add to `src/app/(modules)/data-entry/atl-batch.test.ts`: `addAllSetup` on a setup file with competitors `["Lux","12345"]` and brands `[{name:"Savlon",ticked:false},{name:"Sav1on",ticked:false}]` gives competitors `["Lux"]`, Savlon ticked, and Sav1on unticked.

- [ ] **Step 2: Run them to see them fail**

Run: `npx vitest run src/lib/names-normal.test.ts "src/app/(modules)/data-entry/logic.test.ts" "src/app/(modules)/data-entry/atl-batch.test.ts"`
Expected: the new tests FAIL.

- [ ] **Step 3: Implement**

Append to `src/lib/names-normal.ts`:
```ts
const OK_CHAR = /^[\p{L}\p{M}\p{N} &'\-.()/+]$/u;
const WORDISH = /^[\p{L}\p{M}\p{N}]$/u;

/** Why a new name looks odd (a stray symbol, a symbol at an end, a digit inside a word, only digits), or null. Pure. */
export function oddNameReason(name: string): string | null {
  const s = name.trim().replace(/\s+/g, " ");
  if (!s) return null;
  for (const ch of s) if (!OK_CHAR.test(ch)) return ch === "," ? "Looks odd: has a comma" : `Looks odd: has the symbol ${ch}`;
  const chars = [...s], first = chars[0], last = chars[chars.length - 1];
  const firstOk = WORDISH.test(first) || (first === "(" && s.includes(")"));
  const lastOk = WORDISH.test(last) || (last === ")" && s.includes("("));
  if (!firstOk || !lastOk) return "Looks odd: starts or ends with a symbol";
  if (/\p{L}\p{N}+\p{L}/u.test(s)) return "Looks odd: a number inside a word";
  if (/^[\p{N} ]+$/u.test(s)) return "Looks odd: only numbers";
  return null;
}
```

In `logic.ts`, import `oddNameReason` from `@/lib/names-normal` (match how the file already imports `normName`/`isNotName`), then:
```ts
const isOdd = (n: string) => oddNameReason(n) !== null;

export const oddLeftOutLine = (n: number): string | null =>
  n === 0 ? null : n === 1 ? "1 name looks odd and was left out of Add all." : `${n} names look odd and were left out of Add all.`;
```
Then add `if (isOdd(name)) continue;` and the same filter in `addAllAsNew`, `addAllCompetitors` and `tickShown`. `tickShown` becomes `rows.map((b) => (brandMatches(b, query) && !isOdd(b.name) ? { ...b, ticked: true } : b))`. In `competitorSection`, compute `offered += p.newCompetitors.filter((n) => !isOdd(n)).length; odd += p.newCompetitors.filter(isOdd).length;` and return `odd`.

In `atl-batch.ts` `addAllSetup`, skip odd competitors, and use `brands: d.brands.map((b) => (oddNameReason(b.name) ? b : { ...b, ticked: true }))`.

- [ ] **Step 4: Run the tests and the type check**

```bash
npx vitest run src/lib/names-normal.test.ts "src/app/(modules)/data-entry"
npx tsc --noEmit
```
Expected: PASS. `tsc` is clean (callers of `competitorSection` that destructure still compile).

- [ ] **Step 5: Commit**

```bash
git add src/lib/names-normal.ts src/lib/names-normal.test.ts "src/app/(modules)/data-entry/logic.ts" "src/app/(modules)/data-entry/logic.test.ts" "src/app/(modules)/data-entry/atl-batch.ts" "src/app/(modules)/data-entry/atl-batch.test.ts"
git commit -m "feat(names): oddNameReason; Add all and Tick all leave odd new names out

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 7: Show the odd mark and the left-out line on screen

**Files:**
- Create: `src/app/(modules)/data-entry/odd-name-mark.tsx`
- Modify:
  - `src/app/(modules)/data-entry/file-controls.tsx` (business rows `NameTag`, brands `NewBrands` rows, the "Add all as new" button and line)
  - `src/app/(modules)/data-entry/new-competitors.tsx` (badges, Add all count, line)
  - `src/app/(modules)/data-entry/atl-brands-view.tsx` (badges, Add all count, line)
  - `src/app/(modules)/data-entry/atl-card.tsx` (pass the odd count)
  - `src/app/(modules)/data-entry/data-card.tsx` (pass `odd` from `competitorSection`)
- Test: `odd-name-mark.test.tsx` (create), plus cases in `new-competitors.test.tsx` and `atl-brands-view.test.tsx`

Load the `design-taste-frontend` skill before editing. Follow the screens' existing tokens: orange is used for "needs a look" (`ORANGE_TAG` in `file-controls.tsx`, the `warning` Badge variant). Add no new colour.

**Interfaces:**
- Consumes: `oddNameReason` (Task 6), `oddLeftOutLine` and `competitorSection(...).odd` (Task 6).
- Produces:
  - `OddNameMark({ name }: { name: string })` renders null when the name is fine. Otherwise it renders `<span className="text-xs text-warning-foreground">{reason}</span>` with the reason as plain text.
  - `OddLeftOut({ count }: { count: number })` renders null for 0. Otherwise it renders `<p className="text-sm text-muted-foreground">{oddLeftOutLine(count)}</p>`.
  - `AtlBrandsView` gains a prop `odd: number`. Its Add all title, button and count become `total - odd`.
  - `NewCompetitors` gains `odd: number`, and shows `<OddLeftOut count={odd} />` under its Add all.

Where the mark shows:
- next to each new business name in `NewBusinesses` (state `"new"` rows only);
- next to each brand name in `NewBrands`;
- inside each competitor or brand badge row in `new-competitors.tsx` and `atl-brands-view.tsx`. An odd name's badge uses `variant="warning"` and gets `title` = reason, with the reason also as screen-reader text: `<span className="sr-only">, {reason}</span>`.

The "Add all as new" button counts only non-odd names. Hide it when all new names are odd, and show `<OddLeftOut count={…} />` beside it.

- [ ] **Step 1: Write the failing tests**

`src/app/(modules)/data-entry/odd-name-mark.test.tsx`, following the render style of the existing `new-competitors.test.tsx` (same testing-library imports):
```tsx
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { OddLeftOut, OddNameMark } from "./odd-name-mark";

describe("OddNameMark", () => {
  it("says why a name looks odd", () => { render(<OddNameMark name="Savlon, Soap" />); expect(screen.getByText("Looks odd: has a comma")).toBeTruthy(); });
  it("renders nothing for a fine name", () => { const { container } = render(<OddNameMark name="Savlon Soap" />); expect(container.textContent).toBe(""); });
});
describe("OddLeftOut", () => {
  it("counts the names left out", () => { render(<OddLeftOut count={2} />); expect(screen.getByText("2 names look odd and were left out of Add all.")).toBeTruthy(); });
  it("renders nothing for 0", () => { const { container } = render(<OddLeftOut count={0} />); expect(container.textContent).toBe(""); });
});
```
In `new-competitors.test.tsx`, render `NewCompetitors` with a row whose names are `["Lux","Sav1on"]`, `offered={1}` and `odd={1}`. Assert:
- the button reads "Add all 1";
- the text "1 name looks odd and was left out of Add all." shows;
- the Sav1on badge has the title "Looks odd: a number inside a word".

In `atl-brands-view.test.tsx`, render `AtlBrandsView` with `total={3}` and `odd={1}`, and assert the button reads "Add all 2".

- [ ] **Step 2: Run them to see them fail**

Run: `npx vitest run "src/app/(modules)/data-entry/odd-name-mark.test.tsx" "src/app/(modules)/data-entry/new-competitors.test.tsx" "src/app/(modules)/data-entry/atl-brands-view.test.tsx"`
Expected: FAIL.

- [ ] **Step 3: Implement**

`src/app/(modules)/data-entry/odd-name-mark.tsx`:
```tsx
import { oddNameReason } from "@/lib/names-normal";
import { oddLeftOutLine } from "./logic";

/** Why a new name looks odd, next to the name; nothing when it is fine. */
export function OddNameMark({ name }: { name: string }) {
  const why = oddNameReason(name);
  return why ? <span className="text-xs text-warning-foreground">{why}</span> : null;
}

/** Under an Add all: how many odd names it left out. */
export function OddLeftOut({ count }: { count: number }) {
  const line = oddLeftOutLine(count);
  return line ? <p className="text-sm text-muted-foreground">{line}</p> : null;
}
```
Check that `text-warning-foreground` exists in the theme (grep `warning-foreground` in `src/app/globals.css`). If it doesn't, use the orange text class from `ORANGE_TAG`'s text part (`text-orange-800 dark:text-orange-200`).

Wire the screens as listed above. `atl-card.tsx` passes `odd` by counting odd names over `brandRows` (`brandRows.flatMap((r) => r.names).filter((n) => oddNameReason(n)).length`). `data-card.tsx` passes `odd` from `competitorSection`.

- [ ] **Step 4: Run the data-entry tests, the type check and lint**

```bash
npx vitest run "src/app/(modules)/data-entry"
npx tsc --noEmit
npx eslint "src/app/(modules)/data-entry"
```
Expected: PASS and clean.

- [ ] **Step 5: Commit**

```bash
git add "src/app/(modules)/data-entry/odd-name-mark.tsx" "src/app/(modules)/data-entry/odd-name-mark.test.tsx" "src/app/(modules)/data-entry/file-controls.tsx" "src/app/(modules)/data-entry/new-competitors.tsx" "src/app/(modules)/data-entry/new-competitors.test.tsx" "src/app/(modules)/data-entry/atl-brands-view.tsx" "src/app/(modules)/data-entry/atl-brands-view.test.tsx" "src/app/(modules)/data-entry/atl-card.tsx" "src/app/(modules)/data-entry/data-card.tsx"
git commit -m "feat(data-entry): odd new names show why, and Add all says how many it left out

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

## After the tasks (controller)
1. Full `npx vitest run`, `npx tsc --noEmit` and `npx next build`.
2. Final whole-branch review, then the review receipt.
3. Live test with subtitles on a test store (port 3200, test admin only). Upload a file with junk cells, a nameless row and an odd name. See the warnings and the fix line, and see that "Add all" leaves the odd name out. The report is saved in `.spine/`.
4. Merge only on the owner's OK.
