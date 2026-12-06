# OOH sites table: Columns button and Status column

Date: 6 Dec 2026. Approved by Sadril in chat on 6 Dec 2026 ("Yes, build it"), after three choices: default columns
"Money + business", status values "Live / Upcoming / Ended", and no status filter for now.

## Why

Sadril's page feedback on 2.3 (OOH Media Performance), "All billboard sites" card:
- The table shows all 13 columns at once. Show the common columns first and let the user pick the rest.
- Add a Status column that shows which sites are live and which are not.

## Scope

In scope:
- A "Columns" button on the "All billboard sites" card.
- A new Status column in the sites table.
- Unit and e2e tests that touch the sites table.

Out of scope: a status filter, the data, the map, the other cards, the site pop-up, the Home OOH card.

## Design

### Status column

- A new column "Status", placed after Business and before Period.
- Each site gets one status, from its start and end dates and today's date (the same "today" the page already uses
  for Live):
  - **Live**: a valid period that covers today. The existing green Live pill.
  - **Upcoming**: a valid period that starts after today. A blue pill, "Upcoming".
  - **Ended**: a valid period that ended before today. A grey pill, "Ended".
  - **No dates**: no valid period (start or end missing, or end before start). Muted text, "No dates".
- The Live pill no longer shows inside the Period cell. Period shows only the dates.
- The pop-up, the KPI "Live today" and the division numbers do not change.

### Columns button

- An outline "Columns" button in the card's header, on the right, the same control as the billing sheet's (5.3)
  Columns menu: a dropdown with one tick per column.
- The ticks, in table order: SL, Photo, Division, Brand, Size / format, Vendor, Business, Status, Period, Contract cost
  (BDT), Per month, FY YY-YY (BDT), Map pin. Then a separate item, "Show default columns".
- Location is always shown and is not in the menu (it names the row and focuses the map). The admin's Edit column is
  always shown and is not in the menu.
- Default: shown Photo, Location, Division, Brand, Business, Status, Contract cost, FY cost, Map pin. Hidden SL,
  Size / format, Vendor, Period, Per month.
- The ticks live in this browser (localStorage, its own key). Nothing stored, or a stored value that is not a list
  of known columns, means the default. "Show default columns" puts the default back. A browser that refuses storage
  keeps the ticks for this page only.
- The server render and the first paint use the default, so most users see no jump. A hidden column is hidden by a
  class on a scope around the table (the billing sheet's method); the markup always has every column.
- Admins and viewers both get the button. Phone: the same button, the table still scrolls inside its box.

### Copy

No em-dashes in any new visible text.

## Tests

- Unit: the status rule (live, upcoming, ended, start day, end day, missing dates, end before start); the view's
  `status` per site; the Status cell for each value; the Period cell without Live; the columns module (parse, the
  default, unknown ids, toggle, the scope classes, every hide rule present).
- e2e: the sites table shows the default columns; unticking and ticking a column hides and shows it and survives a
  reload; "Show default columns" restores the default; existing cell-index checks after Business move by one.

## Assumed

- "Today" for Upcoming and Ended is the same date the page uses for Live.
- Columns cannot all be hidden in a way that empties the table, because Location always stays.
