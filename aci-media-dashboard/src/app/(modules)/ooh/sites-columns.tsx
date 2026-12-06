"use client";

import { useSyncExternalStore, type ReactNode } from "react";
import { buttonVariants } from "@/components/ui/button";
import {
  DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  OOH_COLUMN_IDS, OOH_DEFAULT_HIDDEN, OOH_HIDE_RULES, oohScopeClass, parseOohHidden, readOohColumns, toggleOohColumn, writeOohColumns,
  type OohColumnId,
} from "@/lib/pages/ooh-site-columns";
import { cn } from "@/lib/utils";

// The 2.3 Columns menu and the scope around the table that hides the unticked columns. The ticks live in this browser
// (localStorage), read on the client only; the server render shows the default set. A browser that refuses storage
// keeps the ticks for this page and is back on the default after a reload.

const listeners = new Set<() => void>();
const DEFAULT: OohColumnId[] = parseOohHidden(null);
let cached: { raw: string | null; hidden: OohColumnId[] } | null = null;
let unstored: OohColumnId[] | null = null;

const browserStorage = (): Storage | null => {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
};
/** The same array while the stored value is unchanged, as useSyncExternalStore needs. */
function hiddenNow(): OohColumnId[] {
  if (unstored) return unstored;
  const raw = readOohColumns(browserStorage());
  if (!cached || cached.raw !== raw) cached = { raw, hidden: parseOohHidden(raw) };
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
function setHidden(hidden: OohColumnId[]): void {
  unstored = writeOohColumns(browserStorage(), hidden) ? null : hidden;
  listeners.forEach((f) => f());
}
const useHidden = () => useSyncExternalStore(subscribe, hiddenNow, () => DEFAULT);

/** The "Columns" button: one tick per column that can be hidden, and a way back to the default set. */
export function OohColumnsMenu({ labels }: { labels: Record<OohColumnId, string> }) {
  const hidden = useHidden();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger data-testid="ooh-columns" className={cn(buttonVariants({ variant: "outline", size: "sm" }))}>Columns</DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60">
        {OOH_COLUMN_IDS.map((id) => (
          <DropdownMenuCheckboxItem key={id} checked={!hidden.includes(id)} className="min-h-10"
            onCheckedChange={(next) => setHidden(toggleOohColumn(hidden, id, next))}>
            {labels[id]}
          </DropdownMenuCheckboxItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuItem className="min-h-10" onClick={() => setHidden([...OOH_DEFAULT_HIDDEN])}>Show default columns</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** Wraps the table: its rules hide the Nth heading and cell of every row while it carries `oc-hide-<id>`. */
export function OohColumnsScope({ children }: { children: ReactNode }) {
  const hidden = useHidden();
  return <div data-testid="ooh-columns-scope" className={cn(OOH_HIDE_RULES, oohScopeClass(hidden))}>{children}</div>;
}
