# Design-system dropdowns and table search — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use subagent-driven-dev (recommended) or executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every dropdown uses the design-system Select (styled list included), and every table with more than 8 rows has a design-system search field.

**Architecture:** One new seam, `FormSelect` (`src/components/ui/form-select.tsx`), wraps the existing base-ui `select.tsx` parts. Every native `<select>` is swapped for it. Table search lives inside the shared `Table` (`src/components/ui/table.tsx`, already a client component). Its filter logic is a pure module (`src/components/ui/table-search.ts`), so all tables get it in one place, with an opt-out prop.

**Tech Stack:** Next.js 16 App Router, React 19, Tailwind 4 tokens, `@base-ui/react` 1.9.0 Select, lucide-react, Vitest, Playwright.

Spec: `docs/spine/specs/2026-12-09-dropdowns-table-search-design.md`

## Global Constraints

- Design tokens only: `border-input`, `bg-card`, `ring-ring/20`, `focus-visible:border-ring`, `MENU_POPUP`, `text-muted-foreground`. No raw hex except the placeholder colour already used by `Input` (`placeholder:text-[#5F7084]`). No `border-gray-300`.
- Field height is `h-10` by default. Dense editor rows use `size="sm"` (`h-8`).
- The search toolbar shows only when the body has more than 8 rows (`> 8`). With 8 or fewer, there is no toolbar.
- Forms must submit exactly the same names and values as before. Server code does not change.
- No new dependencies. No `any`. Keep the existing `as ElementType` style casts only where they already exist.
- Never touch `D:/media-mind-data`. Playwright runs on port 3100 with a temp store, one spec file at a time, and never on port 3005 or 3007. Use a scratchpad copy of the project if port 3007's `next dev` blocks a second dev server in the same folder, and delete the copy afterwards.
- Do not commit `.env.local`, `src/.spine/` or `.claude/launch.json`.
- Commit trailer: `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Security: client-only UI, so no routes, SQL or auth are touched. No secrets in the diff.

---

### Task 1: FormSelect and the e2e pick helper

**Files:**
- Create: `src/components/ui/form-select.tsx`
- Create: `src/components/ui/form-select.test.tsx`
- Modify: `e2e/helpers.ts` (add `pickOption`)

**Interfaces — Produces:**

```tsx
export type FormSelectOption = { value: string; label: React.ReactNode; disabled?: boolean };
export type FormSelectGroup = { label: string; options: FormSelectOption[] };
export type FormSelectProps = {
  name?: string;
  options?: FormSelectOption[];      // flat list
  groups?: FormSelectGroup[];        // grouped list (exactly one of options/groups)
  defaultValue?: string;
  value?: string;
  onValueChange?: (value: string) => void;
  submitOnChange?: boolean;          // requestSubmit() on the owning form after change
  placeholder?: string;
  size?: "default" | "sm";          // h-10 | h-8
  id?: string;
  "aria-label"?: string;
  disabled?: boolean;
  required?: boolean;
  form?: string;
  className?: string;                // applied to the trigger (width etc.)
};
export function FormSelect(props: FormSelectProps): React.JSX.Element;

