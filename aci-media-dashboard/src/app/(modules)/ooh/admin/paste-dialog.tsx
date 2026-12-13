"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Table, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { formatTaka } from "@/lib/money";
import { normName } from "@/lib/names-normal";
import { parsePaste, unknownBrands, type PasteResult, type SiteFields } from "@/lib/ooh/edits";
import { cn } from "@/lib/utils";
import type { NewBrand } from "@/server/ooh-sites";
import { saveOohSiteAction } from "../actions";
import { useOohAdmin } from "./admin-context";
import { BrandPicks, picksFor } from "./brand-picks";
import { safeAction } from "./requests";
import { SaveError } from "./save-error";

// Paste from Excel: rows copied from a sheet in the master sheet's column order. The browser parses them with parsePaste
// for this preview only; the server parses the same text again and adds the rows it reads as new sites.

const COLUMNS = ["SL", "Location", "Brand", "Size", "Start", "End", "Amount", "Vendor", "Latitude", "Longitude"];
const EXAMPLE = ["12", "Trishal Bus Stand", "ACI Pure Salt", "20x10 ft", "2026-05-04", "2027-05-03", "3,26,094", "Ad Media", "24.5826", "90.3948"];
const MAX_CHARS = 1_000_000;
const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);

export const addLabel = (n: number) => `Add ${n} ${plural(n, "site", "sites")}`;
export const pasteUnknown = (rows: SiteFields[], brands: ReadonlyMap<string, string>): string[] =>
  unknownBrands(rows, (n) => brands.get(normName(n)));

const TH = "px-2 py-1.5 text-left font-medium whitespace-nowrap text-muted-foreground";
const TD = "px-2 py-1.5 align-top";

