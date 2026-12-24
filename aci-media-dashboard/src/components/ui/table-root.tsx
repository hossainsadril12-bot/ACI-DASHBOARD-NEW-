"use client"

import * as React from "react"
import { SearchIcon, XIcon } from "lucide-react"
import { motion, useReducedMotion } from "motion/react"
import { cn } from "cn"
import { HIDDEN, nextHover } from "./animated-sidebar-utils/hover-box"
import { Input } from "./input"
import { glidesOnRow, ignoresPointer, rowBoxIn, rowFacts, rowGlideAnimate, rowGlideTransition } from "./table-hover"
import { COL_HIDDEN, DEFAULT_PHONE_KEYS, PHONE_QUERY, ROW_KEYS, ROW_TITLE, changesRows, watchPhoneTable, type PhoneKeys, type PhoneOptions } from "./table-phone"
import {
  columnCount,
  liveMessage,
  noMatchText,
  normalise,
  searchTable,
  showsSearch,
} from "./table-search"
import { TableBody, TableCaption, TableFooter, TableHead, TableHeader, TableRow } from "./table-parts"
import { isBigTable } from "./table-columns"
import { TableColumnsMenu, TableColumnsPlaceholder, useTableColumns, type TableColumns } from "./table-columns-menu"

/** No `ref`: the scroll box's ref is the table's own (it places the gliding highlight), so a caller's would be dropped. */
type ContainerProps = Omit<React.ComponentProps<"div">, "ref"> & {
  [key: `data-${string}`]: string | undefined
}

type TableProps = React.ComponentProps<"table"> & {
  /** The search field above a long table. On by default; turn it off with a one-line reason. */
  search?: boolean
  searchLabel?: string
  /** Props for the scroll box around the table, e.g. a focusable region with its own max height. The search
   *  toolbar stays outside it, so it never scrolls away. */
  container?: ContainerProps
  /** Phone cards (under 640 px): the columns on the card face. `{ keys: "all" }` for edit tables; omitted, the first 5
   *  columns after the title. `title`: the column whose cell is the card title (the first when omitted). */
  phone?: PhoneOptions
  /** The Columns menu, on by default for a big table (BIG_TABLE_COLUMNS; owner, 13 Dec). Off for a table with its own. */
  columns?: boolean
  /** The headings a big table starts without (its less-used columns); the reader can tick them back in. */
  hiddenColumns?: readonly string[]
}

const EMPTY_SLOT = "table-search-empty"
const noSubscribe = () => () => {}
const BODY_ROWS = `:scope > tbody:not([data-slot=${EMPTY_SLOT}]) > tr`
const SECTIONS: unknown[] = ["thead", "tfoot", "caption", "colgroup"]

/** The phone keys as a stable string, so a caller's inline `phone={{ keys: [...] }}` does not re-run the effect. */
const keysId = (keys: PhoneKeys) => (keys === "all" ? "all" : keys.join(","))
const keysFrom = (id: string): PhoneKeys => (id === "all" ? "all" : id ? id.split(",").map(Number) : [])

/** Body rows counted from the children, so the toolbar is in the first HTML. A section is a part (`TableBody`, from a
 *  client caller) or a plain element (`tbody`: what a server page passes, its parts already rendered on the server).
 *  Every element in a body is a row (a row component too), except a Fragment, whose children are counted instead, and
 *  a row marked `data-total-row` (on a plain `tr`, or on a row component's own props). Null when a body (or a section)
 *  comes from another component: then the rows are counted in the DOM after mount. */
function bodyRowCount(children: React.ReactNode): number | null {
  let count: number | null = null
  for (const child of React.Children.toArray(children)) {
    if (!React.isValidElement(child)) continue
    if (child.type === TableHeader || child.type === TableFooter || child.type === TableCaption || SECTIONS.includes(child.type)) continue
    if (child.type !== TableBody && child.type !== "tbody") return null
    count = (count ?? 0) + rowsIn((child.props as { children?: React.ReactNode }).children)
  }
  return count
}

/** Flattened elements, a Fragment's children in its place. */
function elementsIn(nodes: React.ReactNode): React.ReactElement<Record<string, unknown>>[] {
  return React.Children.toArray(nodes).flatMap((n) => {
    if (!React.isValidElement<Record<string, unknown>>(n)) return []
    return n.type === React.Fragment ? elementsIn(n.props.children as React.ReactNode) : [n]
  })
}

