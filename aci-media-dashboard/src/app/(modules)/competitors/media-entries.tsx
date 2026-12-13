"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Pencil, Trash2 } from "lucide-react";
import { IconAction } from "@/components/data/row-actions";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EmptyState } from "@/components/data/empty-state";
import { formatMonth } from "@/lib/month";
import { formatCount, formatTaka, parseAmount } from "@/lib/money";
import { cn } from "@/lib/utils";
import type { CompetitorMediaView } from "@/server/competitors";
import { deleteMediaAction, saveMediaAction } from "./actions";
import { FormSelect } from "@/components/ui/form-select";

export type Subject = { rivalId: number | null; name: string };

const MEDIA = ["TV", "Press", "Radio"] as const;
const subjectValue = (rivalId: number | null) => (rivalId === null ? "own" : String(rivalId));

export function MediaEntries({ brandId, month, rows, subjects }: { brandId: number; month: string; rows: CompetitorMediaView[]; subjects: Subject[] }) {
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<CompetitorMediaView | null>(null);
  const [pending, startTransition] = useTransition();
  const edit = (r: CompetitorMediaView | null) => {
    setEditing(r);
    setOpen(true);
  };
  const remove = (r: CompetitorMediaView) => {
    if (!confirm(`Delete ${r.media} for ${r.subjectName}?`)) return;
    startTransition(async () => {
      const res = await deleteMediaAction(r.id);
      if (res.error) toast.error(res.error);
      else toast.success("Row deleted");
    });
  };

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between">
        <CardTitle>TV, Press and Radio rows · {formatMonth(month)}</CardTitle>
        <Button onClick={() => edit(null)}>Add row</Button>
      </CardHeader>
      <CardContent>
        {rows.length === 0 ? (
          <EmptyState title="No rows this month" message="Add spend and spots for the brand and its rivals, or upload the competitor file below." />
        ) : (
          <div className="overflow-x-auto">
            {/* Phone cards: media, spend, spots, share of voice and the actions under the name. */}
            <Table data-testid="competitor-media-entries" searchLabel="Search TV, Press and Radio rows" phone={{ keys: [1, 2, 3, 4, 6] }}>
              <TableHeader>
                <TableRow>
                  <TableHead>Name</TableHead><TableHead>Media</TableHead><TableHead className="text-right">Spend (BDT)</TableHead>
                  <TableHead className="text-right">Spots</TableHead><TableHead className="text-right">Reported share of voice</TableHead>
                  <TableHead>Source</TableHead><TableHead />
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((r) => (
                  <TableRow key={r.id}>
                    <TableCell className={cn(r.isOwn && "font-medium")}>{r.subjectName}</TableCell>
                    <TableCell>{r.media}</TableCell>
                    <TableCell className="text-right tabular-nums">{r.spend === null ? "–" : formatTaka(r.spend)}</TableCell>
                    <TableCell className="text-right tabular-nums">{r.spots === null ? "–" : formatCount(r.spots)}</TableCell>
                    <TableCell className="text-right tabular-nums">{r.shareOfVoice === null ? "–" : `${r.shareOfVoice}%`}</TableCell>
                    <TableCell>
                      <span className={cn("rounded-md px-2 py-0.5 text-xs", r.source === "manual" ? "bg-accent text-accent-foreground" : "bg-gray-100 text-gray-700 dark:bg-muted dark:text-muted-foreground")}>
                        {r.source === "manual" ? "Manual edit" : "Uploaded"}
                      </span>
                    </TableCell>
                    <TableCell className="text-right whitespace-nowrap">
                      <IconAction label="Edit" icon={Pencil} onClick={() => edit(r)} />
                      <IconAction label="Delete" icon={Trash2} tone="danger" onClick={() => remove(r)} disabled={pending} />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </CardContent>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-lg">
          {open && <MediaForm key={editing?.id ?? "new"} entry={editing} brandId={brandId} month={month} subjects={subjects} onDone={() => setOpen(false)} />}
        </DialogContent>
      </Dialog>
    </Card>
  );
}

export function MediaForm({ entry, brandId, month, subjects, onDone }: { entry: CompetitorMediaView | null; brandId: number; month: string; subjects: Subject[]; onDone: () => void }) {
  const [f, setF] = useState({
    subject: entry ? subjectValue(entry.rivalId) : subjectValue(subjects[1]?.rivalId ?? null),
    media: entry?.media ?? "TV",
    spend: entry?.spend == null ? "" : String(entry.spend),
    spots: entry?.spots == null ? "" : String(entry.spots),
    shareOfVoice: entry?.shareOfVoice == null ? "" : String(entry.shareOfVoice),
  });
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value }));
  const pick = (k: keyof typeof f) => (v: string) => setF((x) => ({ ...x, [k]: v }));

  function save() {
    setError(null);
    startTransition(async () => {
      const res = await saveMediaAction(entry?.id ?? null, {
        brandId, month: entry?.month ?? month, rivalId: f.subject === "own" ? null : Number(f.subject), media: f.media,
        spend: parseAmount(f.spend), spots: parseAmount(f.spots), shareOfVoice: parseAmount(f.shareOfVoice),
      });
      if (res.error) return setError(res.error);
      toast.success(entry ? "Row updated" : "Row added");
      onDone();
    });
  }

  return (
    <>
      <DialogHeader><DialogTitle>{entry ? "Edit row" : "Add row"} · {formatMonth(entry?.month ?? month)}</DialogTitle></DialogHeader>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="flex flex-col gap-1">Brand or rival
          <FormSelect aria-label="Media name" className="w-full" value={f.subject} onValueChange={pick("subject")}
            options={subjects.map((s) => ({ value: subjectValue(s.rivalId), label: s.name }))} />
        </label>
        <label className="flex flex-col gap-1">Media
          <FormSelect aria-label="Media type" className="w-full" value={f.media} onValueChange={pick("media")}
            options={MEDIA.map((m) => ({ value: m, label: m }))} />
        </label>
        <label className="flex flex-col gap-1">Spend (BDT)
          <Input aria-label="Media spend" inputMode="numeric" value={f.spend} onChange={set("spend")} />
        </label>
        <label className="flex flex-col gap-1">Spots or insertions
          <Input aria-label="Media spots" inputMode="numeric" value={f.spots} onChange={set("spots")} />
        </label>
        <label className="flex flex-col gap-1">Reported share of voice % (optional)
          <Input aria-label="Media share of voice" inputMode="decimal" value={f.shareOfVoice} onChange={set("shareOfVoice")} />
        </label>
      </div>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      <DialogFooter>
        <Button onClick={save} disabled={pending}>{pending ? "Saving…" : "Save row"}</Button>
      </DialogFooter>
    </>
  );
}
