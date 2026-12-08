import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

// The 7.2 and 7.3 loading fallbacks, shaped like their own pages (rows and a small form card; the role and the tags),
// so the page does not jump from a 4-card dashboard to a list when it streams in.

const BOX = "rounded-lg border border-border bg-card";
const BAR = "animate-pulse rounded bg-muted";

function Loading({ label, className, children }: { label: string; className: string; children: ReactNode }) {
  return (
    <div role="status" aria-label={label} className={className}>
      {children}
      <span className="sr-only">{label}…</span>
    </div>
  );
}

/** 7.2: the list of seven file rows (square, name, two lines, a tag) beside the small rate card. */
export function DataSourcesSkeleton() {
  return (
    <Loading label="Loading data sources" className="grid gap-6 lg:grid-cols-5">
      <div className={cn(BOX, "min-w-0 space-y-6 p-6 lg:col-span-3")}>
        <div className={cn(BAR, "h-5 w-48")} />
        <ul className="divide-y divide-gray-100 dark:divide-border">
          {Array.from({ length: 7 }, (_, i) => (
            <li key={i} data-skeleton="row" className="flex items-start gap-3 py-4 first:pt-0 last:pb-0">
              <span className={cn(BAR, "mt-0.5 size-4 shrink-0 rounded-[4px]")} />
              <div className="min-w-0 flex-1 space-y-2">
                <div className={cn(BAR, "h-4 w-32")} />
                <div className={cn(BAR, "h-3.5 w-3/4")} />
                <div className={cn(BAR, "h-3.5 w-1/2")} />
              </div>
              <div className={cn(BAR, "h-6 w-16 rounded-full")} />
            </li>
          ))}
        </ul>
      </div>
      <div data-skeleton="rate" className={cn(BOX, "min-w-0 space-y-4 self-start p-6 lg:col-span-2")}>
        <div className={cn(BAR, "h-5 w-52")} />
        <div className={cn(BAR, "h-3.5 w-full")} />
        <div className={cn(BAR, "h-6 w-40")} />
        <div className="flex items-end gap-3">
          <div className={cn(BAR, "h-10 w-40")} />
          <div className={cn(BAR, "h-10 w-24")} />
        </div>
      </div>
    </Loading>
  );
}

/** 7.3: the role card beside the card of section tags. */
export function MyAccessSkeleton() {
  return (
    <Loading label="Loading my access" className="grid gap-6 lg:grid-cols-2">
      <div data-skeleton="role" className={cn(BOX, "min-w-0 space-y-3 p-6")}>
        <div className={cn(BAR, "h-5 w-24")} />
        <div className={cn(BAR, "h-8 w-28")} />
        <div className={cn(BAR, "h-4 w-full")} />
      </div>
      <div className={cn(BOX, "min-w-0 space-y-4 p-6")}>
        <div className={cn(BAR, "h-5 w-44")} />
        <div className="flex flex-wrap gap-2">
          {Array.from({ length: 12 }, (_, i) => (
            <span key={i} data-skeleton="tag" className={cn(BAR, "h-6 rounded-full", i % 3 === 0 ? "w-40" : i % 3 === 1 ? "w-28" : "w-36")} />
          ))}
        </div>
      </div>
    </Loading>
  );
}
