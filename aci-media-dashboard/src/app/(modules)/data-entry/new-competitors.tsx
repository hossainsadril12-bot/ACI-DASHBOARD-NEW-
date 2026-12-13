"use client";

import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { addingLine, firstNames, type CompetitorRow } from "./logic";

/** One TV category: its name, our brand(s) in green, the first 3 competitor names and +N more. */
function CategoryRow({ row, disabled }: { row: CompetitorRow; disabled: boolean }) {
  const [expanded, setExpanded] = useState(false);
  const { shown, more } = firstNames(row.names, expanded);
  return (
    <li className="flex min-w-0 flex-col gap-2 py-3 sm:flex-row sm:items-start sm:gap-4">
      <div className="flex min-w-0 flex-wrap items-center gap-2 sm:w-56 sm:shrink-0">
        <p className="min-w-0 text-sm font-medium break-words text-foreground">{row.category}</p>
        {row.ownBrands.map((b) => <Badge key={b} variant="success" className="max-w-full truncate" title="Our brand">{b}</Badge>)}
      </div>
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
        {shown.map((n) => <Badge key={n} variant="outline" className="max-w-full truncate font-normal" title={n}>{n}</Badge>)}
        {more > 0 && (
          <Button variant="link" size="xs" disabled={disabled} className="px-1" onClick={() => setExpanded(true)}>+{more} more</Button>
        )}
      </div>
    </li>
  );
}

/**
 * The "New competitors, by TV category" section at the top of Check before publishing: one row per ATL file with new
 * names, and one Add all for the batch. Never blocks Publish. offered: names Add all would add; adding: names Publish adds.
 */
export function NewCompetitors({ rows, offered, adding, disabled, onAddAll, onUndo }: {
  rows: CompetitorRow[]; offered: number; adding: number; disabled: boolean; onAddAll: () => void; onUndo: () => void;
}) {
  if (!rows.length) return null;
  return (
    <section aria-labelledby="new-competitors-title" className="min-w-0 rounded-xl border border-border px-4 py-3">
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <h3 id="new-competitors-title" className="min-w-0 flex-1 text-sm font-semibold text-foreground">New competitors, by TV category</h3>
        {offered > 0 && <Button size="sm" disabled={disabled} onClick={onAddAll}>Add all {offered}</Button>}
      </div>
      {adding > 0 && (
        <div className="mt-2 flex min-w-0 flex-wrap items-center gap-2 text-sm">
          <p className="min-w-0 text-emerald-700 dark:text-emerald-400">{addingLine(adding)}</p>
          <Button variant="outline" size="xs" disabled={disabled} onClick={onUndo}>Undo</Button>
        </div>
      )}
      <ul className="mt-1 min-w-0 divide-y divide-border">
        {rows.map((r) => <CategoryRow key={r.index} row={r} disabled={disabled} />)}
      </ul>
    </section>
  );
}
