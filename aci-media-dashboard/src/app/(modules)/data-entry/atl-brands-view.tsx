"use client";

import { useEffect, useRef, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { normName, oddNameReason } from "@/lib/names-normal";
import { DialogFooter } from "@/components/ui/dialog";
import { plural } from "./atl-batch";
import { OddLeftOut } from "./odd-name-mark";
import { firstNames, focusTarget } from "./logic";

/** taken: the odd names already added one by one. */
export type BrandsRow = { category: string; ours: string[]; names: string[]; taken?: string[] };

const FIRST_ROWS = 6;

const brandsLine = (total: number, ours: number) => {
  const rivals = total - ours;
  return `${ours} ${ours === 1 ? "is" : "are"} ours. ${rivals === 1 ? "1 is a competitor" : `${rivals} are competitors`}, each shown under the TV category it was found in.`;
};

/** The first 6 TV categories, and the rest behind Show (all of them once shown). */
export function splitRows(rows: BrandsRow[], showAll: boolean): { shown: BrandsRow[]; hidden: BrandsRow[] } {
  return showAll ? { shown: rows, hidden: [] } : { shown: rows.slice(0, FIRST_ROWS), hidden: rows.slice(FIRST_ROWS) };
}

/** One TV category: its name, our brands in green, the first 3 competitor names and +N more. */
export function BrandRow({ row, startExpanded = false, onAdd }: { row: BrandsRow; startExpanded?: boolean; onAdd?: (category: string, name: string) => void }) {
  const [expanded, setExpanded] = useState(startExpanded);
  const { shown, more } = firstNames(row.names, expanded);
  return (
    <li data-testid="brands-row" className="flex min-w-0 flex-col gap-2 py-3 sm:flex-row sm:items-start sm:gap-4">
      <div className="flex min-w-0 flex-wrap items-center gap-2 sm:w-56 sm:shrink-0">
        <p className="min-w-0 text-sm font-medium break-words text-foreground">{row.category}</p>
        {row.ours.map((b) => (
          <Badge key={b} variant="success" className="max-w-full truncate" title={b}><span className="sr-only">Our brand: </span>{b}</Badge>
        ))}
      </div>
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
        {shown.map((n) => {
          const taken = !!row.taken?.some((t) => normName(t) === normName(n));
          const why = taken ? null : oddNameReason(n);
          return (
            <span key={n} className="inline-flex max-w-full items-center gap-0.5">
              <Badge variant={why ? "warning" : "outline"} className="max-w-full truncate font-normal" title={why ?? n}>
                {n}{why && <span className="sr-only">, {why}</span>}
              </Badge>
              {why && onAdd && <Button variant="link" size="xs" className="px-1" aria-label={`Add ${n}`} onClick={() => onAdd(row.category, n)}>Add</Button>}
            </span>
          );
        })}
        {more > 0 && (
          <Button variant="link" size="xs" className="px-1" aria-label={`Show ${more} more for ${row.category}`} onClick={() => setExpanded(true)}>+{more} more</Button>
        )}
      </div>
    </li>
  );
}

/**
 * The brands view (frame 17): every new brand of the new TV categories, ours and competitors, and one Add all. Add all
 * and Undo each replace the other once the files are read again, so focus moves to the one that shows.
 */
export function AtlBrandsView({ rows, total, odd, leftOut = odd, ours, added, busy, readyCount, onAddAll, onUndo, onBack, onAddOne }: {
  rows: BrandsRow[]; total: number; odd: number; leftOut?: number; ours: number; added: boolean; busy: boolean; readyCount: number;
  onAddAll: () => void; onUndo: () => void; onBack: () => void; onAddOne?: (category: string, name: string) => void;
}) {
  const [showAll, setShowAll] = useState(false);
  const addRef = useRef<HTMLButtonElement>(null);
  const undoRef = useRef<HTMLButtonElement>(null);
  const pending = useRef<"undo" | "add" | null>(null);
  useEffect(() => {
    const target = focusTarget(pending.current, { offered: added ? 0 : total - odd, adding: added ? total - odd : 0, disabled: busy });
    if (!target) return;
    pending.current = null;
    (target === "undo" ? undoRef : addRef).current?.focus();
  }, [added, total, odd, busy]);
  const { shown, hidden } = splitRows(rows, showAll);
  return (
    <>
      <div className="space-y-1">
        <h3 className="font-semibold text-foreground tabular-nums">{plural(total, "new brand", "new brands")}</h3>
        <p className="text-sm text-muted-foreground">{brandsLine(total, ours)}</p>
      </div>
      <section aria-labelledby="atl-add-all-title" className="flex min-w-0 flex-col gap-3 rounded-xl border border-border bg-accent px-4 py-3 sm:flex-row sm:items-center">
        <div className="min-w-0 flex-1 space-y-0.5">
          <h4 id="atl-add-all-title" className="text-sm font-semibold text-foreground">{`Add all ${total - odd} to your list`}</h4>
          <p className="text-sm text-muted-foreground">You can rename, hide or delete any brand later in Businesses &amp; Brands.</p>
          <OddLeftOut count={leftOut} />
        </div>
        {added ? (
          <div className="flex shrink-0 items-center gap-2">
            <p role="status" className="text-sm font-medium text-success-foreground">Added.</p>
            <Button ref={undoRef} variant="outline" size="sm" disabled={busy} onClick={() => { pending.current = "add"; onUndo(); }}>Undo</Button>
          </div>
        ) : (
          <Button ref={addRef} size="sm" className="shrink-0" disabled={busy || total - odd === 0} onClick={() => { pending.current = "undo"; onAddAll(); }}>
            {`Add all ${total - odd}`}
          </Button>
        )}
      </section>
      <div className="min-w-0 space-y-1">
        <p className="text-sm text-muted-foreground">Or look through them first, category by category.</p>
        <ul aria-busy={busy} className="min-w-0 divide-y divide-border">
          {shown.map((r, i) => <BrandRow key={`${i}-${r.category}`} row={r} onAdd={busy ? undefined : onAddOne} />)}
        </ul>
        {hidden.length > 0 && (
          <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 border-t border-border pt-3 text-sm">
            <span className="font-medium text-foreground">{plural(hidden.length, "more TV category", "more TV categories")}</span>
            <span className="min-w-0 break-words text-muted-foreground">{hidden.map((r) => r.category).join(", ")}</span>
            <Button variant="link" size="xs" className="px-1" aria-label={`Show ${plural(hidden.length, "more TV category", "more TV categories")}`}
              onClick={() => setShowAll(true)}>Show</Button>
          </div>
        )}
      </div>
      <DialogFooter className="flex-wrap items-center sm:justify-between">
        <p className="text-sm text-muted-foreground tabular-nums">{`Then: ${readyCount} ready, Publish ${readyCount}.`}</p>
        <Button variant="outline" onClick={onBack}>Back</Button>
      </DialogFooter>
    </>
  );
}
