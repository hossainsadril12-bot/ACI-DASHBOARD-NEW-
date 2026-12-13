// The table's gliding row highlight: which rows it goes to and where it sits. Pure, so it can be unit tested. The
// state machine (gaps keep it, leaving hides it, appear vs glide) is the sidebar's: animated-sidebar-utils/hover-box.ts.
import { SPRING_LAYOUT } from "./animated-sidebar-utils/ease"
import type { HoverBox } from "./animated-sidebar-utils/hover-box"

const NOW = { duration: 0 } as const
const FADE = { duration: 0.15, ease: "easeOut" } as const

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
  /** The row carries `data-no-glide`: a row that cannot be clicked among rows that can (2.3's Not on map). */
  noGlide: boolean
}

const EMPTY_SLOT = "table-search-empty"

/** The facts about a row of `table`, read from the DOM. */
export function rowFacts(row: HTMLTableRowElement, table: HTMLTableElement): RowFacts {
  const section = row.parentElement
  return {
    inBody: section?.tagName === "TBODY" && section.parentElement === table,
    emptyBody: section?.dataset.slot === EMPTY_SLOT,
    hidden: row.hidden,
    totalRow: row.hasAttribute("data-total-row"),
    noGlide: row.hasAttribute("data-no-glide"),
  }
}

/** True when the highlight goes to this row; otherwise it fades out. */
export function glidesOnRow(f: RowFacts): boolean {
  return f.inBody && !f.emptyBody && !f.hidden && !f.totalRow && !f.noGlide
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

/** The highlight moves by transform: x and y spring between rows on the layout spring, height springs with them (rows
 *  can differ in height). It is placed at once when it appears, fades in and out, and is instant with reduced motion. */
export function rowGlideTransition(reduce: boolean, appear: boolean) {
  if (reduce) return { x: NOW, y: NOW, height: NOW, opacity: NOW }
  const place = appear ? NOW : SPRING_LAYOUT
  return { x: place, y: place, height: place, opacity: FADE }
}

/** Where the highlight goes: on the row (x, y from the box's top left corner), or transparent. */
export function rowGlideAnimate(box: HoverBox | null) {
  return box ? { opacity: 1, x: box.left, y: box.top, height: box.height } : { opacity: 0 }
}
