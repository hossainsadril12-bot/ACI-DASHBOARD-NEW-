# Mobile Makeover Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use subagent-driven-dev to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** On phones (under 640 px), make every control thumb-sized, fit the breadcrumb, fill fields to the width, and show every table as stacked cards, while tablets and computers stay unchanged.

**Architecture:** The table work happens in the shared table, so no page draws its own card list.
- Phone-only Tailwind variants (`max-sm:`) go on the shared UI parts.
- The shared client `Table` (`src/components/ui/table-root.tsx`) labels body cells from the header and marks the cells after the key fields.
- The server-safe `TableRow` (`src/components/ui/table-parts.tsx`) carries a CSS-only Show all control.
- One CSS block in `src/app/globals.css` turns rows into cards under 640 px.

**Tech Stack:**
- Next.js 16 (read `node_modules/next/dist/docs/` before any Next API use)
- React 19
- Tailwind v4
- base-ui
- vitest
- Playwright

Spec: `docs/spine/specs/2026-12-12-mobile-makeover-design.md`.

## Global Constraints

- **Phone means under 640 px.** Use `max-sm:` variants and `@media (width < 40rem)`. Nothing may change at 640 px or above: the existing desktop and tablet tests must stay green.
- **Phone sizes:**
  - Touch targets are at least 44 px tall (`max-sm:min-h-11` / `max-sm:h-11`).
  - Text is at least 12 px.
