"use client";

import { useLayoutEffect, useRef, useSyncExternalStore, type ReactNode } from "react";
import { buttonVariants } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import {
  SHEET_COLUMN_COUNT, SHEET_HIDE_RULES, parseSheetHidden, readSheetColumns, scopeClass, titleTotals, toggleSheetColumn, writeSheetColumns,
} from "@/lib/pages/billing-sheet-columns";
import { cn } from "@/lib/utils";

// The 5.3 Columns menu and the scope around the table that hides the unticked columns. The ticks live in this browser
// (localStorage). They are read on the client only, so the server render and the first paint show every column; a
// browser that refuses storage keeps the ticks for this page and is back on every column after a reload.

const listeners = new Set<() => void>();
const NONE: number[] = [];
let cached: { raw: string | null; hidden: number[] } | null = null;
let unstored: number[] | null = null;

const browserStorage = (): Storage | null => {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
};
/** The same array while the stored value is unchanged, as useSyncExternalStore needs. */
function hiddenNow(): number[] {
  if (unstored) return unstored;
  const raw = readSheetColumns(browserStorage());
  if (!cached || cached.raw !== raw) cached = { raw, hidden: parseSheetHidden(raw) };
  return cached.hidden;
}
function subscribe(onChange: () => void): () => void {
  listeners.add(onChange);
  window.addEventListener("storage", onChange);
  return () => {
    listeners.delete(onChange);
    window.removeEventListener("storage", onChange);
  };
}
function setHidden(hidden: number[]): void {
  unstored = writeSheetColumns(browserStorage(), hidden) ? null : hidden;
  listeners.forEach((f) => f());
}
const useHidden = () => useSyncExternalStore(subscribe, hiddenNow, () => NONE);

/** The "Columns" button: one tick per sheet column, his headings in his order. The last column shown can't be unticked. */
export function SheetColumnsMenu({ headings }: { headings: string[] }) {
  const hidden = useHidden();
  const last = hidden.length === SHEET_COLUMN_COUNT - 1;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger data-testid="bs-columns" className={cn(buttonVariants({ variant: "outline", size: "lg" }))}>Columns</DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64">
        {headings.map((h, i) => {
          const on = !hidden.includes(i);
          return (
            <DropdownMenuCheckboxItem key={i} checked={on} disabled={on && last} className="min-h-10"
              onCheckedChange={(next) => setHidden(toggleSheetColumn(hidden, i, next))}>
              {h || `Column ${i + 1}`}
            </DropdownMenuCheckboxItem>
          );
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** Wraps the table: its rules hide the Nth heading and cell of every row while it carries `bs-hide-N`. On a phone the
 *  totals card's title follows the label column (titleTotals), before paint. */
export function SheetColumnsScope({ children }: { children: ReactNode }) {
  const hidden = useHidden();
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    titleTotals(ref.current, hidden);
  }, [hidden]);
  return <div ref={ref} data-testid="bs-scope" className={[SHEET_HIDE_RULES, scopeClass(hidden)].filter(Boolean).join(" ")}>{children}</div>;
}
