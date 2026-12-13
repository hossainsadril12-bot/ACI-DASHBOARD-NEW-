# Full UI polish (13 Dec 2026)

Owner asked for a full UI polish after an audit (.spine/ui-audit-2026-12-13.md, 15/20). Owner approved "Yes, start" on
13 Dec. Refinement only: the look, copy and behaviour stay; each change brings a drifting piece back to the shared system.

## In scope

1. Billing Data Sheet: "All lines | Unbilled only" becomes the shared segmented control (as Channel's "All | With spend");
   its Columns button gets the shared Columns menu look (icon, "N of M" count, tick boxes, "Show all columns").
   The menu's markup is shared, not copied: a presentational ColumnsMenuView used by both menus.
2. Plan: "Add campaign" shows only to the admin; a visitor sees the same notice as Data Entry ("Only the admin can
   edit the plan. Sign in to edit."). The month box that repeats the prev/next month control goes, and so does Apply
   (the brand pick applies at once; the base-ui picker needs script anyway). Other FilterBar pages keep their Apply.
   A visitor also does not see the Set budget form or the plan upload panel (both save, which needs the admin).
3. One empty-state look inside cards and tables: EmptyNote (small icon, one line, centred), replacing the plain centred
   sentences. Page-level "No data yet" keeps EmptyState.
4. Section titles become headings: CardTitle renders an h2, so a screen reader can jump between sections.
5. Digital ads subtitle: no longer says "scroll sideways for all 23 columns" while 15 show; it points to Columns.
6. Filter bars: the Business picker shows a "Business" label where the other fields in its bar have labels (Digital,
   the four Billing pages), so the row reads evenly.
7. Billing server search (Billing sheet, OOH bills) gets the search icon inside the box like the table search.
8. Sign-in page: the top bar hides its own "Login" button.
9. Settings heading matches the menu: "Data Sources and USD rate".
10. OOH admin pick banner: the 4 px left stripe becomes a plain bordered notice. Plan status chips get dark variants.
11. Admin-only screens (Upload, Manual Entry, Settings admin parts) are checked on a localhost test store and any
    drift found is fixed in the same pass.

## Out of scope

- Plan's "No brands yet" link to /old-settings: that page is still the only place the plan's brand list is edited.
- The ATL share-of-voice chart's first label: the chart scrolls inside its card and opens on the newest month.
- Electronic Media's "BDT": its table is in BDT (the Mn figure is its own column).
- Plan's section number: the PRD gives Plan none.

## Checks

vitest, tsc, eslint; Playwright on the touched pages; one batched browser round at desktop and phone, light and dark;
whole-branch review; live step-by-step test for the owner on request.
