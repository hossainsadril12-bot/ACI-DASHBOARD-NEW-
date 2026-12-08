# Spacing and Alignment Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use subagent-driven-dev (recommended) or executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every card grid uses one gap, every header and filter control is 40 px tall and bottom-aligned, the page never jumps sideways, and phone filter rows stack cleanly.

**Architecture:**
- The rules live in shared pieces:
  - `CARD_GRID` in `src/components/data/stat-card.tsx`;
  - `FIELD`, `SELECT` and `SHOW` in `src/app/(modules)/atl/controls.tsx`;
  - the `PageHeader` actions row;
  - `SegmentedLinks` and `SegmentedButtons`, `DownloadMenu` and `FilterBar`.
- Pages that draw their own grid or form switch to those shared pieces.
- One Playwright spec guards the result in a real browser.

**Tech Stack:** Next.js 16 App Router, React 19, Tailwind 4, Vitest (`renderToStaticMarkup`), Playwright.

Spec: `docs/spine/specs/2026-12-08-spacing-alignment-design.md`

## Global Constraints

**Values (all exact):**
- Card grid gap: `gap-3 md:gap-6`, which is 12 px on phone and 24 px from 768 px up. A single-column card stack uses `gap-6`.
- Control height in header and filter rows: 40 px (`h-10`, or Button `size="lg"`).
- The page-header actions row aligns its items with `items-end`.
- `html` has `scrollbar-gutter: stable`.
- Below 640 px (`max-sm:`), labelled fields and their selects or inputs are full width. At `sm` and up they keep their natural width.

**Do not touch:**
- Colours, fonts, wording, test ids, chart internals, table columns.
- Buttons inside cards (Add row, Columns, chips in a card toolbar).
- Dialog forms.
- `old-*` pages.
- Never change a `data-testid` or an accessible name. Existing e2e specs find elements by them.

**Security:**
- No secrets in the diff (rule 1).
- Tests use only the e2e temp store and the e2e admin from `e2e/admin-credentials.ts`.
- Never touch `D:/media-mind-data` (rule 11).
- No route, upload, cookie or dependency changes in this plan.

**Process:**
- Do not commit `.env.local`, `.claude/launch.json` or any `.spine/` file.
- Commit trailer: `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Run unit tests with `npx vitest run <files>` from `aci-media-dashboard/`.
- Run types with `npx tsc --noEmit`.

---

### Task 1: Shared header and control pieces

**Files:**
- Modify: `src/app/globals.css` (the `html { … }` rule near line 136)
- Modify: `src/components/shell/page-header.tsx`
- Modify: `src/components/data/segmented.tsx:11`
- Modify: `src/components/shell/download-menu.tsx:81`
- Modify: `src/components/data/filter-bar.tsx:6-7` and the Apply `<Button>`
- Modify: `src/components/data/stat-card.tsx:39` (the dot) and `StatGrid`
- Test: `src/components/shell/page-header.test.tsx` (new), `src/components/data/segmented.test.tsx` (new), `src/components/data/filter-bar.test.tsx` (new), `src/components/data/stat-card.test.tsx` (add cases), `src/components/shell/download-menu.test.tsx` (add one case)

**Interfaces:**
- Produces:
  - `export const CARD_GRID = "gap-3 md:gap-6";` in `stat-card.tsx`. Task 2 uses it.
  - The `PageHeader` actions row carries `data-slot="page-actions"`. Task 4 uses it.
  - `StatGrid` renders `data-card-grid`. Task 4 uses it.

- [ ] **Step 1: Write the failing tests**

`src/components/shell/page-header.test.tsx`:
```tsx
import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { PageHeader } from "./page-header";

describe("PageHeader actions row", () => {
  it("is marked and bottom-aligned, so a labelled select lines up with the buttons beside it", () => {
    const html = renderToStaticMarkup(<PageHeader title="T"><button>A</button></PageHeader>);
    const cls = html.match(/<div data-slot="page-actions" class="([^"]*)"/)![1].split(" ");
    expect(cls).toContain("items-end");
    expect(cls).not.toContain("items-center");
  });
});
```

`src/components/data/segmented.test.tsx`:
```tsx
import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { SegmentedButtons, SegmentedLinks } from "./segmented";

