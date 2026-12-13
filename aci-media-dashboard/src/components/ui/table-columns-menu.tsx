"use client"

import * as React from "react"
import { CheckIcon, Columns3Icon, LockIcon } from "lucide-react"
import { cn } from "cn"
import { buttonVariants } from "./button"
import {
  DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel,
  DropdownMenuSeparator, DropdownMenuTrigger,
} from "./dropdown-menu"
import { cellPlan, columnsKey, defaultHidden, headerLabels, hiddenIndexes, isBigTable, lockedColumns, parseHiddenLabels, toggleColumn } from "./table-columns"
import { changesRows } from "./table-phone"

// The Columns menu of a big table (owner, 13 Dec). A table starts with its important columns (the page names the rest,
// `hiddenByDefault`); the reader ticks more in or out, and the choice is kept in this browser per page and table.
// The table measures its own headings after mount, so the server HTML shows every column.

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
  /** Back to the table's starting columns (forgets the stored choice). */
  reset: () => void
  /** True while the table shows its starting columns (no stored choice). */
  isDefault: boolean
}

/** The table's columns and the reader's choice. Null until mounted, for a table that is not big, or when `enabled` is
 *  off. `title`: the row-name column (the phone card's title), locked on like the first. `hiddenByDefault`: the
 *  headings that start hidden until the reader chooses. */