/** The header's column count from the children (its first row spans every column), so a big table's toolbar is in the
 *  first HTML and the table does not jump when the Columns menu mounts. Null when the header comes from another
 *  component: then only the DOM can tell, after mount. */
export function headerColumnCount(children: React.ReactNode): number | null {
  const head = elementsIn(children).find((c) => c.type === TableHeader || c.type === "thead")
  if (!head) return null
  const row = elementsIn(head.props.children as React.ReactNode)[0]
  if (!row || (row.type !== TableRow && row.type !== "tr")) return null
  // Only header cells count. From a server page the parts arrive already rendered (th, td), and a client cell may still
  // be a lazy reference, so anything else (the Show all cell, a custom cell) is passed over: an undercount only means
  // the toolbar comes in after mount, as before.
  let count = 0
  for (const cell of elementsIn(row.props.children as React.ReactNode)) {
    if (cell.type !== TableHead && cell.type !== "th") continue
    count += Number(cell.props.colSpan) || 1
  }
  return count
}

function rowsIn(nodes: React.ReactNode): number {
  let count = 0
  for (const row of React.Children.toArray(nodes)) {
    if (!React.isValidElement(row)) continue
    const props = row.props as Record<string, unknown> & { children?: React.ReactNode }
    if (row.type === React.Fragment) count += rowsIn(props.children)
    else if (props["data-total-row"] === undefined) count++
  }
  return count
}

/** The table's children with the "No rows match" body placed before the tfoot (a tbody may not follow a tfoot), or
 *  last when there is none. `empty` carries its own key; the children keep the keys `Children.toArray` gives them. */
function withEmptyBody(children: React.ReactNode, empty: React.ReactNode): React.ReactNode[] {
  const parts = React.Children.toArray(children)
  const foot = parts.findIndex((c) => React.isValidElement(c) && (c.type === TableFooter || c.type === "tfoot"))
  const cut = foot < 0 ? parts.length : foot
  return [...parts.slice(0, cut), empty, ...parts.slice(cut)]
}

/** The body row under the pointer, for the gliding highlight: the row, `null` when the pointer is on a row the
 *  highlight never takes (a header, total, opted-out, hidden or "No rows match" row: it fades out), or `undefined`
 *  when it is on no row at all (a gap: it stays). */
function hoverRow(table: HTMLTableElement, target: EventTarget | null): HTMLTableRowElement | null | undefined {
  if (!(target instanceof Element)) return undefined
  const row = target.closest("tr")
  if (!row || !table.contains(row)) return undefined
  return glidesOnRow(rowFacts(row, table)) ? row : null
}