// e2e/helpers.ts
export async function pickOption(page: Page, name: string | RegExp, option: string | RegExp): Promise<void>;
// clicks getByRole("combobox", { name }), then getByRole("option", { name: option }); waits for the listbox to close
```

- [ ] **Step 1: Write failing tests** in `form-select.test.tsx`:
  - The trigger has `h-10 rounded-lg border-input bg-card focus-visible:border-ring` and no `border-gray-300`. `size="sm"` gives `h-8`.
  - With `name="cat"` and `defaultValue="b"`, the static markup contains a hidden input `name="cat"` with value `b`. Check base-ui 1.9.0's real output first, and assert what it really renders.
  - The selected label shows in the trigger (`SelectValue` must render the option label, not the raw value). Pass base-ui an `items` map so the label resolves on the server.
  - In jsdom, opening and clicking an option with `submitOnChange` calls `form.requestSubmit` once.
- [ ] **Step 2:** Run `npx vitest run src/components/ui/form-select.test.tsx`. It should fail because the module is missing.
- [ ] **Step 3:** Implement `FormSelect` with `Select`, `SelectTrigger`, `SelectValue`, `SelectContent`, `SelectGroup`, `SelectLabel` and `SelectItem` from `./select`. `SelectContent` uses `alignItemWithTrigger={false}` so the list opens below the field like the other menus. Add `pickOption` to `e2e/helpers.ts`.
- [ ] **Step 4:** Run the tests and `npx tsc --noEmit`. Both should pass.
- [ ] **Step 5:** Commit: `feat(ui): FormSelect — design-system dropdown for forms`.

### Task 2: Swap the dropdowns on report and filter pages

**Files (modify, together with each one's unit test and any e2e spec that used `selectOption` on these controls):**
- `src/app/(modules)/atl/detail.tsx`, `atl/overview.tsx`, `atl/controls.tsx` (the `SELECT` constant is still used by text/search inputs; keep it for those)
- `src/app/(modules)/billing/billing-controls.tsx`, `billing/bills-table.tsx`, `billing/page.tsx`
- `src/app/(modules)/businesses/[slug]/page.tsx`
- `src/app/(modules)/competitors/ad-log.tsx`, `competitors/media-entries.tsx`
- `src/app/(modules)/digital/digital-entries.tsx`
- `src/app/(modules)/digital-performance/controls.tsx`
- `src/app/(modules)/ooh/ooh-controls.tsx`
- `src/app/(modules)/performance/performance-results.tsx`
- `src/app/(modules)/spend/spend-entries.tsx`
- `src/app/(modules)/uploads/page.tsx`
- `src/app/(modules)/old-settings/page.tsx`
- `src/components/data/filter-bar.tsx` (its auto-submit on change becomes `submitOnChange`; drop the `tagName === "SELECT"` branch)

**Interfaces — Consumes:** `FormSelect`, `pickOption` from Task 1.

- [ ] **Step 1:** Update the unit tests of these files first so they expect the combobox trigger (`data-slot="select-trigger"`) and the hidden input name and value instead of `<select>`. Run them and see them fail.
- [ ] **Step 2:** Replace each `<select>` with `<FormSelect>`, keeping the same `name`, default or value, label link (`id`/`aria-label`) and width classes. Optgroups become `groups`.
- [ ] **Step 3:** Change every e2e `selectOption` on these controls to `pickOption`.
- [ ] **Step 4:** Run vitest for the touched folders, `npx tsc --noEmit`, `npx eslint src` (0 errors), and each touched e2e spec, one at a time. All should pass.
- [ ] **Step 5:** Run `grep -rn "<select" <these files>`. It should find nothing. Commit: `feat(ui): report and filter dropdowns use the design system`.

### Task 3: Swap the dropdowns in edit forms and dialogs

**Files (modify, together with their tests and e2e specs):**
- `src/app/(modules)/data-entry/add-brand-dialog.tsx`, `bill-dialog.tsx`, `billboard-editor.tsx`, `file-controls.tsx`, `fy-editor.tsx`
- `src/app/(modules)/plan/budget-panel.tsx`, `plan/campaign-dialog.tsx`
- `src/app/(modules)/ooh/admin/brand-picks.tsx`

Same steps as Task 2. Controlled selects (`value` + `onChange`) become `value` + `onValueChange`. Dense table-row editors use `size="sm"`. Delete the local `SELECT` constants that are no longer used. The popup must work inside `Dialog`: it portals and its z-index sits above the dialog, so check that it opens and picks inside the bill dialog in e2e. Finish with `grep -rn "<select" src --include=*.tsx | grep -v test`, which must find nothing. Commit: `feat(ui): edit-form dropdowns use the design system`.

### Task 4: Search built into Table

**Files:**
- Create: `src/components/ui/table-search.ts` (pure)
- Create: `src/components/ui/table-search.test.ts`
- Modify: `src/components/ui/table.tsx`, `src/components/ui/tabs-table.test.tsx` (if it asserts the Table markup)
- Modify (opt-outs): `src/app/(modules)/calendar/gantt.tsx`, `billing/bills-table.tsx`, plus any table whose body ends in a totals row (add `search={false}` and a one-line reason)
- Modify (raw `<table>` to `Table`, only where the table can hold more than 8 rows): look in `billing/billing-parts.tsx`, `competitors/youtube-snapshot.tsx`, `digital-performance/ad-table.tsx`, `home-body.tsx`, `home-ooh.tsx`, `influencer/influencer-page.tsx`, `ooh/admin/paste-dialog.tsx`, `ooh/division-table.tsx`, `ooh/ooh-body.tsx`, `ooh/sites-table.tsx` and `performance/performance-results.tsx`. Keep their classes.

**Interfaces — Produces:**

```ts
// table-search.ts
export const SEARCH_MIN_ROWS = 8; // toolbar shows when rows > SEARCH_MIN_ROWS
export function normalise(text: string): string;               // lower case, accents stripped, spaces collapsed
export function rowMatches(rowText: string, query: string): boolean; // every word in query is in rowText
// table.tsx
function Table(props: React.ComponentProps<"table"> & { search?: boolean; searchLabel?: string }): React.JSX.Element;
```

- [ ] **Step 1:** Write failing tests:
  - `rowMatches("Savlon Soap · Oct'26", "savlon oct")` is true.
  - `rowMatches("Café", "cafe")` is true.
  - `rowMatches("Savlon", "lux")` is false.
  - An empty query matches.
  - A Table with 9 body rows renders a `type="search"` field with `aria-label="Search table"`. With 8 rows it renders none. With `search={false}` and 20 rows it renders none.
  - In jsdom, typing "lux" hides the rows that do not match, shows the "No rows match" row when none match, and clearing brings every row back.
- [ ] **Step 2:** Run the tests and see them fail.
- [ ] **Step 3:** Implement.
  - Count rows on the server by walking `children` for the element whose type is `TableBody` and counting its children with `React.Children`, so the toolbar is in the first HTML. Fall back to a DOM count after mount.
  - Filter by setting `hidden` on `tbody > tr` through a ref. Include the values of inputs and selects in each row's text. A `MutationObserver` re-applies the filter when rows change.
  - The toolbar is `flex justify-end pb-3`. The field is design-system `Input`-styled, `h-10 w-full sm:w-64`, with a `Search` icon at the left (`pl-9`) and an `X` clear button (`aria-label="Clear search"`) while it holds text.
  - Add the `aria-live="polite"` sr-only "Showing N of M rows".
- [ ] **Step 4:** Run vitest (ui, plus the folders touched), tsc and eslint. All should pass.
- [ ] **Step 5:** Commit: `feat(ui): search field on every long table`.

### Task 5: End-to-end proof

**Files:** Create `e2e/table-search.spec.ts`.

- [ ] /atl detail: `pickOption` on the "Focus brand" dropdown. First check the listbox is visible and that its computed `box-shadow` is not `none`. Pick a different brand, press Show, and check that the `focus=` URL parameter changed.
- [ ] A page with a table of more than 8 rows in the seeded temp store (choose one, for example OOH sites or Channel). Type a word from one row: only matching rows stay visible. Type nonsense: "No rows match" shows. Clear it with ×: every row is back.
- [ ] A short table (8 rows or fewer, for example Spend by business on Home) has no search field.
- [ ] Run it on port 3100, then re-run `phase3-shell`, `dark-mode` and `atl` specs one at a time. All should pass. Commit: `test(e2e): design dropdowns and table search`.
