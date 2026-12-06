# OOH Sites Table Columns and Status Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use subagent-driven-dev (recommended) or executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a Status column (Live / Upcoming / Ended / No dates) and a Columns button with a remembered default set to the OOH "All billboard sites" table.

**Architecture:** A pure `siteStatus` rule in `src/lib/ooh/cost.ts` feeds a new `status` field on `OohSiteView`; the table renders it with a `StatusPill`. A pure columns module (`src/lib/pages/ooh-site-columns.ts`) owns ids, the default, parsing, storage and the CSS hide rules; a client file (`sites-columns.tsx`) holds the menu and the scope, copying the billing sheet's `useSyncExternalStore` pattern with a server snapshot equal to the default.

**Tech Stack:** Next.js 16 App Router, React 19, TypeScript strict, Tailwind 4, shadcn on base-ui (DropdownMenu), Vitest (static `renderToStaticMarkup`), Playwright.

Spec: `docs/spine/specs/2026-12-06-ooh-sites-columns-design.md`.

## Global Constraints

- Status values and text exactly: "Live" (existing `LivePill`), "Upcoming", "Ended", "No dates".
- Status column heading "Status", placed after "Business" and before "Period".
- Columns menu trigger text "Columns", `data-testid="ooh-columns"`; last item "Show default columns".
- Menu ticks in this order: SL, Photo, Division, Brand, Size / format, Vendor, Business, Status, Period, Contract cost (BDT), Per month, FY YY-YY (BDT), Map pin. Location and the admin Edit column are not in the menu and are always shown.
- Default hidden: SL, Size / format, Vendor, Period, Per month.
- localStorage key: `aci-ooh-sites-columns`. Stored value: JSON list of hidden column ids.
- Server render and first paint use the default hidden set.
- No em-dashes in new visible text.
- Never touch `D:/media-mind-data`. Tests use their own temp stores.

**Security constraints (security-standard section 1, those this plan can touch):**
- No secrets in code, tests or docs.
- Display-only change: no new route, cookie, upload, service or dependency. localStorage holds only column ids; parse it defensively (never throw, unknown values fall back to the default).
- Site text stays React text (no `dangerouslySetInnerHTML`).

---

### Task 1: Status rule, view field, Status column

**Files:**
- Modify: `src/lib/ooh/cost.ts` (add `SiteStatus`, `siteStatus`)
- Modify: `src/lib/pages/ooh.ts` (`OohSiteView.status`, set in `siteRows`)
- Modify: `src/app/(modules)/ooh/ooh-pills.tsx` (add `StatusPill`)
- Modify: `src/app/(modules)/ooh/sites-table.tsx` (Status heading and cell; Period without Live)
- Test: `src/lib/ooh/cost.test.ts`, `src/lib/pages/ooh.test.ts`, `src/app/(modules)/ooh/ooh-body.test.tsx`, `src/app/(modules)/ooh/site-dialog.test.tsx` (fixture gains `status`)
- Modify e2e: `e2e/ooh-page.spec.ts`, `e2e/ooh-edit.spec.ts`, `e2e/phase4-walk.spec.ts` (sites-table cell indices)

**Interfaces:**
- Produces: `export type SiteStatus = "live" | "upcoming" | "ended" | "nodates";` and
  `export function siteStatus(s: Pick<OohSite, "start" | "end">, today: string): SiteStatus` in `src/lib/ooh/cost.ts`.
- Produces: `OohSiteView.status: SiteStatus` (keep `live: boolean` as is; the pop-up uses it).
- Produces: `export function StatusPill({ status }: { status: SiteStatus })` in `ooh-pills.tsx`.

- [ ] **Step 1: Failing tests**

`cost.test.ts`:

