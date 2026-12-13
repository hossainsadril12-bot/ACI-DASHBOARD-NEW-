"use client"

import * as React from "react"
import { usePhone } from "./use-phone"

/** The words on the phone Show all control: what it does next. */
export function phoneMoreText(open: boolean): string {
  return open ? "Show less" : "Show all"
}

/** Keeps a Show all tap in its cell: a row's own click (plan's row opens its campaign dialog, ATL's opens its category)
 *  never hears it, nor the second click the label sends to its checkbox. It stops the bubble only, never the default,
 *  so the label still ticks the checkbox. One shared handler: a handler is not markup, so the cell stays as lean. */
export function stayInCell(e: { stopPropagation(): void }): void {
  e.stopPropagation()
}

/** The phone card's Show all control, last in every `TableRow` (and on the 5.3 sheet's plain `tr` lines, through
 *  `PhoneMoreCellOnPhone`). It carries no classes: its whole look is one block of rules in globals.css keyed on
 *  `[data-slot="phone-more"]`, so it costs each row under 80 bytes. Hidden at every size; the card CSS shows it only on
 *  a phone card that has more fields (`data-phone-more`, written by `Table`).
 *  - A visually hidden checkbox inside a label: checking it shows the card's "more" fields (CSS, so it works before
 *    hydration too).
 *  - The label's words are real text, so they name the checkbox: "Show all", and "Show less" once checked (its change
 *    sets the state the words read). Words from CSS `content` left the accessibility tree naming it "on".
 *  - The words are not row text: the table search leaves the cell out (table-search.ts), `columnCount` and the phone
 *    labels skip it, and a desktop never shows it, so copy never takes it either.
 *  - The words start from the checkbox itself: a back navigation's form restore can tick it before hydration. */
export function PhoneMoreCell() {
  const [open, setOpen] = React.useState(false)
  const box = React.useRef<HTMLInputElement>(null)
  React.useLayoutEffect(() => {
    if (box.current?.checked) setOpen(true)
  }, [])
  return (
    <td data-slot="phone-more" onClick={stayInCell}>
      <label>
        <input ref={box} type="checkbox" onChange={(e) => setOpen(e.currentTarget.checked)} />
        {phoneMoreText(open)}
      </label>
    </td>
  )
}

/** The phone Show all cell, drawn on the client and only while on a phone: nothing in the server markup or on a
 *  desktop. For rows too many to carry it in their HTML (5.3's sheet draws 2,956 lines under Show all, and its markup
 *  budget has no room for 2,956 cells). On a phone it is `PhoneMoreCell` itself, so its look, name and focus ring
 *  are the same; `Table` relabels the card when it appears (its watcher sees the new cell). */
export function PhoneMoreCellOnPhone() {
  return usePhone() ? <PhoneMoreCell /> : null
}
