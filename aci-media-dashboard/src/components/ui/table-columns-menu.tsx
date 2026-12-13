"use client"

import * as React from "react"
import { Columns3Icon } from "lucide-react"
import { cn } from "cn"
import { buttonVariants } from "./button"
import {
  DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel,
  DropdownMenuSeparator, DropdownMenuTrigger,
} from "./dropdown-menu"
import { cellPlan, columnsKey, headerLabels, hiddenIndexes, isBigTable, lockedColumns, parseHiddenLabels, toggleColumn } from "./table-columns"
import { changesRows } from "./table-phone"

// The Columns menu of a big table (owner, 13 Dec). The table measures its own headings after mount, so the server HTML
// and the first paint show every column; the reader's choice is kept in this browser per page and table.

/** Marks a cell whose columns are all hidden (globals.css hides it, phone cards too). */
export const COL_HIDDEN = "data-col-hidden"
/** A cell's own colSpan, kept while a hidden column shrinks it. */
const COL_SPAN = "data-col-span"

const storage = (): Storage | null => {
  try {
    return window.localStorage
  } catch {
    return null
  }
}

const spanOf = (cell: HTMLTableCellElement) => Number(cell.getAttribute(COL_SPAN) ?? cell.colSpan) || 1

/** Hide and shrink the cells of every row section for the hidden columns; no hidden columns puts every cell back. */
export function applyColumns(table: HTMLTableElement, hidden: ReadonlySet<number>): void {
  const sections = [table.tHead, ...Array.from(table.tBodies), table.tFoot].filter((s): s is HTMLTableSectionElement => !!s)
  for (const section of sections) {
    const rows = Array.from(section.rows).map((r) => Array.from(r.cells))
    const plan = cellPlan(rows.map((r) => r.map((cell) => ({ colSpan: spanOf(cell), rowSpan: cell.rowSpan || 1 }))), hidden)
    rows.forEach((row, r) =>
      row.forEach((cell, i) => {
        const own = spanOf(cell)
        const { hide, span } = plan[r][i]
        if (hide) cell.setAttribute(COL_HIDDEN, "")
        else cell.removeAttribute(COL_HIDDEN)
        const next = hide ? own : span
        if (next !== own) {
          cell.setAttribute(COL_SPAN, String(own))
          if (cell.colSpan !== next) cell.colSpan = next
        } else if (cell.hasAttribute(COL_SPAN)) {
          cell.removeAttribute(COL_SPAN)
          if (cell.colSpan !== own) cell.colSpan = own
        }
      })
    )
  }
}

function readLabels(table: HTMLTableElement): (string | null)[] {
  const head = table.tHead
  if (!head) return []
  return headerLabels(Array.from(head.rows).map((r) => Array.from(r.cells).map((cell) => ({
    text: cell.textContent ?? "", colSpan: spanOf(cell), rowSpan: cell.rowSpan || 1, skip: cell.dataset.slot === "phone-more",
  }))))
}

const sameList = <T,>(a: readonly T[], b: readonly T[]) => a.length === b.length && a.every((x, i) => x === b[i])

export type TableColumns = {
  /** Columns that always show: the first and the row name. */
  locked: ReadonlySet<number>
  /** One per column; null for a column the menu does not offer (the phone cards' Show all cell). */
  labels: (string | null)[]
  hidden: string[]
  setHidden: (next: string[]) => void
}

/** The table's columns and the reader's choice. Null until mounted, for a table that is not big, or when `enabled` is
 *  off. `title`: the row-name column (the phone card's title), locked on like the first. */
