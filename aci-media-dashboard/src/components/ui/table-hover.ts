// The table's gliding row highlight: which rows it goes to and where it sits. Pure, so it can be unit tested. The
// state machine (gaps keep it, leaving hides it, appear vs glide) is the sidebar's: animated-sidebar-utils/hover-box.ts.
import type { HoverBox } from "./animated-sidebar-utils/hover-box"

/** The facts about the row under the pointer that decide whether the highlight goes there. */
export type RowFacts = {
  /** The row sits in one of the table's own tbody sections (not the thead, the tfoot or a nested table). */
  inBody: boolean
  /** The row is the "No rows match" row of the table search. */
  emptyBody: boolean
  /** The table search hid the row. */
  hidden: boolean
  /** The row carries `data-total-row`: it keeps its own solid look. */
  totalRow: boolean
}

/** True when the highlight goes to this row; otherwise it fades out. */
export function glidesOnRow(f: RowFacts): boolean {
  return f.inBody && !f.emptyBody && !f.hidden && !f.totalRow
}

type Rect = { top: number; left: number; width: number; height: number }
type Offset = { top: number; left: number }

/** The row as a box inside the scroll box (the highlight's positioned parent): the scroll offsets added, so the
 *  highlight scrolls with the rows, and the box's border dropped (an absolute child is placed from its padding edge). */
export function rowBoxIn(row: Rect, box: Rect, scroll: Offset, border: Offset): HoverBox & { width: number } {
  return {
    top: row.top - box.top - border.top + scroll.top,
    left: row.left - box.left - border.left + scroll.left,
    height: row.height,
    width: row.width,
  }
}

/** A touch has no hover: a tap must not leave a row lit. */
export function ignoresPointer(pointerType: string): boolean {
  return pointerType === "touch"
}
