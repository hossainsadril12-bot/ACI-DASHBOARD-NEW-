"use client";

import { useRef, useState, type DragEvent } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Upload } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import type { FileType } from "@/lib/ingest/file-types";
import type { FilePreview } from "@/server/ingest";
import {
  addAllSetup, addOneCompetitor, applyNames, atlLines, brandsDone, brandsTotal, categoriesDone, confirmCategories, guessedDrafts, isSetup, nameRows, namesFileCount, oddInRows, oddLeftOut, otherFiles,
  plural, readyAfterNames, readyIndexes, refusedCategories, setupBrandRows, setupCounts, setupTableRows, undoSetup, type AtlChip, type AtlLine,
} from "./atl-batch";
import { AtlBrandsView } from "./atl-brands-view";
import { AtlCategoriesTable } from "./atl-categories-table";
import { AtlCheckList } from "./atl-check-list";
import { AtlNamesBox } from "./atl-names-box";
import { AtlSetup } from "./atl-setup";
import { NOTHING_YET, startDraft, type CardState } from "./cards-state";
import { SkeletonBlock } from "./file-block";
import { afterPreview, pickValue, postUploads, publishedMessage, same, takeFiles, takeThenReset, toDecisions, uploadForm, type BusinessOption, type NameChoice, type RowDraft } from "./logic";

/** The ready files and their drafts: Publish N ready sends these only, the rest keep the data that is live now. */
export function readyBatch(files: File[], drafts: RowDraft[], previews: FilePreview[]): { files: File[]; drafts: RowDraft[] } {
  const ready = readyIndexes(previews);
  return { files: ready.map((i) => files[i]), drafts: ready.map((i) => drafts[i]) };
}

/** The form Publish N ready posts: the ready files and their drafts only, nothing else. */
export function publishForm(files: File[], drafts: RowDraft[], previews: FilePreview[], businesses: BusinessOption[], type: FileType): FormData {
  const batch = readyBatch(files, drafts, previews);
  return uploadForm(batch.files, batch.files.map(() => type), batch.drafts.map((d) => toDecisions(d, businesses)));
}

/** "Left out: Diaper, Rice." for the files Publish N ready did not send, or null when every file went. */
export function leftOutLine(lines: AtlLine[]): string | null {
  const left = lines.filter((l) => l.status !== "ready").map((l) => l.category);
  return left.length ? `Left out: ${left.join(", ")}.` : null;
}

const CARD_LINE = "Dash Board files, one per TV category. Updates Home and ATL Media Performance.";

/** The view the dialog shows. */
type View = "list" | "names" | "setup" | "categories" | "brands";

/**
 * What the dialog shows: while a file brings a new TV category, the setup steps, the table, the brands view or the
 * names box (for the other files waiting on names); else the list or the names box.
 */
export function dialogView(view: View, setup: boolean): View {
  if (view === "names") return "names";
  if (setup) return view === "categories" || view === "brands" ? view : "setup";
  return "list";
}

/** Where the names box's Back and Done go: the setup steps during setup, else the list. */
export const namesBack = (setup: boolean): View => (setup ? "setup" : "list");

/** One TV category and its newest live month; green when it went live in the last upload. */
function Chip({ chip }: { chip: AtlChip }) {
  return (
    <li data-testid="atl-chip" className="flex min-w-0 flex-col gap-1 rounded-lg border border-border px-3 py-2">
      <span className="truncate text-sm font-medium text-foreground" title={chip.name}>{chip.name}</span>
      {chip.fresh
        ? <Badge variant="success" className="tabular-nums">{chip.month}</Badge>
        : <span className="text-xs text-muted-foreground tabular-nums">{chip.month}</span>}
    </li>
  );
}

/** The files left out of a pick or a drop, and why. */
function LeftOut({ notes }: { notes: string[] }) {
  return <ul className="min-w-0 space-y-0.5 text-sm break-words text-warning-foreground">{notes.map((n) => <li key={n}>{n}</li>)}</ul>;
}

/**
 * The ATL (TV) card: the live month of every TV category, a drop area for the Dash Board files, and "Check N files",
 * which previews the files and publishes the ready ones. The server checks every file again.
 */
