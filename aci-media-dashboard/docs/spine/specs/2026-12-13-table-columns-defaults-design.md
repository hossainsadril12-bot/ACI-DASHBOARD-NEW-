# Columns menu: starting columns and a clearer menu (13 Dec 2026)

Owner feedback on the first Columns menu: every column started ticked, so the menu read as "everything selected" and
the button gave no hint that anything could change. Approved design, same branch `table-columns`.

## Behaviour

- Each big table starts with its important columns. The page names the rest (`hiddenColumns` on `Table` /
  `ScrollTable`); they start hidden until the reader chooses.
- The stored choice (localStorage, per page and table) now records every choice, "show all" included. Only
  "Reset to default" forgets it and returns to the starting columns. An absent or unreadable value means "starting
  columns".
- Month tables (FY spend, the three Channel tables, the Calendar sheet) start with the last 3 reported months
  (`monthsHiddenByDefault`); the set moves on by itself as new months arrive.

## Starting columns

- Home brand spend hides Print, OOH.
- ATL categories hide SOE, Category spend. ATL brand detail hides ACD, Spots.
- Digital ads (all three platforms) hide the bid type or objective, the 25/50/75/95% play rates, CPE, frequency
  and VTR, by each platform's own heading.
- A column a phone card shows is never hidden at the start (a hidden column leaves the card too): so Home keeps last
  FY full year, ATL categories keep GRP, ATL detail keeps SOE. (Review, 13 Dec.)
- FY spend, Channel and Calendar show the last 3 reported months; Channel also hides In Million.
- Vendor statement hides Invoice, Business, ASF, VAT.
- OOH bill statement hides Bill No, Bill Difference, Start Date, End Date, Business, Payment Request Date, Bill,
  Cheque, Location, Comments.
- Influencer hides Content, CPV, CTR.

## Menu

- The button always shows the count: "Columns 6 of 13".
- Rows keep table order. Each has a tick box on the left: empty square when hidden, filled with a tick when shown, a
  lock plus "Always shown" for the locked columns (first column and row name). No bold on ticked rows.
- Footer: "Show all columns" and "Reset to default" (disabled while at the default). Both keep the menu open.

## Out of scope

- No server-side hiding: the server HTML shows every column and the starting view applies on hydration.
- Phone cards follow the same hidden columns, as before.

## Tests

- Unit: `defaultHidden`, `monthsHiddenByDefault`, `parseHiddenLabels` null case, toolbar count text.
- e2e: FY spend starts without Jul'26 and Nov'26, unticks Aug'26, persists, Show all gives 16, Reset restores.