describe("segmented controls", () => {
  it("are 40px tall, the header row height", () => {
    const links = renderToStaticMarkup(<SegmentedLinks label="L" value="a" items={[{ key: "a", label: "A", href: "/a" }]} />);
    const buttons = renderToStaticMarkup(<SegmentedButtons label="B" value="a" onChange={() => {}} items={[{ key: "a", label: "A" }]} />);
    for (const html of [links, buttons]) {
      expect(html).toMatch(/class="[^"]*\bh-10\b/);
      expect(html).not.toMatch(/\bh-9\b/);
    }
  });
});
```

`src/components/data/filter-bar.test.tsx`:
```tsx
import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { FilterBar } from "./filter-bar";

describe("FilterBar", () => {
  it("draws 40px pills and a 40px Apply button", () => {
    const html = renderToStaticMarkup(<FilterBar month="2026-12" brands={[{ id: 1, name: "B" }]} />);
    const labels = [...html.matchAll(/<label class="([^"]*)"/g)].map((m) => m[1].split(" "));
    expect(labels).toHaveLength(2);
    for (const cls of labels) expect(cls).toContain("h-10");
    const apply = html.match(/<button[^>]*class="([^"]*)"[^>]*>Apply<\/button>/)![1].split(" ");
    expect(apply).toContain("h-10");
  });
});
```

In `src/components/data/stat-card.test.tsx`, update the import line to `import { CARD_GRID, FigureValue, StatCard, StatGrid, UnitValue } from "./stat-card";` and append:
```tsx
describe("card grid", () => {
  it("is 12px on a phone and 24px from md, the same as the gap between sections", () => {
    expect(CARD_GRID).toBe("gap-3 md:gap-6");
    const html = renderToStaticMarkup(<StatGrid><span /></StatGrid>);
    expect(html).toMatch(/^<div data-card-grid="" class="[^"]*\bgap-3 md:gap-6\b/);
  });

  it("keeps the label dot 8px when a long label wraps", () => {
    const html = renderToStaticMarkup(<StatCard label="A very long label that wraps onto two lines" value="1" />);
    const dot = html.match(/<span class="([^"]*)" aria-hidden="true"><\/span>/)![1].split(" ");
    expect(dot).toEqual(expect.arrayContaining(["size-2", "shrink-0"]));
  });
});
```

In `src/components/shell/download-menu.test.tsx`, import `DownloadMenu` (add it to the existing import from `./download-menu`) and `renderToStaticMarkup` if not already imported, then append:
```tsx
describe("DownloadMenu trigger", () => {
  it("is 40px tall like the other header controls", () => {
    const html = renderToStaticMarkup(<DownloadMenu page="home" sources={[]} />);
    const cls = html.match(/data-testid="download-menu"[^>]*class="([^"]*)"|class="([^"]*)"[^>]*data-testid="download-menu"/)!;
    const classes = (cls[1] ?? cls[2]).split(" ");
    expect(classes).toContain("h-10");
    expect(classes).not.toContain("h-8");
  });
});
```
If `"home"` is not a valid `DownloadPageId`, use the first id listed in the `DownloadPageId` type in `src/server/download/sources.ts`.

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npx vitest run src/components/shell/page-header.test.tsx src/components/data/segmented.test.tsx src/components/data/filter-bar.test.tsx src/components/data/stat-card.test.tsx src/components/shell/download-menu.test.tsx`

Expected: the new cases FAIL. The causes are: no `data-slot`, `h-9`, no `CARD_GRID` export, no `shrink-0`, and `h-8`.

- [ ] **Step 3: Implement**

`src/app/globals.css`, inside the existing `html { … }` rule, add:
```css
    /* Keep room for the scrollbar on short pages too, so content never shifts sideways between pages. */
    scrollbar-gutter: stable;
```

`src/components/shell/page-header.tsx`, the actions row:
```tsx
      {children && <div data-slot="page-actions" className="flex min-w-0 max-w-full flex-wrap items-end gap-2">{children}</div>}
```

`src/components/data/segmented.tsx` line 11: change `flex h-9 items-center` to `flex h-10 items-center`.

`src/components/shell/business-filter-control.tsx` line 41-42: the `[&_button]:h-10` override and its comment become redundant. Keep the wrapper `div` with `max-w-full overflow-x-auto`. Remove `[&_button]:h-10` and delete the comment `// 40px touch targets: SegmentedButtons is 36px tall by default.`