- **Unchanged:** numbers, routes, labels, sidebar contents, download files and charts.
- **No new dependencies.**
- **Both themes:** light and dark both work. Use existing tokens (`bg-card`, `border-border`, `text-muted-foreground`), never raw hex.
- **Copy:** no em dashes.
- **Labels:** every visible label comes from the column header text, never invented.
- **Taste skill:** every UI task loads design-taste-frontend (owner's rule). Only its mobile, touch-size and contrast rules apply to this dashboard.
- **Tests:**
  - Playwright runs on port 3100 with the temp store, never 3005, 3007, 3008 or 3200.
  - Never touch `D:/media-mind-data`.
  - Include `e2e/auth.setup.ts` when the test signs in.
- **Commits:** by explicit path, with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Never commit `.claude/`, `.spine/`, `src/.spine/` or `.env.local`.
- **Security:** no route, auth, SQL, upload or cookie changes. Client-only presentation, so the section 2 checklist items are N/A, and no guards need mutation proofs.

---

### Task 1: Phone-sized controls, breadcrumb, fields, and the stale layout test

**Files:**
- Modify:
  - `src/components/ui/button.tsx` (sizes)
  - `src/components/ui/input.tsx`
  - `src/components/ui/form-select.tsx`
  - `src/components/ui/select.tsx`
  - `src/components/ui/tabs.tsx`
  - any segmented control under `src/components/ui/`
  - `src/components/shell/top-bar.tsx` (breadcrumb)
  - the 2.1 ATL component that renders the 11 px labels (`grep -rn "text-\[11px\]\|text-\[0.6875rem\]" src/app/(modules)/atl`)
  - page headers where search or labelled fields are not full width on a phone (billing sheet, vendors, overview, OOH bills: `src/app/(modules)/billing/**`)
  - `src/components/shell/page-header.tsx` if the actions row needs `max-sm:` rules
- Modify: `e2e/layout-alignment.spec.ts`. It measures `label:has(select)`, but header fields are now `FormSelect`, so it must measure the label that wraps the `FormSelect` trigger, `[data-slot="page-actions"] label:has([data-slot="select-trigger"])`. Confirm the real slot name in form-select.tsx.
- Test: `src/components/ui/button.test.ts` and the other existing unit tests, extended with class assertions.

**Interfaces:**
- Produces: no new exports.
- Rule: every interactive size class gets a phone floor. For example, button `default` becomes `"h-9 max-sm:h-11 ..."` and `sm` becomes `"h-8 max-sm:h-11 ..."`. `xs` and the icon sizes become `max-sm:size-11` or `max-sm:h-11`, unless they sit inside a larger touch target. Document any exception in a comment.

- [ ] **Step 1:** Write failing unit tests. Each Button size includes a `max-sm:h-11` (or `max-sm:size-11`) class. Input has `max-sm:h-11`. The FormSelect trigger has `max-sm:h-11` for both sizes. TabsList and TabsTrigger reach 44 px on a phone.
- [ ] **Step 2:** Run `npx vitest run src/components/ui`. Expected: FAIL.
- [ ] **Step 3:** Add the `max-sm:` classes.
- [ ] **Step 4:** Breadcrumb. On a phone, hide the root "ACI Media" crumb and its separator. The `CurrentPageCrumb` shows the full page name in one line, with no truncation below 640 px; it may wrap or shrink to `text-sm`, but never shows "…". Give the crumb link `max-sm:min-h-11 max-sm:inline-flex max-sm:items-center` wherever it is a link.
- [ ] **Step 5:** 2.1 ATL labels go from 11 px to 12 px (`text-xs`) on all sizes. 12 px is the floor everywhere, so desktop also moves up 1 px; this is approved.
- [ ] **Step 6:** Full-width fields on a phone. In every page header and toolbar with a search box or labelled field, the field is `max-sm:w-full`. Its submit button sits on its own full-width row (`max-sm:w-full`), or shares a row in equal halves with a sibling. Start with billing sheet, vendors, overview and OOH bills, then grep for other `Input` with a fixed `w-` in `src/app`.
- [ ] **Step 7:** Fix `e2e/layout-alignment.spec.ts` selectors (above). Run `npx playwright test e2e/layout-alignment.spec.ts --project=chromium`. If a check still fails on a real layout problem, fix the layout and not the test, and say which in the report.
- [ ] **Step 8:** Run `npx vitest run`, `npx tsc --noEmit` and `npx eslint src e2e`. Run `npx playwright test e2e/layout-alignment.spec.ts e2e/table-search.spec.ts --project=chromium`. All pass. table-search guards desktop tables.
- [ ] **Step 9:** Commit: `feat(mobile): thumb-sized controls, short breadcrumb and full-width fields on phones; layout test measures FormSelect`.

### Task 2: The table card engine

**Files:**
- Create: `src/components/ui/table-phone.ts` (pure helpers) and `src/components/ui/table-phone.test.ts`.
- Modify:
  - `src/components/ui/table-root.tsx` (the `phone` prop, the labelling effect)
  - `src/components/ui/table-parts.tsx` (`TableRow` Show all cell, `TableCell` passthrough)
  - `src/app/globals.css` (the card CSS)
- Test: `src/components/ui/table-root.test.tsx` (extend), `table-phone.test.ts`.

**Interfaces (Produces, exact):**
```ts
// src/components/ui/table-phone.ts
export type PhoneKeys = number[] | "all";            // column indexes (0 = first column) shown on the card face
export type PhoneOptions = { keys?: PhoneKeys };     // default keys: [1,2,3,4,5]
/** Header text per column index for the LAST header row, expanding colSpan. Two-row headers prefix the group
 *  label: "Oct'26 · Spend". Empty header text → "" (the cell then shows its value with no label). */
export function headerLabels(thead: HTMLTableSectionElement | null): string[];
/** For one body row: which cells are the title (index 0), key (in keys), or more (the rest). Respects colSpan. */
export function cellRoles(row: HTMLTableRowElement, keys: PhoneKeys): ("title" | "key" | "more")[];
/** Writes data-label, data-phone-role="title|key|more" on each body cell and data-phone-more="true" on the row
 *  when it has any "more" cell. Idempotent. Skips the "No rows match" body. */
export function labelTable(table: HTMLTableElement, keys: PhoneKeys): void;
```
```ts
// table-root.tsx: new optional prop on Table
phone?: PhoneOptions   // { keys: "all" } for edit tables; omitted = default keys
```
- The `Table` runs `labelTable` in a layout effect after mount. A `MutationObserver` (childList + subtree on the table) re-runs it when rows change, from search, Show all rows, Columns or edits. It disconnects on unmount, and runs only when `matchMedia("(width < 40rem)")` matches or changes. It also writes `data-phone-table` on the `<table>`.
- `TableRow` appends one cell, the client component `PhoneMoreCell` (`phone-more-client.tsx`): `<td data-slot="phone-more"><label><input type="checkbox" />Show all</label></td>`, with no classes (its look is one block of rules in globals.css keyed on `[data-slot="phone-more"]`, about 80 bytes a row). The label is the 44 px button face; the checkbox is visually hidden and focusable. The words are real text that name the checkbox: "Show all", and "Show less" once checked (the checkbox's change sets the state; on mount it reads the checkbox, so a form restore before hydration keeps words and state in step). Checking it shows the "more" fields through CSS `:has()`. The cell is hidden on every size by an unlayered rule; the card CSS shows it only in a phone card that has `data-phone-more`. `TableRow` can't know it is in `thead`, so the cell also ends header rows, hidden there; header cells carry `scope="col"` so the td after them never makes the last one a row header. The table search, `columnCount` and the label effect never count it, and the phone and search observers ignore changes inside it. The 5.3 sheet's plain lines use `PhoneMoreCellOnPhone`, which draws the same cell on the client and only on a phone, to stay inside the sheet's markup budget.

**Card CSS (globals.css), the contract:**
```css
@media (width < 40rem) {
  table[data-phone-table] thead { position:absolute; width:1px; height:1px; overflow:hidden; clip:rect(0 0 0 0); }
  table[data-phone-table], table[data-phone-table] tbody { display:block; }
  table[data-phone-table] tbody > tr { display:grid; grid-template-columns:1fr 1fr; gap:.5rem 1rem;
    padding:1rem; margin-bottom:.75rem; border:1px solid var(--border); border-radius:.75rem; background:var(--card); }
  table[data-phone-table] td { display:block; padding:0; border:0; text-align:left; min-width:0; }
  table[data-phone-table] td[data-phone-role="title"] { grid-column:1 / -1; font-weight:600; font-size:1rem; }
  table[data-phone-table] td[data-label]:not([data-phone-role="title"])::before { content:attr(data-label);
    display:block; font-size:.75rem; color:var(--muted-foreground); }
  table[data-phone-table] td[data-phone-role="more"] { display:none; }
  table[data-phone-table] tr:has([data-slot="phone-more"] input:checked) td[data-phone-role="more"] { display:block; }
  table[data-phone-table] tr[data-phone-more] > td[data-slot="phone-more"] { display:block; grid-column:1 / -1; }
  table[data-phone-table] tr[data-total-row] { font-weight:700; }
  /* sticky columns, row-glide highlight and fixed widths are switched off inside phone cards */
}
```
- The Show all control is a 44 px tall full-width button style. "Show less" shows when checked, "Show all" when not, via `peer-checked:`.
- `tfoot` total rows render as the last card the same way. tfoot gets `display:block`; its `tr` gets the card style.
- A table wider than its content keeps no horizontal scroll on a phone. The scroll box's `overflow-x` stays but has nothing to scroll.

- [ ] **Step 1:** Write `table-phone.test.ts`, failing, with jsdom tables:
  - a one-row header becomes labels;
  - a colSpan header expands;
  - a two-row header becomes "Group · Leaf";
  - `cellRoles` with default keys on an 8-column row gives title, then key×5, then more×2;
  - `keys: "all"` gives no "more";
  - `keys: [2,4]` picks those;
  - `labelTable` is idempotent and skips the `table-search-empty` body;
  - a row with no more cells gets no `data-phone-more`.
- [ ] **Step 2:** Run `npx vitest run src/components/ui/table-phone.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Implement `table-phone.ts`.
- [ ] **Step 4:** Wire `Table`: the `phone` prop, the layout effect, `matchMedia`, `MutationObserver` and cleanup. Wire `TableRow`'s phone-more cell. Make sure the existing row counting (`rowsIn`, `bodyRowCount`), the search column count (`columnCount`) and the gliding highlight ignore `[data-slot="phone-more"]`. Update `table-search.ts` if it counts cells.
- [ ] **Step 5:** Extend `table-root.test.tsx`:
  - with `matchMedia` mocked to phone, body cells get `data-label` and roles, and rerendering new rows relabels them;
  - with `matchMedia` at desktop, the attributes are absent;
  - the phone-more cell never changes the visible column count or the search toolbar's count.
- [ ] **Step 6:** Add the CSS.
- [ ] **Step 7:** Check the result in the browser at 375 px: start the `p5-walk` launch config (port 3008, scratch store; read-only pages, no sign-in needed) and look at /billing/vendors and /fy-spend. Then:
  - run `npx vitest run`, `npx tsc --noEmit` and `npx eslint src`;
  - run `npx playwright test e2e/table-search.spec.ts e2e/page-motion.spec.ts --project=chromium` (desktop guard).
- [ ] **Step 8:** Commit: `feat(mobile): tables turn into labelled cards on phones with Show all`.

### Task 3: Every list table on the engine, key fields chosen

**Files (each `Table` gets a `phone={{ keys: [...] }}` with the most useful ~5 columns, chosen from the header text; write the choice as a one-line comment):**
- billing:
  - `billing/bills-table.tsx`
  - `billing/ooh/ooh-body.tsx`
  - `billing/overview/overview-body.tsx`
  - `billing/vendors/vendor-body.tsx`
  - `billing/sheet/sheet-body.tsx`: move its 2 plain `<tr>` to `TableRow`. Keys: vendor, brand, month, PO amount, unbilled.
- `ooh/sites-table.tsx`, `ooh/ooh-body.tsx`
- `ooh/division-table.tsx`, `home-ooh.tsx`: move onto `Table` and its parts if not on them.
- `influencer/influencer-page.tsx`, `digital-performance/ad-table.tsx`, `digital/digital-entries.tsx`
- `data-entry/history-table.tsx`, `components/data/upload-panel.tsx` (if it renders on /data-entry)
- `businesses/page.tsx`, `businesses/[slug]/page.tsx`. Here also make the brand chips/links `max-sm:min-h-11 max-sm:inline-flex max-sm:items-center`.
- competitors: `competitors/page.tsx`, `ad-log.tsx`, `media-entries.tsx`, `sources-table.tsx` and `youtube-snapshot.tsx` (move its plain `<tr>` to `TableRow`)
- Not in scope (old pages, out of the menu, see the spec): `/plan`, `/spend`, `/billing` (old), `/digital`, `/performance`, `/uploads`. Leave their tables untouched; they keep the default keys from the engine.
- `home-body.tsx`
- `ooh/admin/paste-dialog.tsx`: a preview inside a dialog. Use `phone={{ keys: "all" }}` if it is short, and keep its 4 plain rows as `TableRow`.

**Interfaces:** Consumes `Table`'s `phone` prop and `TableRow` from Task 2.

- [ ] **Step 1:** For each file, add a unit test (or extend its test) asserting the chosen `phone.keys` are passed. Where the component has no test file, one test per folder that renders it with fixture data is enough.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Set the keys, and move the plain or non-shared tables onto the shared parts. Their desktop look must not change: compare with a desktop screenshot before and after in the `p5-walk` server at 1280 px.
- [ ] **Step 4:** Check each page at 375 px in the pane: cards are labelled, Show all opens the rest, totals are bold and last. Use the light theme for this pass; dark mode is checked in Task 5.
- [ ] **Step 5:** Run `npx vitest run`, `npx tsc --noEmit` and `npx eslint src`. Run `npx playwright test e2e/downloads.spec.ts e2e/table-search.spec.ts --project=chromium` (downloads unchanged, desktop unchanged).
- [ ] **Step 6:** Commit: `feat(mobile): list tables show their key fields as phone cards`.

### Task 4: Grid tables, tap-to-open cards, and edit tables

**Files:**
- Grid tables:
  - `fy-spend/fy-table.tsx`: keys = FY to date, plus the last 3 reported months, plus last FY.
  - `channel/channel-table.tsx`: keys = total, plus the last 3 reported months.
  - `calendar/sheet.tsx` and `calendar/gantt.tsx`: keys = the first 5 day or week columns that have values for that row, or the row total if there is one. If the gantt bars are drawn with spans, not cells, render each bar's text as the card's fields; the bars are hidden on a phone.
  - `atl/overview.tsx`, `atl/detail.tsx`
- Tap-to-open: `atl/row-link.tsx`. The card is tappable as the row was. A tap on Show all must not open the category: `event.target.closest('[data-slot="phone-more"]')` stops it.
- Edit tables (`phone={{ keys: "all" }}`): `data-entry/fy-editor.tsx`, `data-entry/channel-editor.tsx`, `data-entry/billboard-editor.tsx`. Inputs inside cards are full width and 44 px tall. The month label comes from the header.

**Interfaces:** Consumes the Task 2 engine.

- [ ] **Step 1:** Write the failing tests. Grid table keys are passed. The ATL row-link ignores clicks that come from the phone-more cell, so it opens on a cell click and not on a Show all click. Each editor passes `keys: "all"`.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement. The "last reported months" are worked out from the page's own data (the same rule the page uses for "months after Oct'26 not reported yet"), never hard-coded.
- [ ] **Step 4:** Check in the browser at 375 px in the `p5-walk` pane:
  - /fy-spend, the /channel pages, /calendar and /atl (tap a card, then Show all without opening);
  - /data-entry?tab=manual, viewing only, since the p5-walk server's admin is the test admin;
  - an edit and save are covered by Task 5's Playwright test.
- [ ] **Step 5:** Run `npx vitest run`, `npx tsc --noEmit` and `npx eslint src`. Run `npx playwright test e2e/atl.spec.ts e2e/manual-entry*.spec.ts e2e/table-search.spec.ts --project=chromium`; use whichever manual-entry spec exists.
- [ ] **Step 6:** Commit: `feat(mobile): grid and edit tables as phone cards; ATL cards open on tap`.

### Task 5: The phone Playwright test

**Files:**
- Create `e2e/mobile.spec.ts` (its own Playwright project `mobile`, with dependencies `admin-setup` and `fresh-store`; it seeds his files with `seedWalkData` from `e2e/download-seed.ts` if that exists on main, otherwise with the seed the downloads spec uses).
- Modify `playwright.config.ts`. Exclude `mobile.spec.ts` from chromium and add the `mobile` project.

**Interfaces:** Consumes everything above.

Tests (viewport 375 x 812, light, then the same set with `colorScheme: "dark"`):
1. **Every page** (the 20 routes from the spec audit):
   - no sideways scroll;
   - every visible `main` and top-bar `a, button, input, [role=combobox], [role=tab]` is at least 44 px tall, ignoring visually hidden inputs (1 x 1) and inline text links inside paragraphs; that exception is documented;
   - no visible text under 12 px.
2. **Every page with a table:**
   - the first body row's computed `display` is `grid`;
   - it has at least one `td[data-label]` whose label text equals a header cell's text;
   - if it has `data-phone-more`, clicking Show all makes a `data-phone-role="more"` cell visible, and Show less hides it again.
3. **ATL:** tapping a category card opens it; tapping Show all does not.
4. **Manual Entry (signed in as the e2e admin):**
   - the FY editor's cards show every input;
   - change one value, save, see the edit note, undo it.
5. **At 1280 x 800:** the same pages show real tables (`tbody tr` display is `table-row`), and no `[data-slot="phone-more"]` is visible.

- [ ] **Step 1:** Write the spec. Run `npx playwright test --project=mobile`. Fix the code, not the test, for any real failure.
- [ ] **Step 2:** Prove the guards bite. Temporarily remove the `max-sm:h-11` from Button: test 1 fails. Remove the card CSS: test 2 fails. Restore both, from a scratchpad copy, checked with `cmp`.
- [ ] **Step 3:** Run the full suite once: `npx playwright test`. Record pass and fail counts per project. The only failures allowed are ones that also fail on main; list them with that proof.
- [ ] **Step 4:** Commit: `test(e2e): phone layout, cards and touch sizes on every page`.
