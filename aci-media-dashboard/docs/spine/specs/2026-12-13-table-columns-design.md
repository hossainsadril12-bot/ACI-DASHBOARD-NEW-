# Columns menu on every big table: design and plan (13 Dec 2026)

## Request
Sadril: "In every table in this Project include Column filter user can select Column they see. Only implement on Big columns."

## Decision (owner chose the 10+ list)
A "Columns" outline button sits in each big table's toolbar, beside the search.
- One tick per column.
- The first column (the row name) is always on.
- "Show all columns" brings back every column.
- The button shows "(shown/total)" while any column is hidden.
- The choice is kept in this browser, per page and per table, by heading, so a tick follows its column.

The rule is built into the shared `Table`, so a future big table gets it too. "Big" means 9 or more named columns. The owner's approved list counted the phone cards' hidden Show all cell, which put Home and ATL at 10; their real count is 9.

## Tables
- Home brand spend
- ATL overview and competitive set
- Digital Meta ads
- FY spend
- The three Channel tables
- Vendor statement
- OOH bill statement
- Calendar sheet
- Influencer

These two keep their own menus (`columns={false}`):
- Billing data sheet (5.3)
- OOH sites

## Design
- `src/components/ui/table-columns.ts` holds the pure logic:
  - `place`, which finds each cell's start column, including rowSpan and colSpan;
  - `headerLabels`, which joins group headings and gives the phone-only cell no name;
  - `cellPlan`, which decides whether a cell hides or shrinks its span;
  - the hidden-by-heading helpers and the storage key.
- `src/components/ui/table-columns-menu.tsx` holds the DOM layer:
  - `useTableColumns` measures the headings after mount, reads and writes localStorage, and applies `data-col-hidden` and shrunken colSpans to every section, re-applying when the rows change;
  - `TableColumnsMenu` is the dropdown.
- `globals.css` adds `[data-col-hidden] { display: none !important }`, so hidden cells also stay hidden on phone cards.
- The `table-root.tsx` toolbar shows the menu beside the search, or alone when the search is off.

The server HTML and the first paint show every column. The choice applies after mount.

## Out of scope
- Moving the billing sheet's and OOH sites' own menus onto the shared one.
- Saving the choice per account rather than per browser.

## Plan (one task)
1. Unit tests for the logic and the toolbar.
2. Build it, then run vitest, tsc and eslint.
3. Browser check at 1920 and 375 across the pages.
4. An e2e test in fy-spend.spec.ts.
5. Commit, review, and ask the owner.