`src/components/shell/download-menu.tsx` line 81: `buttonVariants({ variant: "outline", size: "lg" })`.

`src/components/data/filter-bar.tsx`:
```tsx
const field = "flex h-10 items-center gap-2 rounded-full border border-border bg-card pr-1 pl-3 text-sm text-muted-foreground shadow-xs focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/20";
const control = "h-9 border-0 bg-transparent pr-2 text-sm text-foreground outline-none";
```
and the Apply button: `<Button type="submit" variant="outline" size="lg">Apply</Button>`.

`src/components/data/stat-card.tsx`:
- The dot: `<span className={cn("size-2 shrink-0 rounded-[2px]", TONE[tone].dot)} aria-hidden />`
- Above `StatGrid`:
```tsx
/** The gap of every card grid: 12px on a phone (two cards still fit), 24px from md, the same as between sections. */
export const CARD_GRID = "gap-3 md:gap-6";

/** Up to 4 stats in a row (Miller's law). */
export function StatGrid({ children }: { children: ReactNode }) {
  return <div data-card-grid="" className={cn("grid grid-cols-2 xl:grid-cols-4", CARD_GRID)}>{children}</div>;
}
```
(`cn` is already imported in this file.)

- [ ] **Step 4: Run the tests to verify they pass**

Run: the same command as Step 2, then `npx tsc --noEmit`.

Expected: all pass, and tsc is clean.

- [ ] **Step 5: Commit**

```bash
git add src/app/globals.css src/components/shell/page-header.tsx src/components/shell/page-header.test.tsx src/components/data/segmented.tsx src/components/data/segmented.test.tsx src/components/shell/business-filter-control.tsx src/components/shell/download-menu.tsx src/components/shell/download-menu.test.tsx src/components/data/filter-bar.tsx src/components/data/filter-bar.test.tsx src/components/data/stat-card.tsx src/components/data/stat-card.test.tsx
git commit -m "fix(layout): 40px header controls, bottom-aligned actions, one card gap, stable scrollbar gutter"
```

---

### Task 2: Every card grid uses CARD_GRID

**Files:**
- Modify: `src/app/(modules)/billing/billing-parts.tsx:30` (`BillingCards`)
- Modify: `src/app/(modules)/atl/detail.tsx:67` (`Cards`)
- Modify: `src/app/(modules)/digital-performance/digital-page.tsx:14`
- Modify: `src/app/(modules)/influencer/influencer-page.tsx:93`
- Modify: `src/app/(modules)/ooh/ooh-body.tsx:34`
- Modify: `src/app/(modules)/data-entry/page.tsx:80`
- Modify: `src/components/data/page-skeleton.tsx:5`
- Test: `src/app/(modules)/billing/billing-parts.test.tsx` (new, or add to the existing file of that name if one exists)

**Interfaces:**
- Consumes: `CARD_GRID` from `@/components/data/stat-card` (Task 1).
- Produces: every multi-column card grid carries `data-card-grid=""`. Task 4 measures these.

- [ ] **Step 1: Write the failing test**

`src/app/(modules)/billing/billing-parts.test.tsx`:
```tsx
import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { BillingCards } from "./billing-parts";

describe("BillingCards", () => {
  it("uses the shared card gap, 12px on a phone and 24px from md", () => {
    const cards = [{ key: "billed", label: "Billed", text: "1" }, { key: "unbilled", label: "Unbilled", text: "2" }];
    const html = renderToStaticMarkup(<BillingCards prefix="bo" cards={cards as never} />);
    expect(html).toMatch(/^<div data-card-grid="" class="[^"]*\bgap-3 md:gap-6\b/);
    expect(html).not.toMatch(/md:gap-4/);
  });
});
```

- [ ] **Step 2: Run it to verify it fails**

Run: `npx vitest run "src/app/(modules)/billing/billing-parts.test.tsx"`

Expected: FAIL. There is no `data-card-grid` yet and the class is `md:gap-4`.

- [ ] **Step 3: Implement**

In each file below:
- Import `CARD_GRID` from `@/components/data/stat-card`. Merge it into an existing import from that module where there is one.
- Import `cn` from `@/lib/utils` if the file does not already have it.
- Replace the grid `div` as shown.

