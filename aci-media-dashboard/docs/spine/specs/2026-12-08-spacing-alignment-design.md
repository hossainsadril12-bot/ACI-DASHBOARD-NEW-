# Spacing and alignment pass — design

Date: 8 Dec 2026. Approved by Sadril in chat on 8 Dec 2026 ("Yes, approve").

## Why

A browser audit of every page at 1280 x 800 and 375 x 812 found that the gaps and control heights are not the same everywhere:

- Number-card rows sit 16 px apart (sometimes 17 px). Every other section sits 24 px apart.
- Controls in the header and filter rows are 32, 36 or 40 px tall. Examples: the Business filter is 40 px, Download is 32 px, the Apply button and filter pills are 36 px, and the segmented buttons are 36 px.
- In header rows that hold a labelled select (Billing 5.1 to 5.4, Digital Performance), the Show and Download buttons sit higher than the selects. The actions row centres its items, so a labelled field, which is taller, pushes its select down.
- Short pages have no scrollbar, so the page moves 15 px sideways when you go from a short page to a long one.
- At 375 px the filter rows wrap untidily: selects have mixed widths, Show sits beside one select, the search box is half width, and Download sits alone.
- On a stat card whose label wraps to two lines, the colour dot shrinks from 8 px to 6 px. That moves the label 2 px left of the labels on neighbouring cards.

## Already correct, left as is

- The page edges.
- 24 px from the page header to the content.
- 24 px between sections.
- 20 px inner card padding.
- The 8 px radius.

## Decisions (each approved by Sadril)

1. **Card gaps.** Every multi-column card grid uses 24 px from md up. On phone it uses 12 px, so two cards still fit side by side. Single-column card stacks, such as the Data Entry cards, use 24 px at every width.
2. **Control height.** Every control in a page-header row or filter row is 40 px tall. That includes the Business filter, Download, Show, Search, Apply, native selects, the search box, the month and brand pills, segmented buttons and link groups.
3. **Bottom alignment.** The page-header actions row aligns its items to the bottom edge, so a labelled select lines up with the buttons beside it.
4. **No sideways jump.** `html` reserves the scrollbar gutter (`scrollbar-gutter: stable`). *Superseded 13 Dec 2026 by 2026-12-13-topbar-gutter-design.md: the gutter is gone, because on short pages it left the top bar short of the right edge.*
5. **Phone filter rows (below 640 px).**
   - Each labelled field and its select take the full width.
   - The search box takes the full width.
   - Show and Download sit side by side on the line under the fields, where both are in the header row.
6. **Stat-card dot.** The dot never shrinks.

## Scope

**In scope:**
- The shared grid, header and filter components.
- The pages that draw their own card grids or filter forms.
- One Playwright layout spec that guards decisions 1 to 5.

**Out of scope:**
- Colours, fonts and wording.
- Chart internals and table columns.
- Buttons inside cards (for example Add row, Columns, chips in a card toolbar).
- Dialog forms.
- The `old-*` pages.
- Dark-mode colours. Spacing is the same in both themes.

## Approach

Fix the shared pieces first:
- `StatGrid`, `BillingCards`, `PageHeader`, `SegmentedButtons` and `SegmentedLinks`, `DownloadMenu`, `FilterBar`, and the shared `SELECT` and `SHOW` styles.

Then fix the pages that inline their own grid or form:
- ATL, Digital Performance, Influencer, OOH and Data Entry.

Shared-first means one change fixes most pages and the rule lives in one place. Patching every page alone was rejected, because it leaves the rule scattered and lets it drift again.

## Acceptance

At 1280 x 800, signed in as the test admin on the e2e store:
- On every page, every control in the header actions row is 40 px tall (±1 px).
- Their bottom edges line up within 1 px.
- Stat grids have a computed `column-gap` and `row-gap` of 24 px.
- `html` has `scrollbar-gutter: stable`.

At 375 x 812:
- No page scrolls sideways.
- Labelled fields in the header take the full content width.

Unit tests:
- They cover the class contracts of the shared pieces.
- The existing unit and e2e suites stay green.
