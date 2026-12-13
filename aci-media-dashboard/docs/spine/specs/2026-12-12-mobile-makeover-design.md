# Mobile makeover: design

Approved by Sadril on 12 Dec 2026.

## Goal

Make the ACI Media Dashboard comfortable on a phone without changing how it looks on a tablet or a computer:
- thumb-sized controls;
- a breadcrumb that fits;
- full-width fields;
- every table shown as stacked cards.

## What we found (375 x 812 audit, 12 Dec, 20 pages)

- **Sideways scroll:** no page scrolls sideways, and cards and filters already stack in one column.
- **Tap targets:**
  - many controls are 32 to 43 px tall (Manual Entry has 157 of them, Digital Performance 48);
  - the breadcrumb link and the brand chips on Businesses are 20 px tall.
- **Breadcrumb:** it truncates ("ACI ...", "Media Billin...").
- **Fields:** search boxes don't fill the width (the billing sheet search is 277 of 343 px).
- **Text:** 19 labels on 2.1 ATL are 11 px.
- **A stale test:** `e2e/layout-alignment.spec.ts` still measures `label:has(select)`. Since the 9 Dec dropdown change, header fields are design-system dropdowns (`FormSelect`), not native selects. Its 8 checks fail on main for that reason.

## Decisions

1. **Phone means under 640 px** (Tailwind `sm`). From 640 px up, nothing changes.
2. **Touch targets on a phone are at least 44 px tall.** This covers buttons, inputs, dropdown triggers, tabs, segmented controls, links inside tables and cards, and the breadcrumb link. Desktop keeps its 40 px controls.
3. **Breadcrumb on a phone:** only the current page name shows, so nothing is truncated. The full trail stays from 640 px up.
4. **Fields on a phone:** search boxes and labelled header fields fill the row. Their buttons sit on the next line at full width, or share a row in equal halves.
5. **Text on a phone is at least 12 px.** The 11 px labels on 2.1 ATL go to 12 px.
6. **Every table becomes stacked cards on a phone.** This covers list tables and grid tables (brand by month, channel by month).
   - Each body row is one card.
   - The row's first cell is the card's title.
   - The **key fields** (about 5, chosen per table) show under the title as label and value pairs in two columns. Each label is the column header's text.
   - A **Show all** button inside the card opens the remaining fields. It reads "Show less" when open. It is a real control: a visually hidden checkbox inside a 44 px label styled as a button, named by its own words ("Show all", then "Show less"), so a screen reader hears its name and its checked state.
   - A table that fits within the title plus the key fields shows no Show all button.
   - The **Total row** becomes the last card, in bold, with the same fields.
   - A row that opens something when tapped (2.1 ATL categories) opens it when its card is tapped. Show all does not trigger that.
   - Table search, "Show all rows", Columns, sorting, the row highlight and the download menu keep working. The download files do not change.
7. **Edit tables (Manual Entry editors, Billboard editor) become cards with every input visible.** They have no Show all. Save, Undo and the edit notes work as now.
8. **Unchanged:** charts, colours, fonts, page order, the sidebar menu (already a drawer on a phone), every number and every download file.
9. **Both light and dark mode.**
10. **Fix the stale layout test** so it measures the `FormSelect` header fields at 1280 and 375 px. Then fix any real layout problem it finds on those pages.

## Approach (chosen)

Keep **one `<table>`** in the page and add a phone style that turns its rows into cards.
- The shared client `Table` (`src/components/ui/table-root.tsx`) labels each body cell with its column header's text (`data-label`).
- It marks cells after the key fields as `data-more`.
- It keeps those marks in sync when rows change: search, Show all rows, Columns, an edit.
- The shared `TableRow` part (server-safe, no hooks) carries a phone-only Show all control. That control is a labelled checkbox styled as a button, toggled with CSS `:has()`, so it works on server-rendered pages without state.
- A table chooses its key fields with a new `phone` prop on `Table`, e.g. `phone={{ keys: [1, 2, 4, 5, 7] }}` or `phone={{ keys: "all" }}` for edit tables. The default is the first 5 columns after the title.

**Rejected:** drawing a second card list next to each table. It doubles the DOM on long tables (the billing sheet), and it splits search and highlight logic.

**Tables not on the shared `Table`** must move onto it, or get the same phone treatment:
- `home-ooh.tsx`
- `ooh/division-table.tsx`
- `performance/performance-results.tsx`
- `ooh/admin/paste-dialog.tsx`
- the plain `<tr>` rows in `billing/sheet/sheet-body.tsx` and `competitors/youtube-snapshot.tsx`

## Out of scope

- Charts.
- A bottom tab bar or a phone-only home.
- Tablet-specific layouts.
- Any change to numbers, downloads, routes, labels or the sidebar contents.
- The old pages that are no longer in the menu: /plan, /spend, /billing (old), /digital, /performance, /uploads, /old-home and /old-settings. They are reachable only by typing the URL (nav-items.test asserts they are not in the sidebar). Their shared filter bar (`src/components/data/filter-bar.tsx`) stays as it is. /competitors stays in scope because the 12 Dec audit covered it.

## Testing

- **Unit tests (vitest):**
  - header text to `data-label` mapping, including `colSpan` and two-row headers;
  - key and `data-more` marking;
  - Show all only when there are more fields;
  - edit tables showing all fields.
- **`e2e/mobile.spec.ts` (Playwright, port 3100, temp store with his files seeded), at 375 x 812:**
  - every page: no sideways scroll, every visible control in `main` and the top bar at least 44 px tall, no text under 12 px;
  - every table shows cards: a body row is rendered as a block card, its key fields have labels, Show all reveals more and Show less hides it again;
  - ATL card tap opens the category;
  - Manual Entry cards show every input and an edit saves;
  - the same in dark mode;
  - at 1280 px, tables are still tables.
- **`e2e/layout-alignment.spec.ts`:** passes again, at 1280 and 375.
- **Live test** in the pane at 375 px, light and dark, with a subtitle per step. The report is saved in `.spine`.