export function PastePreview({ result }: { result: PasteResult }) {
  const { rows, skipped } = result;
  if (!rows.length && !skipped.length) return null;
  return (
    <div className="space-y-5" data-testid="ooh-paste-preview">
      {rows.length > 0 && (
        <section className="space-y-2">
          <h3 className="text-sm font-medium text-foreground">{`${rows.length} ${plural(rows.length, "row", "rows")} to add`}</h3>
          {/* Phone cards: every column (six short ones). The row lines are the rows' own (TableRow's), not the last. */}
          <Table className="w-full text-sm" phone={{ keys: "all" }} container={{ className: "max-h-64 overflow-auto rounded-lg border border-border" }}>
            <thead className="sticky top-0 bg-gray-50 dark:bg-muted">
              <TableRow className="border-b-0">{["SL", "Location", "Brand", "Start", "End"].map((h) => <th key={h} scope="col" className={TH}>{h}</th>)}<th scope="col" className={cn(TH, "text-right")}>Cost (BDT)</th></TableRow>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <TableRow key={i} className="last:border-b-0">
                  <td className={cn(TD, "tabular-nums text-muted-foreground")}>{r.sl ?? ""}</td>
                  <td className={cn(TD, "min-w-32 break-words text-foreground")}>{r.location}</td>
                  <td className={cn(TD, "min-w-28 break-words")}>{r.brand}</td>
                  <td className={cn(TD, "tabular-nums whitespace-nowrap")}>{r.start}</td>
                  <td className={cn(TD, "tabular-nums whitespace-nowrap")}>{r.end}</td>
                  <td className={cn(TD, "text-right tabular-nums")}>{r.cost === null ? "" : formatTaka(r.cost)}</td>
                </TableRow>
              ))}
            </tbody>
          </Table>
        </section>
      )}
      {skipped.length > 0 && (
        <section className="space-y-2">
          <h3 className="text-sm font-medium text-foreground">{`${skipped.length} ${plural(skipped.length, "row", "rows")} skipped`}</h3>
          <ul className="max-h-48 divide-y divide-border overflow-auto rounded-lg border border-border">
            {skipped.map((s, i) => (
              <li key={i} className="grid gap-0.5 px-3 py-2 text-sm sm:grid-cols-[4.5rem_1fr]">
                <span className="text-xs text-muted-foreground tabular-nums sm:pt-0.5">{`Line ${s.line}`}</span>
                <span className="min-w-0">
                  <span className="block truncate text-foreground" title={s.text}>{s.text}</span>
                  <span className="block text-amber-800 dark:text-amber-300">{s.reason}</span>
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

/** The master sheet's columns in order, with one example row. Phone cards: every column, each with its heading. */
export function PasteExample() {
  return (
    <Table className="w-full text-xs" phone={{ keys: "all" }} container={{ className: "rounded-md border border-border" }}>
      <thead className="bg-gray-50 dark:bg-muted"><TableRow className="border-b-0">{COLUMNS.map((c) => <th key={c} scope="col" className="px-2 py-1 text-left font-medium whitespace-nowrap text-muted-foreground">{c}</th>)}</TableRow></thead>
      <tbody><TableRow className="border-b-0">{EXAMPLE.map((c, i) => <td key={i} className="px-2 py-1 whitespace-nowrap text-foreground">{c}</td>)}</TableRow></tbody>
    </Table>
  );
}

export function PasteDialog({ onClose }: { onClose(): void }) {
  const admin = useOohAdmin();
  const router = useRouter();
  const [text, setText] = useState("");
  const [picks, setPicks] = useState<NewBrand[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const result = useMemo(() => parsePaste(text), [text]);
  const brands = admin?.brands;
  const unknown = useMemo(() => (brands ? pasteUnknown(result.rows, brands) : []), [result.rows, brands]);
  if (!admin) return null;
  const n = result.rows.length;

  async function save() {
    if (!admin) return;
    setError(null);
    setBusy(true);
    try {
      const res = await safeAction(() => saveOohSiteAction({ op: "paste", baseVersionId: admin.baseVersionId, text, newBrands: picksFor(picks, unknown) }));
      if (res.error !== null) return setError(res.error);
      if (res.versionId) admin.noteVersion(res.versionId);
      // The server's own count ("Pasted 3 sites"): it parsed the text again.
      toast.success(res.summary ?? `${n} billboard ${plural(n, "site", "sites")} added.`);
      router.refresh();
      onClose();
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open onOpenChange={(o) => { if (!o && !busy) onClose(); }}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>Paste from Excel</DialogTitle>
          <DialogDescription>Copy rows from a sheet in the master sheet&apos;s column order and paste them here. Each row is added as a new site.</DialogDescription>
        </DialogHeader>
        <div className="grid min-w-0 gap-2">
          <Label htmlFor="ooh-paste">Rows from Excel</Label>
          {/* Fixed size: pasted rows are long and stay one line each, so the box scrolls instead of widening the dialog on a phone. */}
          <Textarea id="ooh-paste" value={text} maxLength={MAX_CHARS} disabled={busy} spellCheck={false} aria-describedby="ooh-paste-example"
            onChange={(e) => setText(e.target.value)} wrap="off"
            className="h-32 w-full min-w-0 resize-y field-sizing-fixed bg-card font-mono text-xs md:text-xs dark:bg-input/30" />
          <div id="ooh-paste-example" className="min-w-0 space-y-1">
            <p className="text-xs text-muted-foreground">Columns, in this order. A heading row is skipped. Example:</p>
            <PasteExample />
          </div>
        </div>
        <PastePreview result={result} />
        <BrandPicks names={unknown} businesses={admin.businesses} picks={picks} onChange={setPicks} disabled={busy} />
        <SaveError error={error} onReload={() => setError(null)} />
        <DialogFooter>
          <DialogClose render={<Button type="button" variant="outline" disabled={busy} />}>Cancel</DialogClose>
          <Button type="button" onClick={save} disabled={n === 0 || busy}>{busy ? "Adding…" : n ? addLabel(n) : "Add sites"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