function Table({
  className,
  search = true,
  searchLabel = "Search table",
  container,
  phone,
  columns: columnsOn = true,
  hiddenColumns,
  children,
  onPointerOver,
  onPointerMove,
  onPointerLeave,
  ...props
}: TableProps) {
  const tableRef = React.useRef<HTMLTableElement>(null)
  const columns = useTableColumns(tableRef, columnsOn, phone?.title ?? 0, hiddenColumns)
  // Known big from the children: the toolbar (and a stand-in Columns button) is there from the first paint.
  const bigFromChildren = columnsOn && isBigTable(headerColumnCount(children) ?? 0)
  const mounted = React.useSyncExternalStore(noSubscribe, () => true, () => false)
  const columnsPending = bigFromChildren && !mounted
  const boxRef = React.useRef<HTMLDivElement>(null)
  const reduce = useReducedMotion() ?? false
  // One highlight per table glides between the body rows (the sidebar's state machine and timing): placed and faded
  // in when it appears, sprung between rows, faded out when the pointer leaves the table; instant with reduced motion.
  const [hover, setHover] = React.useState(HIDDEN)
  const [width, setWidth] = React.useState(0)
  const hideHover = () => setHover((prev) => nextHover(prev, null))
  // The box scrolled under a resting pointer: the highlight hid. The next pointer move over a row brings it back,
  // without the pointer having to enter another element. Moves do no work otherwise.
  const scrolled = React.useRef(false)

  // The row under the pointer: highlight it, or hide the highlight (a row it never takes). A gap keeps it.
  const follow = (event: React.PointerEvent<HTMLTableElement>) => {
    const box = boxRef.current
    if (!box || ignoresPointer(event.pointerType)) return
    const row = hoverRow(event.currentTarget, event.target)
    if (row === undefined) return
    scrolled.current = false
    if (row === null) return hideHover()
    const next = rowBoxIn(
      row.getBoundingClientRect(),
      box.getBoundingClientRect(),
      { top: box.scrollTop, left: box.scrollLeft },
      { top: box.clientTop, left: box.clientLeft }
    )
    setWidth(next.width)
    setHover((prev) => nextHover(prev, next))
  }
  // Phone cards: label the body cells from the header and mark the key fields while the phone query matches, and
  // again whenever rows change. A layout effect, so a phone never paints the cards unlabelled after hydration.
  const phoneKeys = keysId(phone?.keys ?? DEFAULT_PHONE_KEYS)
  const phoneTitle = phone?.title ?? 0
  React.useLayoutEffect(() => {
    const table = tableRef.current
    if (!table) return
    return watchPhoneTable(table, keysFrom(phoneKeys), {
      media: typeof window.matchMedia === "function" ? window.matchMedia(PHONE_QUERY) : null,
      observe: (apply) => {
        const observer = new MutationObserver((records) => { if (changesRows(records)) apply() })
        // characterData: a header's (or a cell's) text changed in place relabels the cards. attributes, filtered: a
        // row's own keys or title changed in place relabels its card, and so does a column the Columns menu hid or
        // showed (it decides whether Show all has anything to show). The phone code writes other attributes, so no loop.
        // A Show all tap's own words are not a row change (changesRows), here or in the search below.
        observer.observe(table, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: [ROW_KEYS, ROW_TITLE, COL_HIDDEN] })
        return () => observer.disconnect()
      },
    }, phoneTitle)
  }, [phoneKeys, phoneTitle])

  const [query, setQuery] = React.useState("")
  const [measured, setMeasured] = React.useState<number | null>(null)
  const [found, setFound] = React.useState({ shown: 0, total: 0, columns: 1 })
  const on = showsSearch(measured ?? (search ? bodyRowCount(children) : null), search)
  // The toolbar went away (search turned off, or the table shrank to SEARCH_MIN_ROWS or fewer): drop its query, so it
  // does not come back with the toolbar. Set during render, React's pattern for state that follows other state.
  if (!on && query !== "") setQuery("")
  const active = on ? query : ""

  React.useEffect(() => {
    const table = tableRef.current
    if (!search || !table) return
    // The cleanup unhides every row the filter hid, so turning `search` off never leaves rows hidden.
    return searchTable(() => Array.from(table.querySelectorAll<HTMLTableRowElement>(BODY_ROWS)), active, {
      // The row being edited is never hidden under the cursor; nor is a row added after the query was typed.
      focused: () => document.activeElement,
      // Rows added, removed or re-rendered: filter again. Our own `hidden` writes are attributes, so they do not loop.
      observe: (apply) => {
        const observer = new MutationObserver((records) => { if (changesRows(records)) apply() })
        observer.observe(table, { childList: true, subtree: true, characterData: true })
        return () => observer.disconnect()
      },
      report: ({ count, shown, total }) => {
        setMeasured(count)
        const columns = columnCount(Array.from(table.rows).filter((r) => r.parentElement?.dataset.slot !== EMPTY_SLOT))
        setFound((was) => (was.shown === shown && was.total === total && was.columns === columns ? was : { shown, total, columns }))
      },
    })
  }, [search, active])

  return (
    <>
      {(on || columns || columnsPending) && (
        <TableSearchField
          search={on}
          columns={columns}
          columnsPending={columnsPending}
          label={searchLabel}
          query={query}
          onQueryChange={(next) => {
            // The filter moves the rows under a resting pointer: drop the highlight rather than leave it on a stale row.
            setQuery(next)
            hideHover()
          }}
          shown={found.shown}
          total={found.total}
        />
      )}
      <div
        data-slot="table-container"
        {...container}
        ref={boxRef}
        onScroll={(event) => {
          container?.onScroll?.(event)
          // A row scrolled under a sticky header must not carry the highlight over it; the next row entered brings it back.
          hideHover()
          scrolled.current = true
        }}
        className={cn("relative w-full overflow-x-auto", container?.className)}
      >
        <table
          data-slot="table"
          data-row-glide=""
          className={cn("w-full caption-bottom text-sm", className)}
          {...props}
          ref={tableRef}
          onPointerOver={(event) => {
            onPointerOver?.(event)
            follow(event)
          }}
          onPointerMove={(event) => {
            onPointerMove?.(event)
            if (scrolled.current) follow(event)
          }}
          onPointerLeave={(event) => {
            onPointerLeave?.(event)
            hideHover()
          }}
        >
          {withEmptyBody(
            children,
            normalise(active) && found.shown === 0 ? (
              <TableSearchEmpty key={EMPTY_SLOT} query={active} colSpan={found.columns} />
            ) : null
          )}
        </table>
        {/* After the table, so the table stays the box's first child. Its z-index sets where it paints: above the sticky
            cells (z-10), so a frozen column lights up with its row, and under the sticky headers (z-20). A light tint,
            so every row keeps its own colours; no pointer events, so every click reaches the row. */}
        <motion.div
          aria-hidden
          data-slot="table-row-hover"
          initial={false}
          animate={rowGlideAnimate(hover.box)}
          transition={rowGlideTransition(reduce, hover.appear)}
          style={{ width }}
          className="pointer-events-none absolute top-0 left-0 z-15 bg-foreground/[0.04] dark:bg-foreground/[0.08]"
        />
      </div>
    </>
  )
}

