"use client"

import * as React from "react"
import { SearchIcon, XIcon } from "lucide-react"
import { cn } from "cn"
import { Input } from "./input"
import {
  columnCount,
  liveMessage,
  noMatchText,
  normalise,
  searchTable,
  showsSearch,
} from "./table-search"

type ContainerProps = React.ComponentProps<"div"> & {
  [key: `data-${string}`]: string | undefined
}

type TableProps = React.ComponentProps<"table"> & {
  /** The search field above a long table. On by default; turn it off with a one-line reason. */
  search?: boolean
  searchLabel?: string
  /** Props for the scroll box around the table, e.g. a focusable region with its own max height. The search
   *  toolbar stays outside it, so it never scrolls away. */
  container?: ContainerProps
}

const EMPTY_SLOT = "table-search-empty"
const BODY_ROWS = `:scope > tbody:not([data-slot=${EMPTY_SLOT}]) > tr`
const SECTIONS: unknown[] = ["thead", "tfoot", "caption", "colgroup"]

/** Body rows counted from the children, so the toolbar is in the first HTML. Every element in a body is a row (a row
 *  component too), except a Fragment, whose children are counted instead, and a row marked `data-total-row`. Null when
 *  a body (or a section) comes from another component: then the rows are counted in the DOM after mount. */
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

function Table({
  className,
  search = true,
  searchLabel = "Search table",
  container,
  children,
  ...props
}: TableProps) {
  const tableRef = React.useRef<HTMLTableElement>(null)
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
        const observer = new MutationObserver(apply)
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
      {on && (
        <TableSearchField
          label={searchLabel}
          query={query}
          onQueryChange={setQuery}
          shown={found.shown}
          total={found.total}
        />
      )}
      <div
        data-slot="table-container"
        {...container}
        className={cn("relative w-full overflow-x-auto", container?.className)}
      >
        <table
          data-slot="table"
          className={cn("w-full caption-bottom text-sm", className)}
          {...props}
          ref={tableRef}
        >
          {withEmptyBody(
            children,
            normalise(active) && found.shown === 0 ? (
              <TableSearchEmpty key={EMPTY_SLOT} query={active} colSpan={found.columns} />
            ) : null
          )}
        </table>
      </div>
    </>
  )
}

/** The toolbar above a long table: the search field, its clear button and the polite live count. */
function TableSearchField({
  label,
  query,
  onQueryChange,
  shown,
  total,
}: {
  label: string
  query: string
  onQueryChange: (query: string) => void
  shown: number
  total: number
}) {
  const inputRef = React.useRef<HTMLInputElement>(null)
  return (
    <div data-slot="table-search" className="flex justify-end pb-3">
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
            query && "pr-9"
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
            className="absolute top-1/2 right-1.5 inline-flex size-7 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground transition-colors outline-none hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/20"
          >
            <XIcon aria-hidden className="size-4" />
          </button>
        )}
        <span aria-live="polite" className="sr-only">
          {liveMessage(shown, total, query)}
        </span>
      </div>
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

function TableHeader({ className, ...props }: React.ComponentProps<"thead">) {
  return (
    <thead
      data-slot="table-header"
      className={cn("[&_tr]:border-b-0", className)}
      {...props}
    />
  )
}

function TableBody({ className, ...props }: React.ComponentProps<"tbody">) {
  return (
    <tbody
      data-slot="table-body"
      className={cn("[&_tr:last-child]:border-0", className)}
      {...props}
    />
  )
}

function TableFooter({ className, ...props }: React.ComponentProps<"tfoot">) {
  return (
    <tfoot
      data-slot="table-footer"
      className={cn(
        "border-t bg-muted/50 font-medium [&>tr]:last:border-b-0",
        className
      )}
      {...props}
    />
  )
}

function TableRow({ className, ...props }: React.ComponentProps<"tr">) {
  return (
    <tr
      data-slot="table-row"
      className={cn(
        "border-b border-border transition-colors hover:bg-muted/60 has-aria-expanded:bg-muted/50 data-[state=selected]:bg-muted",
        className
      )}
      {...props}
    />
  )
}

function TableHead({ className, ...props }: React.ComponentProps<"th">) {
  return (
    <th
      data-slot="table-head"
      className={cn(
        "h-10 border-y border-border bg-muted px-3 text-left align-middle text-xs font-semibold whitespace-nowrap text-muted-foreground first:rounded-l-md first:border-l last:rounded-r-md last:border-r [&:has([role=checkbox])]:pr-0",
        className
      )}
      {...props}
    />
  )
}

function TableCell({ className, ...props }: React.ComponentProps<"td">) {
  return (
    <td
      data-slot="table-cell"
      className={cn(
        "px-3 py-3 align-middle whitespace-nowrap tabular-nums [&:has([role=checkbox])]:pr-0",
        className
      )}
      {...props}
    />
  )
}

function TableCaption({
  className,
  ...props
}: React.ComponentProps<"caption">) {
  return (
    <caption
      data-slot="table-caption"
      className={cn("mt-4 text-sm text-muted-foreground", className)}
      {...props}
    />
  )
}

export {
  Table,
  TableHeader,
  TableBody,
  TableFooter,
  TableHead,
  TableRow,
  TableCell,
  TableCaption,
  TableSearchField,
  TableSearchEmpty,
  withEmptyBody,
}