`billing-parts.tsx`:
```tsx
    <div data-card-grid="" className={cn("grid grid-cols-2", CARD_GRID, cards.length === 5 ? "lg:grid-cols-3 xl:grid-cols-5" : "xl:grid-cols-4")}>
```

`atl/detail.tsx` (`Cards`):
```tsx
    <div data-card-grid="" className={cn("grid grid-cols-2 lg:grid-cols-3 2xl:grid-cols-6", CARD_GRID)}>
```

`digital-performance/digital-page.tsx`, `influencer/influencer-page.tsx` and `ooh/ooh-body.tsx`:
```tsx
      <div data-card-grid="" className={cn("grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-5", CARD_GRID)}>
```

`data-entry/page.tsx` (a stack of upload cards, one column on a phone, so 24px at every width):
```tsx
      <div data-card-grid="" className="grid grid-cols-1 gap-6 md:grid-cols-2">
```

`components/data/page-skeleton.tsx` (the loading shape matches the real grid):
```tsx
      <div className={cn("grid grid-cols-2 xl:grid-cols-4", CARD_GRID)}>
```
Here `CARD_GRID` comes from `./stat-card` and `cn` from `@/lib/utils`. No `data-card-grid` here, because the skeleton is not a real grid.

Then run `grep -rn "md:gap-4" src/app src/components --include=*.tsx | grep -v test`. Any remaining hit on a card grid (a `grid` whose children are `StatCard` or `Card`) gets the same change. Leave grids inside dialogs and `old-*` pages alone, and list them in the report.

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npx vitest run "src/app/(modules)/billing" "src/app/(modules)/atl" "src/app/(modules)/digital-performance" "src/app/(modules)/influencer" "src/app/(modules)/ooh" "src/app/(modules)/data-entry" src/components/data`, then `npx tsc --noEmit`.

Expected: all pass, and tsc is clean.

- [ ] **Step 5: Commit**

```bash
git add "src/app/(modules)/billing/billing-parts.tsx" "src/app/(modules)/billing/billing-parts.test.tsx" "src/app/(modules)/atl/detail.tsx" "src/app/(modules)/digital-performance/digital-page.tsx" "src/app/(modules)/influencer/influencer-page.tsx" "src/app/(modules)/ooh/ooh-body.tsx" "src/app/(modules)/data-entry/page.tsx" src/components/data/page-skeleton.tsx
git commit -m "fix(layout): every card grid uses the shared 24px gap"
```

---

### Task 3: Phone filter rows stack cleanly

**Files:**
- Modify: `src/app/(modules)/atl/controls.tsx` (add `FIELD`, widen `SELECT` on phone)
- Modify: `src/app/(modules)/atl/detail.tsx` (local `Field` uses `FIELD`)
- Modify: `src/app/(modules)/atl/overview.tsx` (the Month label uses `FIELD`)
- Modify: `src/app/(modules)/billing/billing-controls.tsx` (`Field`, `BillingControls` form, `SearchForm`)
- Modify: `src/app/(modules)/digital-performance/controls.tsx` (`Field`, form)
- Modify: `src/app/(modules)/ooh/ooh-controls.tsx` (`FyPicker` form label)
- Test: `src/app/(modules)/billing/billing-controls.test.tsx` (new, or add to the existing file)

**Interfaces:**
- Consumes: nothing from Tasks 1 and 2.
- Produces: `export const FIELD` in `atl/controls.tsx`.

- [ ] **Step 1: Write the failing test**

`src/app/(modules)/billing/billing-controls.test.tsx`:
```tsx
import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { BillingControls, SearchForm } from "./billing-controls";
import { FIELD, SELECT } from "../atl/controls";

