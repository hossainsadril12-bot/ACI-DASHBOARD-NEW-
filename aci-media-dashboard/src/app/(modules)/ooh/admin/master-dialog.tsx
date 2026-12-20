"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { FileSpreadsheet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { FIX_LINE } from "@/lib/ingest/issues";
import { cn } from "@/lib/utils";
import type { MasterPreview, NewBrand } from "@/server/ooh-sites";
import { useOohAdmin, type AdminBusiness } from "./admin-context";
import { BrandPicks } from "./brand-picks";
import { postForm } from "./requests";
import { SaveError } from "./save-error";

// Upload master sheet: pick his .xlsx, the server reads it and says what publishing would change, then Update N sites
// publishes it as a new upload version. The server reads and merges the file again on publish; the preview is only shown.

const MAX_WARNINGS = 8;
const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);

export function masterSummary(p: Pick<MasterPreview, "rows" | "updated" | "added" | "kept">): string {
  const read = `${p.rows} billboard ${plural(p.rows, "row", "rows")} read.`;
  const merge = `${p.updated} ${plural(p.updated, "updates an existing site", "update existing sites")}, ${p.added} ${plural(p.added, "is new", "are new")}.`;
  const kept = p.kept ? ` ${p.kept} ${plural(p.kept, "site", "sites")} already in the dashboard ${plural(p.kept, "is", "are")} not in this sheet and will be kept.` : "";
  return `${read} ${merge}${kept}`;
}
export const updateLabel = (n: number) => `Update ${n} ${plural(n, "site", "sites")}`;
export const updatedMessage = (n: number) => `${n} billboard ${plural(n, "site", "sites")} updated from the master sheet.`;

/** The first 8 warnings, plus the fix line (the reader's last line) even when it is past them; all of them once shown. */
export function visibleWarnings(warnings: string[], showAll: boolean): { shown: string[]; more: number } {
  if (showAll || warnings.length <= MAX_WARNINGS) return { shown: warnings, more: 0 };
  const last = warnings[warnings.length - 1];
  const fix = (Object.values(FIX_LINE) as string[]).includes(last);
  const shown = [...warnings.slice(0, MAX_WARNINGS), ...(fix ? [last] : [])];
  return { shown, more: warnings.length - shown.length };
}

export function MasterPreviewView({ preview, businesses, picks, onPicks, disabled }: {
  preview: MasterPreview; businesses: AdminBusiness[]; picks: NewBrand[]; onPicks(p: NewBrand[]): void; disabled: boolean;
}) {
  const [showAll, setShowAll] = useState(false);
  const { shown, more } = visibleWarnings(preview.warnings, showAll);
  return (
    <div className="space-y-5" data-testid="ooh-master-preview">
      <div className="rounded-lg border border-border bg-gray-50 px-3 py-2.5 dark:bg-muted/40">
        <p className="truncate text-xs text-muted-foreground" title={preview.fileName}>{preview.fileName}</p>
        <p className="mt-1 text-sm text-foreground">{masterSummary(preview)}</p>
      </div>
      {shown.length > 0 && (
        <div className="space-y-1">
          <h3 className="text-sm font-medium text-foreground">Please check</h3>
          <ul className="list-disc space-y-0.5 pl-5 text-sm break-words text-amber-800 dark:text-amber-300">
            {shown.map((w, i) => <li key={i}>{w}</li>)}
          </ul>
          {more > 0 && (
            <p className="flex flex-wrap items-center gap-x-2 pl-5 text-sm text-muted-foreground">
              {`…and ${more} more`}
              <Button variant="link" size="xs" className="px-1" onClick={() => setShowAll(true)}>{`Show all ${preview.warnings.length}`}</Button>
            </p>
          )}
        </div>
      )}
      <BrandPicks names={preview.unknownBrands} businesses={businesses} picks={picks} onChange={onPicks} disabled={disabled} />
    </div>
  );
}

