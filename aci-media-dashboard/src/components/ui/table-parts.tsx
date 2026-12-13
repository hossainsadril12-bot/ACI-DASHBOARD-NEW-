import * as React from "react"
import { cn } from "cn"
import { PhoneMoreCell } from "./phone-more-client"

// The plain table parts. No "use client" and no hooks: a server page renders them on the server, so the client
// `Table` (table-root.tsx) gets plain thead, tbody and tr elements it can count for the search toolbar's first HTML.
// From a "use client" module they would reach `Table` as client references it cannot see into. Only the phone Show
// all cell a `TableRow` ends with is a client component (phone-more-client.tsx): its words follow its checkbox.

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

// scope="col": every header row (a `TableRow`) ends with the hidden phone Show all td, and Chromium reads a th followed
// by a td as a row header unless its scope says otherwise. A caller can still pass its own scope.
function TableHead({ className, ...props }: React.ComponentProps<"th">) {
  return (
    <th
      data-slot="table-head"
      scope="col"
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
