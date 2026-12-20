"use client";

import { useEffect, useRef, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { oddNameReason } from "@/lib/names-normal";
import { OddLeftOut } from "./odd-name-mark";
import { addingLine, firstNames, focusTarget, type CompetitorRow } from "./logic";

/** One TV category: its name, our brand(s) in green, the first 3 competitor names and +N more. */
function CategoryRow({ row, disabled }: { row: CompetitorRow; disabled: boolean }) {
  const [expanded, setExpanded] = useState(false);
  const { shown, more } = firstNames(row.names, expanded);
  return (
    <li className="flex min-w-0 flex-col gap-2 py-3 sm:flex-row sm:items-start sm:gap-4">
      <div className="flex min-w-0 flex-wrap items-center gap-2 sm:w-56 sm:shrink-0">
        <p className="min-w-0 text-sm font-medium break-words text-foreground">{row.category}</p>
        {row.ownBrands.map((b) => (
          <Badge key={b} variant="success" className="max-w-full truncate" title={b}><span className="sr-only">Our brand: </span>{b}</Badge>
        ))}
      </div>
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
        {shown.map((n) => {
          const why = oddNameReason(n);
          return (
            <Badge key={n} variant={why ? "warning" : "outline"} className="max-w-full truncate font-normal" title={why ?? n}>
              {n}{why && <span className="sr-only">, {why}</span>}
            </Badge>
          );
        })}
        {more > 0 && (
          <Button variant="link" size="xs" disabled={disabled} className="px-1" aria-label={`Show ${more} more for ${row.category}`}
            onClick={() => setExpanded(true)}>+{more} more</Button>
        )}
      </div>
    </li>
  );
}

/**
 * The "New competitors, by TV category" section at the top of Check before publishing: one row per ATL file with new
 * names, and one Add all for the batch. Never blocks Publish. offered: names Add all would add; adding: names Publish adds.
 * Add all and Undo each replace the other once the files are read again, so focus moves to the one that shows.
 */
export function NewCompetitors({ rows, offered, odd, adding, disabled, onAddAll, onUndo }: {
  rows: CompetitorRow[]; offered: number; odd: number; adding: number; disabled: boolean; onAddAll: () => void; onUndo: () => void;
}) {
  const addRef = useRef<HTMLButtonElement>(null);
  const undoRef = useRef<HTMLButtonElement>(null);
  const pending = useRef<"undo" | "add" | null>(null);
  useEffect(() => {
    const target = focusTarget(pending.current, { offered, adding, disabled });
    if (!target) return;
    pending.current = null;
    (target === "undo" ? undoRef : addRef).current?.focus();
  }, [offered, adding, disabled]);
  if (!rows.length) return null;
  return (
    <section aria-labelledby="new-competitors-title" className="min-w-0 rounded-xl border border-border px-4 py-3">
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <h3 id="new-competitors-title" className="min-w-0 flex-1 text-sm font-semibold text-foreground">New competitors, by TV category</h3>
        {offered > 0 && (
          <Button ref={addRef} size="sm" disabled={disabled} onClick={() => { pending.current = "undo"; onAddAll(); }}>Add all {offered}</Button>
        )}
      </div>
      <OddLeftOut count={odd} />
      {adding > 0 && (
        <div className="mt-2 flex min-w-0 flex-wrap items-center gap-2 text-sm">
          <p role="status" className="min-w-0 text-emerald-700 dark:text-emerald-400">{addingLine(adding)}</p>
          <Button ref={undoRef} variant="outline" size="xs" disabled={disabled} onClick={() => { pending.current = "add"; onUndo(); }}>Undo</Button>
        </div>
      )}
      <ul className="mt-1 min-w-0 divide-y divide-border">
        {rows.map((r) => <CategoryRow key={r.index} row={r} disabled={disabled} />)}
      </ul>
    </section>
  );
}