export function useTableColumns(
  tableRef: React.RefObject<HTMLTableElement | null>, enabled: boolean, title = 0, hiddenByDefault: readonly string[] = [],
): TableColumns | null {
  const locked = React.useMemo(() => lockedColumns(title), [title])
  const [labels, setLabels] = React.useState<(string | null)[]>([])
  const [key, setKey] = React.useState<string | null>(null)
  const [stored, setStored] = React.useState<string[] | null>(null)
  const big = enabled && isBigTable(labels)
  const defaultsId = JSON.stringify(hiddenByDefault)
  const starting = React.useMemo(() => defaultHidden(labels, JSON.parse(defaultsId) as string[], locked), [labels, defaultsId, locked])
  const hidden = stored ?? starting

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
    const read = () => setStored((was) => {
      const next = parseHiddenLabels(storage()?.getItem(key) ?? null)
      return was && next && sameList(was, next) ? was : next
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

  // Every choice is stored, "show all" ([]) included; only Reset goes back to the starting columns.
  const setHidden = React.useCallback((next: string[]) => {
    setStored(next)
    if (!key) return
    try {
      storage()?.setItem(key, JSON.stringify(next))
    } catch {
      // Storage refused: the choice still holds on this page until a reload.
    }
  }, [key])
  const reset = React.useCallback(() => {
    setStored(null)
    if (!key) return
    try {
      storage()?.removeItem(key)
    } catch {
      // As above.
    }
  }, [key])

  return big ? { labels, hidden, setHidden, reset, isDefault: stored === null, locked } : null
}

const TRIGGER = cn(buttonVariants({ variant: "outline", size: "lg" }), "shrink-0 max-sm:h-11")

/** The Columns button's look before the table has measured itself (server HTML, first paint): holds its place, inert. */
export function TableColumnsPlaceholder() {
  return (
    <span aria-hidden data-slot="table-columns-placeholder" className={TRIGGER}>
      <Columns3Icon aria-hidden />
      Columns
      {/* Holds the count's room, so the live button does not widen the toolbar when it arrives. */}
      <span className="invisible font-normal tabular-nums">00 of 00</span>
    </span>
  )
}

/** The tick box on the left of a row: an empty square when hidden, filled with a tick when shown, a lock when the column
 *  always shows. Clearer than a lone tick at the end, where an unticked row reads as merely unselected. */
function ColumnBox({ locked }: { locked: boolean }) {
  return (
    <span
      aria-hidden
      className={cn(
        "flex size-4 shrink-0 items-center justify-center rounded-[4px] border",
        locked
          ? "border-transparent text-muted-foreground"
          : "border-input bg-background group-data-checked:border-primary group-data-checked:bg-primary group-data-checked:text-primary-foreground",
      )}
    >
      {locked ? <LockIcon className="size-3.5" /> : <CheckIcon className="size-3 opacity-0 group-data-checked:opacity-100" strokeWidth={3} />}
    </span>
  )
}

/** The Columns menu's look, shared by every big table and the Billing Data Sheet: the button with how many columns
 *  show, then one tick box per named column in table order, then the ways back. `onReset` is left out where the
 *  starting view is every column (then "Show all columns" is that way back). */
export function ColumnsMenuView({ labels, off, locked, disabled, onToggle, onShowAll, onReset, isDefault = true, testId }: {
  labels: readonly (string | null)[]
  off: ReadonlySet<number>
  locked: ReadonlySet<number>
  /** A row that may not be unticked now (the last column shown), besides the locked ones. */
  disabled?: (i: number) => boolean
  onToggle: (i: number, show: boolean) => void
  onShowAll: () => void
  onReset?: () => void
  isDefault?: boolean
  testId?: string
}) {
  const named = labels.filter((l) => l !== null).length
  const shown = named - off.size
  return (
    <DropdownMenu>
      <DropdownMenuTrigger data-slot="table-columns" data-testid={testId} className={TRIGGER} aria-label={`Columns, ${shown} of ${named} shown`}>
        <Columns3Icon aria-hidden />
        Columns
        <span className="font-normal text-muted-foreground tabular-nums">{shown} of {named}</span>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="max-h-[min(28rem,var(--available-height))] w-72">
        <DropdownMenuGroup>
          <DropdownMenuLabel className="flex items-baseline justify-between gap-2">
            <span>Show columns</span>
            <span className="text-xs font-normal text-muted-foreground tabular-nums">{shown} of {named} shown</span>
          </DropdownMenuLabel>
          {labels.map((label, i) => label !== null && (
            <DropdownMenuCheckboxItem
              key={`${i}-${label}`}
              checked={!off.has(i)}
              disabled={locked.has(i) || (disabled?.(i) ?? false)}
              closeOnClick={false}
              // "Always shown" columns keep full colour (their label says why); any other column that can't change right
              // now (the sheet's last shown column) dims, so it does not look clickable.
              className={cn("group min-h-10 gap-2.5 pr-2.5 data-checked:font-normal [&>[data-slot=dropdown-menu-checkbox-item-indicator]]:hidden", locked.has(i) ? "data-disabled:opacity-100" : "data-disabled:opacity-50")}
              onCheckedChange={(show) => onToggle(i, show)}
            >
              <ColumnBox locked={locked.has(i)} />
              <span className="min-w-0 flex-1 truncate">{label}</span>
              {locked.has(i) && <span className="text-xs text-muted-foreground">Always shown</span>}
            </DropdownMenuCheckboxItem>
          ))}
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuItem disabled={off.size === 0} closeOnClick={false} className="min-h-10" onClick={onShowAll}>
          Show all columns
        </DropdownMenuItem>
        {onReset && (
          <DropdownMenuItem disabled={isDefault} closeOnClick={false} className="min-h-10" onClick={onReset}>
            Reset to default
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

/** A big table's Columns menu: the row name locked on, and two ways back: every column, or the starting columns. */
export function TableColumnsMenu({ columns }: { columns: TableColumns }) {
  const { labels, hidden, setHidden, reset, isDefault, locked } = columns
  return (
    <ColumnsMenuView
      labels={labels}
      off={hiddenIndexes(labels, hidden, locked)}
      locked={locked}
      onToggle={(i, show) => setHidden(toggleColumn(labels, hidden, labels[i]!, show, locked))}
      onShowAll={() => setHidden([])}
      onReset={reset}
      isDefault={isDefault}
    />
  )
}
