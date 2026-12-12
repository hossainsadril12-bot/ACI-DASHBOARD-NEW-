import * as React from "react"
import { cn } from "cn"

// The plain table parts. No "use client" and no hooks: a server page renders them on the server, so the client
// `Table` (table-root.tsx) gets plain thead, tbody and tr elements it can count for the search toolbar's first HTML.
// From a "use client" module they would reach `Table` as client references it cannot see into.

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

/** A row's own hover tint, only outside a gliding table (`data-row-glide`, set by `Table`): there the one gliding
 *  highlight shows the hover, and a second, instant tint would flash out of step with it. CSS, not a context: these
 *  parts are server-safe and have no hooks (a server page renders them before `Table` sees them). */
const ROW_HOVER_BG = "not-in-data-[row-glide]:hover:bg-muted/60"

/** A caller's own `hover:bg-*` (a header's `hover:bg-transparent`, a selected row's tint) replaces the default, as `cn`
 *  merged it before the glide: the default's `not-in-data-[row-glide]:` variant is as specific and comes later in the
 *  CSS, so kept beside it, it would always win. */
const ownsHover = (className: string | undefined) => className?.split(/\s+/).some((c) => c.startsWith("hover:bg-")) ?? false

function TableRow({ className, children, ...props }: React.ComponentProps<"tr">) {
  return (
    <tr
      data-slot="table-row"
      className={cn(
        "border-b border-border transition-colors has-aria-expanded:bg-muted/50 data-[state=selected]:bg-muted",
        !ownsHover(className) && ROW_HOVER_BG,
        className
      )}
      {...props}
    >
      {children}
      <PhoneMoreCell />
    </tr>
  )
}

/** The phone card's Show all control, last in every row. Hidden at every size (`hidden`): the card CSS in globals.css
 *  shows it only on a phone card that has more fields (`data-phone-more`, written by `Table`). CSS only, no state, so
 *  it works on server-rendered rows: a visually hidden checkbox with its own name, and a 44 px button face whose words
 *  come from CSS, so the row's text (what search, copy and tests read) is unchanged. Never a column: `columnCount` and
 *  the phone labels skip it, and a header row's copy stays hidden with the header. */
function PhoneMoreCell() {
  return (
    <td data-slot="phone-more" className="hidden">
      <label className="relative block cursor-pointer">
        <input type="checkbox" aria-label="Show all fields" className="peer sr-only" />
        <span
          aria-hidden
          className="flex h-11 w-full items-center justify-center rounded-lg border border-border bg-background text-sm font-medium text-foreground transition-colors hover:bg-muted peer-focus-visible:border-ring peer-focus-visible:ring-3 peer-focus-visible:ring-ring/20 before:content-['Show_all'] peer-checked:before:content-['Show_less']"
        />
      </label>
    </td>
  )
}

function TableHead({ className, ...props }: React.ComponentProps<"th">) {
  return (
    <th
      data-slot="table-head"
      className={cn(
        // The last cell's rounding: the last cell but the phone Show all cell (always last, and hidden), so not `last:`.
        "h-10 border-y border-border bg-muted px-3 text-left align-middle text-xs font-semibold whitespace-nowrap text-muted-foreground first:rounded-l-md first:border-l [&:not(:has(~:not([data-slot=phone-more])))]:rounded-r-md [&:not(:has(~:not([data-slot=phone-more])))]:border-r [&:has([role=checkbox])]:pr-0",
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
  TableHeader,
  TableBody,
  TableFooter,
  TableHead,
  TableRow,
  TableCell,
  TableCaption,
}