export function AtlCard({ state, chips, lastUpload, businesses, canEnter }: {
  state: CardState; chips: AtlChip[]; lastUpload: string | null; businesses: BusinessOption[]; canEnter: boolean;
}) {
  const { card } = state;
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const latest = useRef(0); // only the newest preview request may update the list
  const sent = useRef(""); // the decisions the list on screen was previewed with
  const [files, setFiles] = useState<File[]>([]);
  const [drafts, setDrafts] = useState<RowDraft[]>([]);
  const [previews, setPreviews] = useState<FilePreview[] | null>(null);
  const [view, setView] = useState<View>("list");
  const [checking, setChecking] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [leftOut, setLeftOut] = useState<string[]>([]);
  const [dragging, setDragging] = useState(false);
  const busy = checking || publishing;

  const decisionsOf = (ds: RowDraft[]) => ds.map((d) => toDecisions(d, businesses));
  const typesOf = (list: File[]) => list.map(() => card.type);

  /** Previews every current file again, so batch rules (two files for one TV category) stay right. */
  async function check(nextFiles: File[], nextDrafts: RowDraft[], keepList: boolean) {
    const id = ++latest.current;
    const decisions = decisionsOf(nextDrafts);
    sent.current = JSON.stringify(decisions);
    setFiles(nextFiles);
    setDrafts(nextDrafts);
    setError(null);
    if (!keepList) setPreviews(null);
    if (nextFiles.length === 0) return setChecking(false);
    setChecking(true);
    const res = await postUploads<{ previews: FilePreview[] }>("/api/uploads/preview", uploadForm(nextFiles, typesOf(nextFiles), decisions));
    if (id !== latest.current) return;
    setChecking(false);
    if (res.error) {
      sent.current = ""; // nothing was previewed: the same decisions can be sent again
      setError(res.error);
      setPreviews(null);
      return;
    }
    const list = res.previews ?? [];
    setPreviews(list);
    setDrafts(nextDrafts.map((d, i) => (list[i] ? afterPreview(d, list[i]) : d)));
  }

  /** Keeps the drafts; previews again when what would be sent changed (the newest request wins). */
  function apply(next: RowDraft[]) {
    if (JSON.stringify(decisionsOf(next)) !== sent.current) void check(files, next, true);
    else setDrafts(next);
  }

  /** Confirm in the categories table: each new category's answers, then the files are read again. */
  function confirmSetup(next: Parameters<typeof confirmCategories>[2]) {
    if (previews) apply(confirmCategories(drafts, previews, next));
    setView("setup");
  }

  function addAllBrands() {
    if (previews) apply(addAllSetup(drafts, previews));
  }

  function addOneBrand(category: string, name: string) {
    if (previews) apply(addOneCompetitor(drafts, previews, category, name));
  }

  function undoBrands() {
    if (previews) apply(undoSetup(drafts, previews));
  }

  function nameDone(choices: NameChoice[]) {
    if (previews) apply(applyNames(drafts, previews, choices));
    setView(namesBack(setup));
  }

  function add(list: FileList | null) {
    const chosen = takeThenReset(list, () => { if (inputRef.current) inputRef.current.value = ""; });
    const { taken, leftOut: notes } = takeFiles(chosen, card.multiple);
    setLeftOut(notes);
    if (taken.length === 0) return;
    setView("list");
    void check(taken, taken.map(() => startDraft(state)), false);
  }

  function clear() {
    latest.current++;
    sent.current = "";
    setFiles([]);
    setDrafts([]);
    setPreviews(null);
    setView("list");
    setChecking(false);
    setError(null);
    setLeftOut([]);
    if (inputRef.current) inputRef.current.value = "";
  }

  function remove(i: number) {
    if (files.length === 1) return clear();
    const keep = (_: unknown, j: number) => j !== i;
    void check(files.filter(keep), drafts.filter(keep), false);
  }

  const listReady = previews !== null && previews.length === files.length;
  const lines = listReady && previews ? atlLines(previews, files.map((f) => f.name)) : [];
  const liveMonth = (category: string) => chips.find((c) => same(c.name, category))?.month ?? null;
  const setup = listReady && previews ? isSetup(previews, drafts) : false;
  const shown = dialogView(view, setup);

  /** The setup steps, the categories table or the brands view: each new TV category and its answers so far. */
  function setupScreen(list: FilePreview[]) {
    const rows = setupTableRows(list, drafts, businesses);
    const readyCount = readyIndexes(list).length;
    // While the files are read again the old previews still ask for the categories just confirmed: no refusal yet.
    const refused = checking ? [] : refusedCategories(drafts, list);
    if (shown === "categories") {
      return <AtlCategoriesTable rows={rows} businesses={businesses} busy={busy} refused={refused} onBack={() => setView("setup")} onConfirm={confirmSetup} />;
    }
    if (shown === "brands") {
      const brandRows = setupBrandRows(list, drafts);
      // Odd names Add all skips and nobody took: in the Add all number; the left-out line adds the odd brands too.
      const odd = oddInRows(brandRows);
      const ours = brandRows.reduce((n, r) => n + r.ours.length, 0);
      return <AtlBrandsView rows={brandRows} total={brandsTotal(brandRows)} odd={odd} leftOut={oddLeftOut(list, drafts)} ours={ours}
        added={brandsDone(drafts, list)} busy={busy} readyCount={readyCount} onBack={() => setView("setup")}
        onAddAll={addAllBrands} onUndo={undoBrands} onAddOne={addOneBrand} />;
    }
    return <AtlSetup counts={setupCounts(list, guessedDrafts(list, drafts, businesses))} firstUpload={chips.length === 0}
      categories={rows.map((r) => ({ name: r.name, guessed: !!pickValue(r.business) }))}
      categoriesDone={categoriesDone(drafts, list)} brandsDone={brandsDone(drafts, list)} readyCount={readyCount} busy={busy} publishing={publishing}
      others={otherFiles(lines, list, drafts)} refused={refused}
      onCategories={() => setView("categories")} onBrands={() => setView("brands")} onPublish={() => void publish()} onCancel={clear}
      onSort={() => setView("names")} onRemove={remove} />;
  }

  async function publish() {
    if (!previews) return;
    if (readyIndexes(previews).length === 0) return;
    setPublishing(true);
    setError(null);
    const res = await postUploads<{ published: { datasetKey: string; label: string; versionId: number }[] }>(
      "/api/uploads/publish", publishForm(files, drafts, previews, businesses, card.type),
    );
    setPublishing(false);
    if (res.error) {
      // Refused (for example the data changed while uploading): show why, and preview again so the list matches the server.
      await check(files, drafts, true);
      return setError(res.error);
    }
    const left = leftOutLine(lines);
    toast.success(publishedMessage(res.published ?? []), left ? { description: left } : undefined);
    clear();
    router.refresh(); // the chips and the last upload line
  }

  const dropLine = chips.length === 1 ? null
    : chips.length > 1 ? `All ${chips.length} at once, or only the ones that changed.` : "All at once, or only the ones that changed.";
  const drop = canEnter ? {
    onDragOver: (e: DragEvent<HTMLDivElement>) => { e.preventDefault(); if (!busy) setDragging(true); },
    onDragLeave: () => setDragging(false),
    onDrop: (e: DragEvent<HTMLDivElement>) => { e.preventDefault(); setDragging(false); if (!busy) add(e.dataTransfer.files); },
  } : {};

  return (
    <>
      <Card id={`card-${state.id}`} data-testid="upload-card" data-card-id={state.id} className="min-w-0 scroll-mt-20" {...drop}>
        <CardContent className="flex h-full flex-col gap-2">
          <h2 className="font-semibold text-foreground [overflow-wrap:anywhere]">{state.title}</h2>
          <p className="text-sm text-muted-foreground">{CARD_LINE}</p>
          <p className="text-sm text-muted-foreground">
            {"In use: "}
            {chips.length > 0
              ? <span className="text-foreground">{`${chips.length} ${chips.length === 1 ? "TV category" : "TV categories"}`}</span>
              : NOTHING_YET}
          </p>
          {chips.length > 0 && (
            <ul data-testid="atl-chips" className="grid min-w-0 grid-cols-2 gap-2 pt-1 lg:grid-cols-3">
              {chips.map((c) => <Chip key={c.slug} chip={c} />)}
            </ul>
          )}
          {canEnter && (
            <div className="mt-auto flex flex-col gap-2 pt-2">
              <div className={cn(
                "flex min-w-0 flex-col items-center gap-1 rounded-lg border border-dashed border-input px-4 py-5 text-center transition-colors motion-reduce:transition-none",
                dragging && "border-primary bg-accent",
              )}>
                <p className="text-sm font-medium text-foreground">Drop the Dash Board files here</p>
                {dropLine && <p className="text-sm text-muted-foreground">{dropLine}</p>}
                <Button variant="outline" className="mt-2" disabled={busy} onClick={() => inputRef.current?.click()}>
                  <Upload aria-hidden />
                  Choose files
                </Button>
                <input ref={inputRef} type="file" accept=".xlsx" multiple tabIndex={-1} className="sr-only"
                  aria-label={`Choose Dash Board files for ${state.title}`}
                  onChange={(e) => add(e.target.files)} />
              </div>
              {leftOut.length > 0 && files.length === 0 && <LeftOut notes={leftOut} />}
              {lastUpload && <p className="text-sm text-muted-foreground">{lastUpload}</p>}
            </div>
          )}
        </CardContent>
      </Card>
      {canEnter && (
        <Dialog open={files.length > 0} onOpenChange={(open) => { if (!open && !publishing) clear(); }}>
          <DialogContent data-view={shown} className={cn("max-h-[90dvh] overflow-y-auto sm:max-w-2xl", shown === "categories" && "sm:max-w-4xl")} showCloseButton={!publishing}>
            <DialogHeader>
              <DialogTitle className="pr-8">{`Check ${plural(files.length, "file", "files")}`}</DialogTitle>
            </DialogHeader>
            {leftOut.length > 0 && <LeftOut notes={leftOut} />}
            {checking && <span role="status" className="sr-only">Reading the files…</span>}
            {error && <p role="alert" className="text-sm break-words text-danger-foreground">{error}</p>}
            {listReady && shown === "names" && previews ? (
              <AtlNamesBox rows={nameRows(previews)} files={namesFileCount(previews)} readyCount={readyAfterNames(previews)} decided={drafts.flatMap((d) => d.names)}
                onBack={() => setView(namesBack(setup))} onDone={nameDone} />
            ) : setup && previews ? (
              setupScreen(previews)
            ) : listReady ? (
              <AtlCheckList lines={lines} liveMonth={liveMonth} busy={busy} checking={checking} publishing={publishing}
                onSort={() => setView("names")} onRemove={remove} onPublish={() => void publish()} />
            ) : checking ? (
              <ul className="min-w-0 divide-y divide-border rounded-xl border border-border" aria-busy>
                {files.map((f, i) => <SkeletonBlock key={`${i}-${f.name}`} name={f.name} />)}
              </ul>
            ) : (
              <DialogFooter showCloseButton />
            )}
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}
