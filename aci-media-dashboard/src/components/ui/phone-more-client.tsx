"use client"

import { PhoneMoreCell } from "./table-parts"
import { usePhone } from "./use-phone"

/** The phone Show all cell, drawn on the client and only while on a phone: nothing in the server markup or on a
 *  desktop. For rows too many to carry it in their HTML (5.3's sheet draws 2,956 lines under Show all, and its markup
 *  budget has no room for 2,956 cells). On a phone it is `PhoneMoreCell` itself, so its look, name and focus ring
 *  are the same; `Table` relabels the card when it appears (its watcher sees the new cell). */
export function PhoneMoreCellOnPhone() {
  return usePhone() ? <PhoneMoreCell /> : null
}