export function useTableColumns(tableRef: React.RefObject<HTMLTableElement | null>, enabled: boolean, title = 0): TableColumns | null {
  const locked = React.useMemo(() => lockedColumns(title), [title])
  const [labels, setLabels] = React.useState<(string | null)[]>([])
  const [key, setKey] = React.useState<string | null>(null)
  const [hidden, setHiddenState] = React.useState<string[]>([])
  const big = enabled && isBigTable(labels)

  // The headings, measured now and whenever the header changes (a new month, a new FY).
  React.useLayoutEffect(() => {
    const table = tableRef.current
    if (!table || !enabled) return
    const measure = () => {
      const next = readLabels(table)
      setLabels((was) => (sameList(was, next) ? was : next))
      // Counted among the tables on screen: Next keeps visited routes in the DOM, hidden, and theirs must not count.
      const shown = Array.from(document.querySelectorAll<HTMLTableElement>("table[data-slot=table]"))
        .filter((t) => t === table || (typeof t.checkVisibility === "function" ? t.checkVisibility() : true))
      const index = shown.indexOf(table)
      setKey(columnsKey(window.location.pathname, Math.max(0, index)))
    }
    measure()
    const observer = new MutationObserver(measure)
    if (table.tHead) observer.observe(table.tHead, { childList: true, subtree: true, characterData: true })
    return () => observer.disconnect()
  }, [tableRef, enabled])

  // The stored choice for this table (before paint, so hidden columns never flash), and other tabs changing it.
  React.useLayoutEffect(() => {
    if (!key || !big) return
    const read = () => setHiddenState((was) => {
      const next = parseHiddenLabels(storage()?.getItem(key) ?? null)
      return sameList(was, next) ? was : next
    })
    read()
    const onStorage = (event: StorageEvent) => { if (event.key === key) read() }
    window.addEventListener("storage", onStorage)
    return () => window.removeEventListener("storage", onStorage)
  }, [key, big])

  // Hide the cells now and after every re-render of the rows. Our own writes are attributes, so they do not loop.
  const hiddenId = big ? JSON.stringify([...hiddenIndexes(labels, hidden, locked)]) : "[]"
  React.useLayoutEffect(() => {
    const table = tableRef.current
    if (!table) return
    const columns = new Set<number>(JSON.parse(hiddenId) as number[])
    if (columns.size === 0) return
    const apply = () => applyColumns(table, columns)
    apply()
    // A Show all tap's own words are not a row change (changesRows), as for the search and the phone cards.
    const observer = new MutationObserver((records) => { if (changesRows(records)) apply() })
    observer.observe(table, { childList: true, subtree: true })
    return () => {
      observer.disconnect()
      applyColumns(table, new Set())
    }
  }, [tableRef, hiddenId])

  const setHidden = React.useCallback((next: string[]) => {
    setHiddenState(next)
    if (!key) return
    try {
      if (next.length) storage()?.setItem(key, JSON.stringify(next))
      else storage()?.removeItem(key)
    } catch {
      // Storage refused: the choice still holds on this page until a reload.
    }
  }, [key])

  return big ? { labels, hidden, setHidden, locked } : null
}

const TRIGGER = cn(buttonVariants({ variant: "outline", size: "lg" }), "shrink-0 max-sm:h-11")

/** The Columns button's look before the table has measured itself (server HTML, first paint): holds its place, inert. */
export function TableColumnsPlaceholder() {
  return (
    <span aria-hidden data-slot="table-columns-placeholder" className={TRIGGER}>
      <Columns3Icon aria-hidden />
      Columns
    </span>
  )
}

/** The "Columns" button: one tick per column, the locked ones (first column, row name) always on, and "Show all columns". */
export function TableColumnsMenu({ columns }: { columns: TableColumns }) {
  const { labels, hidden, setHidden, locked } = columns
  const off = hiddenIndexes(labels, hidden, locked)
  const named = labels.filter((l) => l !== null).length
  return (
    <DropdownMenu>
      <DropdownMenuTrigger data-slot="table-columns" className={TRIGGER}>
        <Columns3Icon aria-hidden />
        Columns
        {off.size > 0 && <span className="text-muted-foreground">({named - off.size}/{named})</span>}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="max-h-96 w-64">
        <DropdownMenuGroup>
          <DropdownMenuLabel>Show columns</DropdownMenuLabel>
          {labels.map((label, i) => label !== null && (
            <DropdownMenuCheckboxItem
              key={`${i}-${label}`}
              checked={!off.has(i)}
              disabled={locked.has(i)}
              closeOnClick={false}
              className="min-h-10"
              onCheckedChange={(show) => setHidden(toggleColumn(labels, hidden, label, show, locked))}
            >
              {label}
            </DropdownMenuCheckboxItem>
          ))}
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuItem disabled={off.size === 0} className="min-h-10" onClick={() => setHidden([])}>
          Show all columns
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