```ts
describe("siteStatus", () => {
  const p = (start: string, end: string) => ({ start, end });
  it("live from the start day to the end day", () => {
    expect(siteStatus(p("2026-05-04", "2027-05-03"), "2026-12-02")).toBe("live");
    expect(siteStatus(p("2026-12-02", "2027-05-03"), "2026-12-02")).toBe("live");
    expect(siteStatus(p("2026-05-04", "2026-12-02"), "2026-12-02")).toBe("live");
  });
  it("upcoming before the start, ended after the end", () => {
    expect(siteStatus(p("2026-12-03", "2027-05-03"), "2026-12-02")).toBe("upcoming");
    expect(siteStatus(p("2026-01-01", "2026-12-01"), "2026-12-02")).toBe("ended");
  });
  it("no dates when a date is missing or the end is before the start", () => {
    expect(siteStatus(p("", "2027-05-03"), "2026-12-02")).toBe("nodates");
    expect(siteStatus(p("2026-05-04", ""), "2026-12-02")).toBe("nodates");
    expect(siteStatus(p("2027-05-03", "2026-05-04"), "2026-12-02")).toBe("nodates");
  });
});
```

`ooh.test.ts` (use the file's `base`/`site` helpers; `today` is "2026-12-02"): one view with four sites, a live one, an upcoming one (start "2027-01-01", end "2027-06-30"), an ended one (start "2026-01-01", end "2026-06-30") and one with empty dates; assert `v.sites.map((s) => [s.id, s.status])` gives live / upcoming / ended / nodates for the matching ids.

`ooh-body.test.tsx`, test "has one row per site by SL, ...": the heading list gains `"Status"` after `"Business"`; row `a` becomes
`["2", "–", "Trishal", "Mymensingh", "ACI Pure Salt", "–", "–", "Salt", "Live", "2026-05-04 → 2027-05-03", "3,26,094", "27,175", "2,74,276", "View24.5826, 90.3948"]`;
row `c` gains `"No dates"` after its Business cell (index 8). Work out row `b`'s status from its fixture dates and assert `b[8]` equals it. Add a test: a site rendered with each status shows "Upcoming" and "Ended" pills and "No dates" text in its Status cell, and the Period cell never contains "Live".

`site-dialog.test.tsx`: add `status: "live"` to the `SITE` fixture.

- [ ] **Step 2: Run them, see them fail**

Run: `npx vitest run src/lib/ooh/cost.test.ts src/lib/pages/ooh.test.ts "src/app/(modules)/ooh/"`

- [ ] **Step 3: Implement**

`cost.ts` (below `isLive`):

```ts
export type SiteStatus = "live" | "upcoming" | "ended" | "nodates";

/** Live: a valid period covering today. Upcoming / Ended: a valid period after / before today. No dates: no valid period. */
export function siteStatus(s: Pick<OohSite, "start" | "end">, today: string): SiteStatus {
  if (!validPeriod(s)) return "nodates";
  if (today < s.start) return "upcoming";
  if (today > s.end) return "ended";
  return "live";
}
```

`ooh.ts`: add `status: SiteStatus;` to `OohSiteView` next to `live`, import `siteStatus`, and in `siteRows` set `status: siteStatus(s, today),` next to `live`.

`ooh-pills.tsx`:

```tsx
export function UpcomingPill() {
  return <span className={cn(PILL, "bg-sky-50 text-sky-700 ring-1 ring-sky-200 dark:bg-sky-950/40 dark:text-sky-300 dark:ring-sky-800")}>Upcoming</span>;
}
export function EndedPill() {
  return <span className={cn(PILL, "bg-gray-100 text-gray-600 ring-1 ring-gray-200 dark:bg-muted dark:text-muted-foreground dark:ring-border")}>Ended</span>;
}
/** The sites table's Status cell. */
export function StatusPill({ status }: { status: SiteStatus }) {
  if (status === "live") return <LivePill />;
  if (status === "upcoming") return <UpcomingPill />;
  if (status === "ended") return <EndedPill />;
  return <span className="text-muted-foreground">No dates</span>;
}
```

`sites-table.tsx`: `heads` becomes `["SL", "Photo", "Location", "Division", "Brand", "Size / format", "Vendor", "Business", "Status", "Period"]`; add `<TableCell className={CELL}><StatusPill status={s.status} /></TableCell>` after the Business cell; the Period cell becomes `<TableCell className={cn(CELL, s.period === DASH && MUTED)}>{s.period}</TableCell>` (no Live pill). Drop the `LivePill` import if unused.

- [ ] **Step 4: Unit tests pass**

Run: `npx vitest run src/lib/ooh/ src/lib/pages/ooh.test.ts "src/app/(modules)/ooh/"` then `npx tsc --noEmit`.

- [ ] **Step 5: e2e cell indices**

In `e2e/ooh-page.spec.ts`, `e2e/ooh-edit.spec.ts`, `e2e/phase4-walk.spec.ts`, every `.locator("td").nth(N)` on a **sites-table row** (from `rowOf`, `sitesRows` or `first`) with N >= 8 moves to N + 1 (Status is the new cell 8). Indices on other tables (history, etc.) do not change: check each call's row source. Known sites-table lines today: ooh-edit 232, 253, 422; ooh-page 181, 182; phase4-walk 173, 175, 272, 320, 344. `phase4-walk.spec.ts:176` checks `row.getByText("Live", { exact: true })`; it stays valid (now in Status). If any test reads the full row text or the Period cell expecting "Live", update it.

Run: `npx playwright test e2e/ooh-page.spec.ts e2e/phase4-walk.spec.ts e2e/ooh-edit.spec.ts --reporter=line` (about 4 minutes; the dev server on 3100 starts itself). Expected: PASS. Known flake: ooh-edit test 4 (Set on map outside Bangladesh); rerun once.

- [ ] **Step 6: Commit**

```bash
git add src/lib/ooh/cost.ts src/lib/ooh/cost.test.ts src/lib/pages/ooh.ts src/lib/pages/ooh.test.ts "src/app/(modules)/ooh/" e2e/ooh-page.spec.ts e2e/ooh-edit.spec.ts e2e/phase4-walk.spec.ts
git commit -m "feat(ooh): Status column in the sites table, Live / Upcoming / Ended / No dates"
```

---

### Task 2: Columns button with a remembered default

**Files:**
- Create: `src/lib/pages/ooh-site-columns.ts`, `src/lib/pages/ooh-site-columns.test.ts`
- Create: `src/app/(modules)/ooh/sites-columns.tsx`
- Modify: `src/app/(modules)/ooh/sites-table.tsx` (wrap the `<table>` in `OohColumnsScope`)
- Modify: `src/app/(modules)/ooh/ooh-body.tsx` (`AllSites` header gets the menu in a `CardAction`)
- Test: `src/app/(modules)/ooh/ooh-body.test.tsx`, `e2e/ooh-page.spec.ts`

**Interfaces:**
- Consumes: the table column order from Task 1 (14 cells: SL, Photo, Location, Division, Brand, Size / format, Vendor, Business, Status, Period, Contract cost, Per month, FY, Map pin; admin Edit is cell 15).
- Produces (`ooh-site-columns.ts`):
  - `export type OohColumnId = "sl" | "photo" | "division" | "brand" | "size" | "vendor" | "business" | "status" | "period" | "cost" | "perMonth" | "fy" | "pin";`
  - `export const OOH_COLUMN_IDS: readonly OohColumnId[]` (menu order, as above)
  - `export const OOH_DEFAULT_HIDDEN: readonly OohColumnId[] = ["sl", "size", "vendor", "period", "perMonth"];`
  - `export const OOH_COLUMNS_KEY = "aci-ooh-sites-columns";`
  - `parseOohHidden(raw: string | null): OohColumnId[]`, `readOohColumns(storage)`, `writeOohColumns(storage, hidden): boolean`, `toggleOohColumn(hidden, id, on): OohColumnId[]`, `OOH_HIDE_RULES: string`, `oohScopeClass(hidden): string`
- Produces (`sites-columns.tsx`): `OohColumnsMenu({ labels }: { labels: Record<OohColumnId, string> })`, `OohColumnsScope({ children })`.

- [ ] **Step 1: Failing unit tests** (`ooh-site-columns.test.ts`)

```ts
import { describe, expect, it } from "vitest";
import {
  OOH_COLUMN_IDS, OOH_COLUMNS_KEY, OOH_DEFAULT_HIDDEN, OOH_HIDE_RULES, oohScopeClass, parseOohHidden, readOohColumns, toggleOohColumn, writeOohColumns,
} from "./ooh-site-columns";

describe("OOH sites columns", () => {
  it("nothing stored, junk or unknown ids give the default", () => {
    for (const raw of [null, "", "{", "5", '{"a":1}', '["sl","nope"]', "[1,2]"]) expect(parseOohHidden(raw)).toEqual([...OOH_DEFAULT_HIDDEN]);
  });
  it("a stored list is kept in menu order without repeats; an empty list shows every column", () => {
    expect(parseOohHidden('["fy","sl","fy"]')).toEqual(["sl", "fy"]);
    expect(parseOohHidden("[]")).toEqual([]);
  });
  it("toggle hides and shows one column", () => {
    expect(toggleOohColumn(["sl"], "vendor", false)).toEqual(["sl", "vendor"]);
    expect(toggleOohColumn(["sl", "vendor"], "sl", true)).toEqual(["vendor"]);
  });
  it("storage never throws", () => {
    const bad = { getItem: () => { throw new Error("x"); }, setItem: () => { throw new Error("x"); } };
    expect(readOohColumns(bad)).toBeNull();
    expect(writeOohColumns(bad, ["sl"])).toBe(false);
    expect(readOohColumns(null)).toBeNull();
    const map = new Map<string, string>();
    const ok = { getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => void map.set(k, v) };
    expect(writeOohColumns(ok, ["sl", "fy"])).toBe(true);
    expect(readOohColumns(ok)).toBe('["sl","fy"]');
    expect(map.has(OOH_COLUMNS_KEY)).toBe(true);
  });
  it("one scope class per hidden column, and a hide rule for every column at its table position", () => {
    expect(oohScopeClass(["sl", "fy"])).toBe("oc-hide-sl oc-hide-fy");
    expect(oohScopeClass([])).toBe("");
    // Table positions (1-based): SL 1, Photo 2, Location 3 (never hidden), Division 4 ... Map pin 14.
    const pos: Record<string, number> = { sl: 1, photo: 2, division: 4, brand: 5, size: 6, vendor: 7, business: 8, status: 9, period: 10, cost: 11, perMonth: 12, fy: 13, pin: 14 };
    for (const id of OOH_COLUMN_IDS) expect(OOH_HIDE_RULES).toContain(`[&.oc-hide-${id}_tr>:nth-child(${pos[id]})]:hidden`);
    expect(OOH_HIDE_RULES).not.toContain("nth-child(3)");
  });
});
```

- [ ] **Step 2: Run, see it fail**

Run: `npx vitest run src/lib/pages/ooh-site-columns.test.ts`

- [ ] **Step 3: Implement `ooh-site-columns.ts`**

```ts
// The 2.3 sites table's Columns menu: which columns this browser hides. Location (cell 3) and the admin's Edit cell are
// always shown and are not listed. The table is always drawn with every column; a column is hidden by a class on a
// scope around it (`oc-hide-<id>`), whose rules hide that cell of every row, as the billing sheet does (5.3).

export type OohColumnId = "sl" | "photo" | "division" | "brand" | "size" | "vendor" | "business" | "status" | "period" | "cost" | "perMonth" | "fy" | "pin";
export const OOH_COLUMN_IDS: readonly OohColumnId[] = ["sl", "photo", "division", "brand", "size", "vendor", "business", "status", "period", "cost", "perMonth", "fy", "pin"];
export const OOH_DEFAULT_HIDDEN: readonly OohColumnId[] = ["sl", "size", "vendor", "period", "perMonth"];
export const OOH_COLUMNS_KEY = "aci-ooh-sites-columns";

const isId = (x: unknown): x is OohColumnId => typeof x === "string" && (OOH_COLUMN_IDS as readonly string[]).includes(x);
const inOrder = (xs: Iterable<OohColumnId>) => { const set = new Set(xs); return OOH_COLUMN_IDS.filter((id) => set.has(id)); };

/** The stored hidden columns in menu order. Nothing stored, or anything that is not a list of known ids, gives the default. */
export function parseOohHidden(raw: string | null): OohColumnId[] {
  if (!raw) return [...OOH_DEFAULT_HIDDEN];
  try {
    const v: unknown = JSON.parse(raw);
    return Array.isArray(v) && v.every(isId) ? inOrder(v) : [...OOH_DEFAULT_HIDDEN];
  } catch {
    return [...OOH_DEFAULT_HIDDEN];
  }
}

/** The stored value, or null when there is none or the browser will not read it. Never throws. */
export function readOohColumns(storage: Pick<Storage, "getItem"> | null): string | null {
  try {
    return storage ? storage.getItem(OOH_COLUMNS_KEY) : null;
  } catch {
    return null;
  }
}

/** Stores the hidden columns; false when there is no storage or the browser refuses. Never throws. */
export function writeOohColumns(storage: Pick<Storage, "setItem"> | null, hidden: readonly OohColumnId[]): boolean {
  if (!storage) return false;
  try {
    storage.setItem(OOH_COLUMNS_KEY, JSON.stringify(hidden));
    return true;
  } catch {
    return false;
  }
}

/** Shows (`on`) or hides one column. */
export function toggleOohColumn(hidden: readonly OohColumnId[], id: OohColumnId, on: boolean): OohColumnId[] {
  return on ? hidden.filter((h) => h !== id) : inOrder([...hidden, id]);
}

/** The scope's rules: while the scope carries `oc-hide-<id>`, that column's heading and cell of every row is hidden.
 *  Written out in full so Tailwind finds every class in the source. Positions: Location is 3 and never hidden. */
export const OOH_HIDE_RULES = [
  "[&.oc-hide-sl_tr>:nth-child(1)]:hidden", "[&.oc-hide-photo_tr>:nth-child(2)]:hidden", "[&.oc-hide-division_tr>:nth-child(4)]:hidden",
  "[&.oc-hide-brand_tr>:nth-child(5)]:hidden", "[&.oc-hide-size_tr>:nth-child(6)]:hidden", "[&.oc-hide-vendor_tr>:nth-child(7)]:hidden",
  "[&.oc-hide-business_tr>:nth-child(8)]:hidden", "[&.oc-hide-status_tr>:nth-child(9)]:hidden", "[&.oc-hide-period_tr>:nth-child(10)]:hidden",
  "[&.oc-hide-cost_tr>:nth-child(11)]:hidden", "[&.oc-hide-perMonth_tr>:nth-child(12)]:hidden", "[&.oc-hide-fy_tr>:nth-child(13)]:hidden",
  "[&.oc-hide-pin_tr>:nth-child(14)]:hidden",
].join(" ");

export const oohScopeClass = (hidden: readonly OohColumnId[]): string => hidden.map((id) => `oc-hide-${id}`).join(" ");
```

- [ ] **Step 4: Implement `sites-columns.tsx`**

Copy the structure of `src/app/(modules)/billing/sheet/sheet-columns.tsx` (module-level listeners, cached parse, `unstored` fallback, `useSyncExternalStore` with `subscribe`), with these differences:
- Use the `ooh-site-columns` functions; the server snapshot is a module constant `DEFAULT = parseOohHidden(null)` (the default set), never every column.
- `OohColumnsMenu({ labels })`: trigger `<DropdownMenuTrigger data-testid="ooh-columns" className={cn(buttonVariants({ variant: "outline", size: "sm" }))}>Columns</DropdownMenuTrigger>`; content `align="end" className="w-60"`; one `DropdownMenuCheckboxItem` per `OOH_COLUMN_IDS` entry (`className="min-h-10"`, label `labels[id]`, `checked={!hidden.includes(id)}`, `onCheckedChange={(next) => setHidden(toggleOohColumn(hidden, id, next))}`); then `DropdownMenuSeparator` and a `DropdownMenuItem` "Show default columns" (`className="min-h-10"`) that calls `setHidden([...OOH_DEFAULT_HIDDEN])`.
- `OohColumnsScope({ children })`: `<div data-testid="ooh-columns-scope" className={cn(OOH_HIDE_RULES, oohScopeClass(hidden))}>{children}</div>`.

- [ ] **Step 5: Wire it in**

`sites-table.tsx`: wrap the `<table>` (inside the scroll region) in `<OohColumnsScope>`.

`ooh-body.tsx`, `AllSites`: inside `<CardHeader>` add
`<CardAction><OohColumnsMenu labels={{ sl: "SL", photo: "Photo", division: "Division", brand: "Brand", size: "Size / format", vendor: "Vendor", business: "Business", status: "Status", period: "Period", cost: "Contract cost (BDT)", perMonth: "Per month", fy: \`FY ${view.fyShort} (BDT)\`, pin: "Map pin" }} /></CardAction>`
(import `CardAction` from `@/components/ui/card`).

- [ ] **Step 6: Static render test** (`ooh-body.test.tsx`)

Add: the sites card renders a `data-testid="ooh-columns"` trigger with text "Columns", and the `ooh-columns-scope` element's class contains `oc-hide-sl oc-hide-size oc-hide-vendor oc-hide-period oc-hide-perMonth` (the default, from the server snapshot) and not `oc-hide-status`. The table markup still has all 14 headings.

Run: `npx vitest run src/lib/pages/ooh-site-columns.test.ts "src/app/(modules)/ooh/"` then `npx tsc --noEmit` and `npx eslint "src/app/(modules)/ooh" src/lib/pages/ooh-site-columns.ts`.

- [ ] **Step 7: e2e** (`e2e/ooh-page.spec.ts`, new test at the end, using the file's existing page setup and helpers)

- At 1280 wide on `/ooh`: the visible column headings of the sites table are exactly Photo, Location, Division, Brand, Business, Status, Contract cost (BDT), FY YY-YY (BDT), Map pin (plus the admin's hidden Edit heading if signed in as admin: compare only headings with text).
- Open "Columns", untick "Brand": the Brand heading is hidden. Tick "Vendor": the Vendor heading shows. Close the menu (Escape), reload: Brand is still hidden and Vendor still shown.
- Open "Columns", click "Show default columns": the headings are the default set again.
- At the end, clear the key (`page.evaluate(() => localStorage.removeItem("aci-ooh-sites-columns"))`) so later tests see the default.
- Check other e2e specs that read cells in a now-hidden column with a visibility assertion (`toBeVisible`, clicks): SL, Size / format, Vendor, Period, Per month. `toHaveText` on a hidden cell still works; a click or `toBeVisible` does not. Fix any you find by asserting text instead, or by ticking the column on first.

Run: `npx playwright test e2e/ooh-page.spec.ts e2e/ooh-edit.spec.ts e2e/phase4-walk.spec.ts --reporter=line`. Expected: PASS.

- [ ] **Step 8: Commit**

```bash
git add src/lib/pages/ooh-site-columns.ts src/lib/pages/ooh-site-columns.test.ts "src/app/(modules)/ooh/" e2e/
git commit -m "feat(ooh): Columns button on the sites table, common columns shown by default"
```

---

## After the tasks (controller)

1. Live captioned test in a real Chrome window (not the Claude app) on the scratch store `viewer-qa`.
2. Final whole-branch review (`main..HEAD`, includes the site viewer), release checks, merge `--no-ff` into main, push main and the branch to `personal`.