describe("billing filter rows on a phone", () => {
  it("give each labelled select the full width below sm and let the form's buttons join the header row", () => {
    const html = renderToStaticMarkup(
      <BillingControls path="/billing/overview" fy={2026 as never} fyOptions={[{ value: "2026", label: "FY 2026-27" }]} />,
    );
    expect(FIELD.split(" ")).toEqual(expect.arrayContaining(["max-sm:w-full"]));
    expect(SELECT.split(" ")).toEqual(expect.arrayContaining(["max-sm:w-full"]));
    const form = html.match(/^<form[^>]*class="([^"]*)"/)![1].split(" ");
    expect(form).toContain("max-sm:contents");
    expect(html).toContain(`<label class="${FIELD}">`);
  });

  it("gives the search box the full width below sm", () => {
    const html = renderToStaticMarkup(<SearchForm path="/billing/sheet" id="q" q="" placeholder="p" keep={[]} />);
    const input = html.match(/<input id="q"[^>]*class="([^"]*)"/)![1].split(" ");
    expect(input).toEqual(expect.arrayContaining(["max-sm:w-full", "sm:w-72"]));
  });
});
```
If `FyChoice` is not a number, pass a value of the right type from `src/lib/pages/billing-params.ts`, using the first option's value.

- [ ] **Step 2: Run it to verify it fails**

Run: `npx vitest run "src/app/(modules)/billing/billing-controls.test.tsx"`

Expected: FAIL. `FIELD` is not exported yet.

- [ ] **Step 3: Implement**

`src/app/(modules)/atl/controls.tsx`:
- Add `max-sm:w-full` to the front of `SELECT`'s class list.
- Add:
```tsx
/** A labelled filter field: label above its control. Full width on a phone (below sm), its own width from sm. */
export const FIELD = "flex min-w-0 max-w-full flex-col gap-1 text-xs font-medium text-gray-600 max-sm:w-full dark:text-muted-foreground";
```

In `billing-controls.tsx`, `digital-performance/controls.tsx` and `atl/detail.tsx`, the local `Field` becomes:
```tsx
function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className={FIELD}>{label}{children}</label>;
}
```
Import `FIELD` alongside the existing `SELECT` and `SHOW` import.

`atl/overview.tsx`: the Month `<label className="flex flex-col gap-1 …">` becomes `<label className={FIELD}>`.

`ooh/ooh-controls.tsx` (`FyPicker` form): the `<label className="flex min-w-0 flex-col gap-1 …">` becomes `<label className={FIELD}>`. Its form also gets `flex-wrap`.

The forms that sit directly in the `PageHeader` actions row are `BillingControls` and `DigitalControls`. Add `max-sm:contents` to their form class. On a phone, their fields and Show button then flow in the header row, so Show sits beside Download. The class lists become:
```tsx
className="flex min-w-0 max-w-full flex-wrap items-end gap-2 max-sm:contents"
```

`SearchForm` input: replace `"w-72 font-normal"` with `"font-normal sm:w-72"`. `SELECT` already brings `max-sm:w-full`. The search label wrapper `div` gets `max-sm:w-full` too.

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npx vitest run "src/app/(modules)/billing" "src/app/(modules)/atl" "src/app/(modules)/digital-performance" "src/app/(modules)/ooh"`, then `npx tsc --noEmit`.

Expected: all pass, and tsc is clean.

- [ ] **Step 5: Commit**

```bash
git add "src/app/(modules)/atl/controls.tsx" "src/app/(modules)/atl/detail.tsx" "src/app/(modules)/atl/overview.tsx" "src/app/(modules)/billing/billing-controls.tsx" "src/app/(modules)/billing/billing-controls.test.tsx" "src/app/(modules)/digital-performance/controls.tsx" "src/app/(modules)/ooh/ooh-controls.tsx"
git commit -m "fix(layout): phone filter rows, full-width fields with Show beside Download"
```

---

### Task 4: Playwright layout guard

**Files:**
- Create: `e2e/layout-alignment.spec.ts` (runs in the existing `chromium` project, with no config change)

**Interfaces:**
- Consumes: `data-slot="page-actions"` (Task 1) and `data-card-grid` (Tasks 1 and 2).

- [ ] **Step 1: Write the spec**

