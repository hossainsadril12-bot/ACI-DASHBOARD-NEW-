import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DialogFooter } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { footNote, plural, statusCounts, type AtlLine, type AtlStatus } from "./atl-batch";

const PILL: Record<AtlStatus, { label: string; variant: "success" | "warning" | "danger" }> = {
  ready: { label: "Ready", variant: "success" },
  needs: { label: "Needs you", variant: "warning" },
  blocked: { label: "Can't publish", variant: "danger" },
};

/** One file's row: its category and pill, rows and month, then Sort it (needs you) or the reason and Remove (can't publish). */
export function AtlLineRow({ line: l, busy, onSort, onRemove }: { line: AtlLine; busy: boolean; onSort: () => void; onRemove: (index: number) => void }) {
  return (
    <li data-testid="atl-line" data-status={l.status}
      className="flex min-w-0 flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:gap-4">
      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <p className="min-w-0 text-sm font-medium break-words text-foreground">{l.category}</p>
          <Badge variant={PILL[l.status].variant}>{PILL[l.status].label}</Badge>
        </div>
        <p className="text-xs text-muted-foreground tabular-nums">
          {plural(l.rows, "row", "rows")}{l.month && ` · ${l.month}`}
        </p>
        {l.status === "needs" && l.newNames > 0 && (
          <p className="text-sm text-foreground">{plural(l.newNames, "new brand to check", "new brands to check")}</p>
        )}
        {l.status === "blocked" && l.reason && <p className="text-sm break-words text-danger-foreground">{l.reason}</p>}
        {l.note && <p className="text-sm break-words text-muted-foreground">{l.note}</p>}
      </div>
      {l.status === "needs" && (
        <Button variant="outline" size="sm" disabled={busy} aria-label={`Sort it, ${l.category}`} onClick={onSort}>Sort it</Button>
      )}
      {l.status === "blocked" && (
        <Button variant="ghost" size="sm" disabled={busy} aria-label={`Remove ${l.category}`} onClick={() => onRemove(l.index)}>Remove</Button>
      )}
    </li>
  );
}

/**
 * "Check N files" on the ATL card: summary pills, one short row per file, the foot note, Sort the N left and
 * Publish N ready. No hooks: the card holds the files and decides what Sort, Remove and Publish do.
 */
export function AtlCheckList({ lines, liveMonth, busy, checking = false, publishing = false, onSort, onRemove, onPublish }: {
  lines: AtlLine[]; liveMonth: (category: string) => string | null; busy: boolean; checking?: boolean; publishing?: boolean;
  onSort: () => void; onRemove: (index: number) => void; onPublish: () => void;
}) {
  const counts = statusCounts(lines);
  const note = footNote(lines, liveMonth);
  const pills = [
    { n: counts.ready, text: `${counts.ready} ready`, variant: "success" as const },
    { n: counts.needs, text: plural(counts.needs, "needs you", "need you"), variant: "warning" as const },
    { n: counts.blocked, text: `${counts.blocked} can't publish`, variant: "danger" as const },
  ].filter((p) => p.n > 0);
  return (
    <>
      <div className="flex min-w-0 flex-wrap gap-2">
        {pills.map((p) => <Badge key={p.variant} variant={p.variant}>{p.text}</Badge>)}
      </div>
      <ul aria-busy={checking} className={cn("min-w-0 divide-y divide-border rounded-xl border border-border", checking && "opacity-60")}>
        {lines.map((l) => (
          <AtlLineRow key={l.index} line={l} busy={busy} onSort={onSort} onRemove={onRemove} />
        ))}
      </ul>
      {note && <p className="text-sm text-muted-foreground">{note}</p>}
      <DialogFooter className="flex-wrap">
        {counts.needs > 0 && <Button variant="outline" disabled={busy} onClick={onSort}>{`Sort the ${counts.needs} left`}</Button>}
        <Button disabled={busy || counts.ready === 0} onClick={onPublish}>{publishing ? "Publishing…" : `Publish ${counts.ready} ready`}</Button>
      </DialogFooter>
    </>
  );
}
