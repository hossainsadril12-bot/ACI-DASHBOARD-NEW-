import type { ReactNode } from "react";
import { Check, CircleAlert } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DialogFooter } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { plural, type AtlLine, type SetupCounts } from "./atl-batch";
import { AtlLineRow } from "./atl-check-list";

export function setupLine(firstUpload: boolean, categories: number): string {
  if (firstUpload) return "This is your first ATL upload, so nothing is on your list yet. Set it up once. Next month this is skipped.";
  return `${plural(categories, "new TV category", "new TV categories")}. Set ${categories === 1 ? "it" : "them"} up once.`;
}

/** The summary pills above the steps, only the counts above zero. */
export function setupPills(c: SetupCounts): { key: string; text: string; variant: "neutral" | "danger" }[] {
  return [
    { key: "categories", n: c.categories, text: plural(c.categories, "new TV category", "new TV categories"), variant: "neutral" as const },
    { key: "businesses", n: c.newBusinesses, text: plural(c.newBusinesses, "new business", "new businesses"), variant: "neutral" as const },
    { key: "need", n: c.needBusiness, text: plural(c.needBusiness, "needs a business", "need a business"), variant: "danger" as const },
    { key: "brands", n: c.brands, text: plural(c.brands, "new brand", "new brands"), variant: "neutral" as const },
  ].filter((p) => p.n > 0).map(({ key, text, variant }) => ({ key, text, variant }));
}

/** Step 3 opens once the categories and the brands are done and at least one file is ready. */
export const publishOpen = (categoriesDone: boolean, brandsDone: boolean, readyCount: number) => categoriesDone && brandsDone && readyCount > 0;

/** One numbered step: a number, or a tick with "Done" once finished. */
function Step({ n, done, title, children }: { n: number; done: boolean; title: string; children: ReactNode }) {
  return (
    <li className="flex min-w-0 gap-3 px-4 py-3">
      <span aria-hidden className={cn(
        "flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold tabular-nums",
        done ? "bg-success text-success-foreground" : "bg-accent text-accent-foreground",
      )}>
        {done ? <Check className="size-3.5" /> : n}
      </span>
      <div className="min-w-0 flex-1 space-y-2">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <h3 className="min-w-0 text-sm font-semibold break-words text-foreground">{title}</h3>
          {done && <Badge variant="success">Done</Badge>}
        </div>
        {children}
      </div>
    </li>
  );
}

/**
 * First setup (frame 15): shown instead of the list while a file brings a TV category that is not on the list. No
 * hooks: the card holds the drafts and decides what each button does.
 */
export function AtlSetup({
  counts, firstUpload, categories, categoriesDone, brandsDone, readyCount, busy, publishing = false, others, refused = [],
  onCategories, onBrands, onPublish, onCancel, onSort, onRemove,
}: {
  counts: SetupCounts; firstUpload: boolean; categories: { name: string; guessed: boolean }[]; categoriesDone: boolean; brandsDone: boolean;
  readyCount: number; busy: boolean; publishing?: boolean;
  /** The files with no new category that are not ready yet: sorted in the names box or removed, as in the list. */
  others: AtlLine[];
  /** Confirmed categories the server did not take, and why. */
  refused?: { index: number; name: string; reason: string }[];
  onCategories: () => void; onBrands: () => void; onPublish: () => void; onCancel: () => void; onSort: () => void; onRemove: (index: number) => void;
}) {
  const open = publishOpen(categoriesDone, brandsDone, readyCount);
  const isRefused = (name: string) => refused.some((r) => r.name === name);
  return (
    <>
      <p className="text-sm text-muted-foreground">{setupLine(firstUpload, counts.categories)}</p>
      <div className="flex min-w-0 flex-wrap gap-2">
        {setupPills(counts).map((p) => <Badge key={p.key} variant={p.variant}>{p.text}</Badge>)}
      </div>
      <ol aria-busy={busy} className="min-w-0 divide-y divide-border rounded-xl border border-border">
        <Step n={1} done={categoriesDone} title="TV categories and their business">
          <ul className="flex min-w-0 flex-wrap gap-1.5">
            {categories.map((c, i) => {
              const good = c.guessed && !isRefused(c.name);
              return (
                <li key={`${i}-${c.name}`} data-testid="setup-category"
                  className={cn("inline-flex h-6 max-w-full min-w-0 items-center gap-1 rounded-md px-2 text-xs font-semibold",
                    good ? "bg-success text-success-foreground" : "bg-danger text-danger-foreground")}>
                  {good ? <Check aria-hidden className="size-3 shrink-0" /> : <CircleAlert aria-hidden className="size-3 shrink-0" />}
                  <span className="min-w-0 truncate" title={c.name}>{c.name}</span>
                  <span className="sr-only">{good ? ", business guessed" : c.guessed ? ", not taken" : ", needs a business"}</span>
                </li>
              );
            })}
          </ul>
          {refused.length > 0 && (
            <ul className="space-y-0.5">
              {refused.map((r) => <li key={r.index} className="text-sm break-words text-danger-foreground">{`${r.name}: ${r.reason}`}</li>)}
            </ul>
          )}
          <Button variant="outline" size="sm" disabled={busy} onClick={onCategories}>Check categories</Button>
        </Step>
        <Step n={2} done={brandsDone} title="Brands">
          <p className="text-sm text-muted-foreground">Our brands come from the categories. The rest are competitors. Add them all in one click.</p>
          <Button variant="outline" size="sm" disabled={busy || !categoriesDone} onClick={onBrands}>Check brands</Button>
        </Step>
        <Step n={3} done={false} title="Publish">
          {!open && <p className="text-sm text-muted-foreground">Opens when the two above are done.</p>}
          <Button size="sm" disabled={busy || !open} onClick={onPublish}>{publishing ? "Publishing…" : `Publish ${readyCount}`}</Button>
        </Step>
      </ol>
      {others.length > 0 && (
        <section aria-labelledby="atl-other-files" className="min-w-0 space-y-2">
          <h3 id="atl-other-files" className="text-sm font-semibold text-foreground">Other files</h3>
          <ul className="min-w-0 divide-y divide-border rounded-xl border border-border">
            {others.map((l) => <AtlLineRow key={l.index} line={l} busy={busy} onSort={onSort} onRemove={onRemove} />)}
          </ul>
        </section>
      )}
      <DialogFooter className="flex-wrap items-center sm:justify-between">
        <p className="text-sm text-muted-foreground">Nothing goes live until you press Publish.</p>
        <Button variant="outline" disabled={publishing} onClick={onCancel}>Cancel</Button>
      </DialogFooter>
    </>
  );
}