/** Pick or drop his .xlsx. The file input is hidden but takes the focus, so the zone shows the focus ring for it. */
export function MasterDropZone({ file, busy, onChoose }: { file: File | null; busy: boolean; onChoose(f: File | undefined): void }) {
  const input = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const choose = (f: File | undefined) => {
    onChoose(f);
    if (input.current) input.current.value = ""; // the same file can be chosen again
  };
  return (
    <label
      onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
      onDragLeave={() => setDragging(false)}
      onDrop={(e) => { e.preventDefault(); setDragging(false); choose(e.dataTransfer.files[0]); }}
      className={cn(
        "relative flex cursor-pointer flex-col items-center gap-1 rounded-xl border-2 border-dashed px-4 py-7 text-center text-sm transition-colors outline-none",
        "focus-within:border-primary focus-within:ring-3 focus-within:ring-ring/50 dark:focus-within:border-primary dark:focus-within:ring-ring/60",
        dragging ? "border-primary bg-accent" : "border-gray-300 bg-gray-50 hover:border-primary/60 hover:bg-accent/50 dark:border-input dark:bg-muted dark:hover:border-primary/60 dark:hover:bg-accent/50",
        busy && "pointer-events-none opacity-60",
      )}
    >
      <FileSpreadsheet className="mb-1 size-5 text-gray-400 dark:text-muted-foreground" aria-hidden />
      <span className="max-w-full truncate font-medium text-foreground">{file ? file.name : "Choose the master sheet, or drop it here"}</span>
      <span className="text-xs text-muted-foreground">ACI CB Media Billboard Master Sheet · .xlsx</span>
      <input ref={input} type="file" accept=".xlsx" aria-label="Choose the master sheet" className="sr-only" disabled={busy}
        onChange={(e) => choose(e.target.files?.[0])} />
    </label>
  );
}

export function MasterDialog({ onClose }: { onClose(): void }) {
  const admin = useOohAdmin();
  const router = useRouter();
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<MasterPreview | null>(null);
  const [picks, setPicks] = useState<NewBrand[]>([]);
  const [busy, setBusy] = useState<"reading" | "saving" | null>(null);
  const [error, setError] = useState<string | null>(null);
  if (!admin) return null;

  async function choose(f: File | undefined) {
    if (!f || busy) return;
    setFile(f);
    setPreview(null);
    setPicks([]);
    setError(null);
    setBusy("reading");
    const fd = new FormData();
    fd.append("files", f, f.name);
    const r = await postForm<{ preview: MasterPreview }>("/api/ooh/master/preview", fd);
    setBusy(null);
    if (r.error !== null) setError(r.error);
    else setPreview(r.preview);
  }

  async function publish() {
    if (!file || !preview || !admin) return;
    setError(null);
    setBusy("saving");
    const fd = new FormData();
    fd.append("files", file, file.name);
    fd.append("decisions", JSON.stringify({ baseVersionId: admin.baseVersionId, newBrands: picks }));
    const r = await postForm<{ versionId: number; summary: string }>("/api/ooh/master/publish", fd);
    setBusy(null);
    if (r.error !== null) return setError(r.error);
    admin.noteVersion(r.versionId);
    toast.success(updatedMessage(preview.rows));
    router.refresh();
    onClose();
  }

  /** After a stale refusal: the preview was worked out against the old sites, so it goes, with its file and picks. The
   *  admin chooses the sheet again for a preview against the latest. */
  function reload() {
    setError(null);
    setFile(null);
    setPreview(null);
    setPicks([]);
  }

  return (
    <Dialog open onOpenChange={(o) => { if (!o && !busy) onClose(); }}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Upload master sheet</DialogTitle>
          <DialogDescription>
            A row updates the site with the same SL, or else the same location. Sites not in the sheet are kept, with their photos.
          </DialogDescription>
        </DialogHeader>
        <MasterDropZone file={file} busy={!!busy} onChoose={(f) => void choose(f)} />
        {busy === "reading" && <p className="text-sm text-muted-foreground" aria-live="polite">Reading…</p>}
        <SaveError error={error} onReload={reload} />
        {preview && <MasterPreviewView preview={preview} businesses={admin.businesses} picks={picks} onPicks={setPicks} disabled={!!busy} />}
        <DialogFooter>
          <DialogClose render={<Button type="button" variant="outline" disabled={!!busy} />}>Cancel</DialogClose>
          <Button type="button" onClick={publish} disabled={!preview || preview.rows === 0 || !!busy}>
            {busy === "saving" ? "Updating…" : preview ? updateLabel(preview.rows) : "Update sites"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
