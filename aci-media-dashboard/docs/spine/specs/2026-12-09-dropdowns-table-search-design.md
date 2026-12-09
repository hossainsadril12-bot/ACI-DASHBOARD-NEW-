# Design-system dropdowns and table search — design

Date: 9 Dec 2026. Owner approved in chat the same day. Branch `dropdowns-table-search`, cut from `main`.

## Why

The owner's page feedback on `/atl`:

1. "Please update all drop downs based on design system, also the drop down list UI."
2. "Every table please add a search field, but it must follow our design system."

Today the app has 47 native `<select>` elements in 24 files. A native select's open list is drawn by the browser and cannot follow the design system. `src/components/ui/select.tsx` (base-ui Select, styled with `MENU_POPUP`) already exists but nothing uses it.

## Scope

In scope:

- One shared form dropdown, `FormSelect`, built on `src/components/ui/select.tsx`. Every native `<select>` in `src/` (outside tests) is replaced with it.
- A search field built into the shared `Table` (`src/components/ui/table.tsx`). It shows only on tables with more than 8 body rows (owner's choice). Raw `<table>` elements that can hold more than 8 rows move to the shared `Table` so they get it too.
- Unit tests, a Playwright spec, existing tests updated, and a live test with subtitles.

Out of scope:

- The calendar Gantt grid (`calendar/gantt.tsx`). It is not a row list, so search is off there.
- Tables that already search on the server: the Bills table and page (`billing/bills-table.tsx`, `billing/page.tsx`). They keep their own `q` search, and the table search is off.
- Any change to what tables show, how they sort, or what forms submit.
- The sidebar branch `animated-sidebar` (separate, waiting for the merge OK).

## Design

### FormSelect (`src/components/ui/form-select.tsx`)

- Trigger: the design-system field. It is 40 px high (`h-10`), `rounded-lg border-input bg-card`, with the green focus edge (`focus-visible:border-ring ring-3 ring-ring/20`) and a chevron. There is a `size="sm"` variant at 32 px (`h-8`) for dense editor rows that use `h-8`/`h-9` today.
- List: the existing `SelectContent` (`MENU_POPUP`: navy shadow, `rounded-lg`, `p-1.5`). Rows are `min-h-9` and `rounded-md`, with an accent background on focus and a green check on the chosen item. Group headings use `SelectLabel`, for example the business groups in the ATL category picker.
- Forms behave as before. The `name` prop goes to base-ui's hidden input, so GET forms with a "Show"/"Apply" button submit the same query string. `defaultValue`, controlled `value` with `onValueChange`, `disabled`, `required`, `aria-label` and `id` (for `<label htmlFor>`) all work. `submitOnChange` submits the owning form when the value changes, replacing any `onChange={… form.requestSubmit()}`.
- Keyboard and screen reader: base-ui gives the combobox role, arrow keys, typeahead and Escape.

### Table search (built into `Table`)

- `Table` gains optional props `search?: boolean` (default `true`) and `searchLabel?: string` (default `"Search table"`).
- When search is on and the body has more than 8 rows, a toolbar shows above the table, aligned right. It holds an `Input`-styled search field (`h-10`, magnifier icon on the left, placeholder "Search…", width `w-full sm:w-64`) and an × clear button while it holds text.
- Typing filters body rows as you type. A row stays when its text, or the value of any input or select in it, contains every space-separated word typed. Matching ignores case and accents. Header and footer rows are never hidden.
- If no rows match, one full-width row reads "No rows match “<query>”." A polite live region reports "Showing N of M rows" while filtering.
- No layout jump: the row count is worked out on the server render where it can be, so the toolbar is in the first HTML. Only when it cannot be counted is it measured after mount.
- Opt-outs (`search={false}`): the Gantt grid, Bills, and any table where filtering would break meaning, such as a totals table whose last body row is a total. Each opt-out carries a one-line comment giving the reason.

## Proof

- Unit tests (Vitest, `renderToStaticMarkup` plus jsdom where needed): FormSelect classes and hidden input name/value; groups render labels; Table shows the toolbar at 9 rows and not at 8; `search={false}` hides it; the filter logic (a pure function) handles words, case, accents and input values.
- Playwright `e2e/table-search.spec.ts` on port 3100 with a temp store:
  - /atl: open a dropdown and check the design list (role listbox, `MENU_POPUP` shadow), pick an option, press Show, check the URL param.
  - A long table: type a query and check the rows filter, then clear it.
- Existing unit and e2e tests that used native selects (`selectOption`) move to a shared helper `pickOption(page, name, optionLabel)`.
- A live test in the built-in pane with subtitles, on /atl and two other pages. The report goes in `.spine`.
