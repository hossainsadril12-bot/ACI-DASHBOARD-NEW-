"use client";

import { useLayoutEffect, useRef, useSyncExternalStore, type ReactNode } from "react";
import { ColumnsMenuView } from "@/components/ui/table-columns-menu";
import {
  SHEET_COLUMN_COUNT, SHEET_HIDE_RULES, parseSheetHidden, readSheetColumns, scopeClass, titleTotals, toggleSheetColumn, writeSheetColumns,
} from "@/lib/pages/billing-sheet-columns";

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

const NO_LOCK: ReadonlySet<number> = new Set()

/** The "Columns" button, in the shared Columns menu look: one tick per sheet column, his headings in his order. The
 *  last column shown can't be unticked. Its starting view is every column, so "Show all columns" is the way back. */
export function SheetColumnsMenu({ headings }: { headings: string[] }) {
  const hidden = useHidden();
  const last = hidden.length === SHEET_COLUMN_COUNT - 1;
  return (
    <ColumnsMenuView
      testId="bs-columns"
      labels={headings.map((h, i) => h || `Column ${i + 1}`)}
      off={new Set(hidden)}
      locked={NO_LOCK}
      disabled={(i) => last && !hidden.includes(i)}
      onToggle={(i, show) => setHidden(toggleSheetColumn(hidden, i, show))}
      onShowAll={() => setHidden([])}
    />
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