/** The toolbar above a long table: the search field, its clear button and the polite live count. */
function TableSearchField({
  search = true,
  columns = null,
  columnsPending = false,
  label,
  query,
  onQueryChange,
  shown,
  total,
}: {
  /** False: a big table under the search's row count still gets its Columns menu, without the field. */
  search?: boolean
  columns?: TableColumns | null
  /** Before mount, on a table known big from its children: an inert Columns button holds the place. */
  columnsPending?: boolean
  label: string
  query: string
  onQueryChange: (query: string) => void
  shown: number
  total: number
}) {
  const inputRef = React.useRef<HTMLInputElement>(null)
  return (
    <div data-slot="table-search" className="flex justify-end gap-2 pb-3">
      {columns ? <TableColumnsMenu columns={columns} /> : columnsPending && <TableColumnsPlaceholder />}
      {search && (
      <div className="relative w-full sm:w-64">
        <SearchIcon
          aria-hidden
          className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
        />
        <Input
          ref={inputRef}
          type="search"
          aria-label={label}
          placeholder="Search…"
          autoComplete="off"
          value={query}
          onChange={(e) => onQueryChange(e.currentTarget.value)}
          className={cn(
            "pl-9 [&::-webkit-search-cancel-button]:appearance-none",
            // A phone's 44 px clear button needs more room, so typed text never runs under it.
            query && "pr-9 max-sm:pr-12"
          )}
        />
        {query && (
          <button
            type="button"
            aria-label="Clear search"
            onClick={() => {
              onQueryChange("")
              inputRef.current?.focus()
            }}
            className="absolute top-1/2 right-1.5 inline-flex size-7 -translate-y-1/2 max-sm:right-0 max-sm:size-11 items-center justify-center rounded-md text-muted-foreground transition-colors outline-none hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/20"
          >
            <XIcon aria-hidden className="size-4" />
          </button>
        )}
        <span aria-live="polite" className="sr-only">
          {liveMessage(shown, total, query)}
        </span>
      </div>
      )}
    </div>
  )
}

/** The one full-width row shown when no row matches. Its own tbody, so it never mixes with the table's rows.
 *  `table-cell!`: a Columns menu hides a column with `tr>:nth-child(n)`, which would hide this lone cell too. */
function TableSearchEmpty({ query, colSpan }: { query: string; colSpan: number }) {
  return (
    <tbody data-slot={EMPTY_SLOT}>
      <tr>
        <td
          colSpan={colSpan}
          className="table-cell! px-3 py-6 text-center text-sm whitespace-normal text-muted-foreground"
        >
          {noMatchText(query)}
        </td>
      </tr>
    </tbody>
  )
}

export { Table, TableSearchField, TableSearchEmpty, withEmptyBody }