```ts
import { expect, test, type Page } from "@playwright/test";

// Guards the spacing and alignment rules (docs/spine/specs/2026-12-08-spacing-alignment-design.md) on every page.
const PAGES = [
  "/", "/atl", "/digital-performance", "/ooh", "/influencer", "/calendar", "/fy-spend",
  "/channel/electronic", "/channel/digital", "/channel/press-radio",
  "/billing/overview", "/billing/vendors", "/billing/sheet", "/billing/ooh",
  "/data-entry", "/businesses", "/competitors", "/settings",
];

/** Header-row controls: visible buttons, selects, inputs and links in the page-actions row, with their boxes. */
async function headerControls(page: Page) {
  return page.locator('[data-slot="page-actions"]').evaluateAll((rows) =>
    rows.flatMap((row) =>
      [...row.querySelectorAll<HTMLElement>("button, select, input:not([type=hidden]), a")]
        .filter((el) => el.offsetParent !== null && !el.closest("[role=menu]"))
        // A segmented group's items are measured, not the group; a control inside another measured control is skipped.
        .filter((el) => !el.parentElement?.closest("button, a"))
        .map((el) => {
          const r = el.getBoundingClientRect();
          return { name: (el.getAttribute("aria-label") ?? el.textContent ?? "").trim().slice(0, 30), top: r.top, bottom: r.bottom, height: r.height };
        }),
    ),
  );
}

test.describe("layout at 1280 x 800", () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  for (const path of PAGES) {
    test(`${path}: header controls are 40px and bottom-aligned; card grids use 24px`, async ({ page }) => {
      await page.goto(path);
      await page.waitForLoadState("networkidle");

      expect(await page.evaluate(() => getComputedStyle(document.documentElement).scrollbarGutter)).toBe("stable");

      const controls = await headerControls(page);
      for (const c of controls) expect(Math.abs(c.height - 40), `${path} "${c.name}" is ${c.height}px tall`).toBeLessThanOrEqual(1);
      // Controls that share a line (overlapping vertically) end on the same bottom edge.
      for (const a of controls) {
        for (const b of controls) {
          if (a.top < b.bottom && b.top < a.bottom) {
            expect(Math.abs(a.bottom - b.bottom), `${path} "${a.name}" vs "${b.name}"`).toBeLessThanOrEqual(1);
          }
        }
      }

      const gaps = await page.locator("[data-card-grid]").evaluateAll((grids) =>
        grids.map((g) => ({ col: getComputedStyle(g).columnGap, row: getComputedStyle(g).rowGap })),
      );
      for (const g of gaps) expect(g).toEqual({ col: "24px", row: "24px" });
    });
  }
});

test.describe("layout at 375 x 812", () => {
  test.use({ viewport: { width: 375, height: 812 } });

  for (const path of PAGES) {
    test(`${path}: no sideways scroll; labelled header fields are full width`, async ({ page }) => {
      await page.goto(path);
      await page.waitForLoadState("networkidle");

      const { scroll, client } = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, client: document.documentElement.clientWidth }));
      expect(scroll, `${path} scrolls sideways`).toBeLessThanOrEqual(client);

      const fields = await page.locator('[data-slot="page-actions"] label:has(select)').evaluateAll((labels) =>
        labels.filter((l) => (l as HTMLElement).offsetParent !== null).map((l) => {
          const actions = l.closest('[data-slot="page-actions"]')!.getBoundingClientRect();
          return { label: l.getBoundingClientRect().width, row: actions.width };
        }),
      );
      for (const f of fields) expect(Math.abs(f.label - f.row)).toBeLessThanOrEqual(1);

      const gaps = await page.locator("[data-card-grid]").evaluateAll((grids) =>
        grids.filter((g) => getComputedStyle(g).gridTemplateColumns.split(" ").length > 1).map((g) => getComputedStyle(g).columnGap),
      );
      for (const g of gaps) expect(g).toBe("12px");
    });
  }
});
```

- [ ] **Step 2: Run it**

Run: `npx playwright test e2e/layout-alignment.spec.ts --project=chromium`. This also runs its setup projects.

Expected: PASS. If a page shows a header control that is not 40 px, or a row that is not bottom-aligned, fix the component behind it. The fix must not change test ids or accessible names, and must keep to the Global Constraints. Then re-run. Report each such extra fix with its file and line.

- [ ] **Step 3: Run the full unit suite and the existing e2e specs touched by these components**

Run: `npx vitest run`, then `npx playwright test e2e/billing-pages.spec.ts e2e/digital-performance.spec.ts e2e/competitors.spec.ts e2e/downloads.spec.ts e2e/phase3-business-filter.spec.ts --project=chromium`.

Expected: all pass.

- [ ] **Step 4: Commit**

```bash
git add e2e/layout-alignment.spec.ts
git commit -m "test(e2e): layout guard, 40px aligned header controls, 24px card gaps, no sideways scroll"
```
