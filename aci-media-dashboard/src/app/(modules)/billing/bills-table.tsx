"use client";

import { useEffect, useState, useTransition } from "react";
import { useClearNewParam } from "@/lib/use-new-param";
import { toast } from "sonner";
import { BellRing, MoreHorizontal, Pencil, StickyNote } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { EmptyState } from "@/components/data/empty-state";
import { BILL_STATUSES, BILL_STATUS_LABELS } from "@/lib/bill-status";
import { formatMonth } from "@/lib/month";
import { formatTaka, parseAmount } from "@/lib/money";
import type { BillView } from "@/server/billing";
import { AgeChip, StatusChip } from "./chips";
import {
  billHistoryAction, deleteBillAction, markPaidAction, remindAction, saveBillAction, setNoteAction,
} from "./actions";
import { FormSelect } from "@/components/ui/form-select";

type Option = { id: number; name: string };
type History = Awaited<ReturnType<typeof billHistoryAction>>["rows"];
type Mode = { kind: "bill"; bill: BillView | null } | { kind: "note"; bill: BillView } | null;

export function BillsTable({
  rows, vendors, brands, month, filtered, autoOpen = false, toolbar, unpaidNote,
}: {
  rows: BillView[]; vendors: Option[]; brands: Option[]; month: string; filtered: boolean; autoOpen?: boolean;
  /** Wix-style filter toolbar shown inside the card, right above the table it filters. */
  toolbar?: React.ReactNode;
  unpaidNote?: string;
}) {
  const [mode, setMode] = useState<Mode>(autoOpen ? { kind: "bill", bill: null } : null);
  useClearNewParam(autoOpen);
  const [pending, startTransition] = useTransition();
  const act = (fn: () => Promise<{ error: string | null }>, done: string) =>
    startTransition(async () => {
      const res = await fn();
      if (res.error) toast.error(res.error);
      else toast.success(done);
    });

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between">
        <div>
          <CardTitle>Bills <span className="font-normal text-gray-400 dark:text-muted-foreground">{rows.length}</span></CardTitle>
          {unpaidNote && <p className="text-xs text-muted-foreground">{unpaidNote}</p>}
        </div>
        <Button onClick={() => setMode({ kind: "bill", bill: null })}>Add bill</Button>
      </CardHeader>
      <CardContent className="space-y-4">
        {toolbar}
        {rows.length === 0 ? (
          <EmptyState title={filtered ? "No bills match" : "No bills yet"} message={filtered ? "Change or clear the filters." : "Add a bill by hand or upload the bills file below."} />
        ) : (
          <div className="overflow-x-auto">
            {/* The page has its own server search (q) above, so no table search. */}
            <Table data-testid="bills-table" search={false}>
              <TableHeader>
                <TableRow>
                  <TableHead>Bill no</TableHead><TableHead>Vendor · brand</TableHead>
                  <TableHead className="text-right">Amount (BDT)</TableHead><TableHead>Status</TableHead><TableHead>Age · bill date</TableHead><TableHead />
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((r) => {
                  const paid = r.status === "payment_done";
                  return (
                    <TableRow key={r.id} data-testid={`bill-${r.billNo}`}>
                      <TableCell>
                        <button type="button" className="font-medium text-primary underline-offset-2 hover:underline" onClick={() => setMode({ kind: "bill", bill: r })}>{r.billNo}</button>
                        {r.note && <p className="max-w-56 truncate text-xs text-muted-foreground" title={r.note}>{r.note}</p>}
                      </TableCell>
                      <TableCell>
                        <p>{r.vendorName ?? "No vendor"}</p>
                        <p className="text-xs text-muted-foreground">{r.brandName ?? "No brand"}</p>
                      </TableCell>
                      <TableCell className="text-right tabular-nums">{formatTaka(r.amount)}</TableCell>
                      <TableCell>
                        <StatusChip status={r.status} />
                        {r.openReminderId && <span className="ml-1 rounded-md bg-accent px-2 py-0.5 text-xs text-accent-foreground">Reminder on</span>}
                      </TableCell>
                      <TableCell>
                        {paid ? <span className="text-xs text-muted-foreground">Paid {r.paidAt}</span> : <AgeChip days={r.ageDays} bucket={r.bucket} />}
                        <p className="mt-1 text-xs text-muted-foreground">Billed {r.billDate}</p>
                      </TableCell>
                      <TableCell className="text-right whitespace-nowrap">
                        {!paid && <Button size="sm" variant="secondary" disabled={pending} onClick={() => act(() => markPaidAction(r.id), `${r.billNo} marked paid`)}>Mark paid</Button>}
                        {/* Wix-style "⋯" menu keeps less frequent actions out of the way (Hick's law). */}
                        <DropdownMenu>
                          <DropdownMenuTrigger aria-label={`More actions for ${r.billNo}`}
                            className="ml-1 inline-grid size-9 place-items-center rounded-lg border border-border bg-card text-gray-600 hover:bg-gray-50 dark:text-muted-foreground dark:hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none">
                            <MoreHorizontal className="size-4" aria-hidden />
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end" className="w-48">
                            <DropdownMenuItem onClick={() => setMode({ kind: "bill", bill: r })}><Pencil aria-hidden />Open bill</DropdownMenuItem>
                            <DropdownMenuItem onClick={() => setMode({ kind: "note", bill: r })}><StickyNote aria-hidden />Note</DropdownMenuItem>
                            {!paid && !r.openReminderId && (
                              <DropdownMenuItem onClick={() => act(() => remindAction(r.id), "Reminder added to Home")}><BellRing aria-hidden />Remind</DropdownMenuItem>
                            )}
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        )}
      </CardContent>

      <Dialog open={mode !== null} onOpenChange={(o) => !o && setMode(null)}>
        <DialogContent className="sm:max-w-2xl">
          {mode?.kind === "bill" && <BillForm key={mode.bill?.id ?? "new"} bill={mode.bill} vendors={vendors} brands={brands} month={month} onDone={() => setMode(null)} />}
          {mode?.kind === "note" && <NoteForm bill={mode.bill} onDone={() => setMode(null)} />}
        </DialogContent>
      </Dialog>
    </Card>
  );
}

function NoteForm({ bill, onDone }: { bill: BillView; onDone: () => void }) {
  const [note, setNote] = useState(bill.note ?? "");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const save = () =>
    startTransition(async () => {
      const res = await setNoteAction(bill.id, note);
      if (res.error) return setError(res.error);
      toast.success("Note saved");
      onDone();
    });
  return (
    <>
      <DialogHeader><DialogTitle>Note for {bill.billNo}</DialogTitle></DialogHeader>
      <Textarea aria-label="Bill note" value={note} onChange={(e) => setNote(e.target.value)} placeholder="For example: sent to finance on 3 Nov" />
      {error && <p role="alert" className="text-sm text-red-700 dark:text-red-400">{error}</p>}
      <DialogFooter><Button onClick={save} disabled={pending}>{pending ? "Saving…" : "Save note"}</Button></DialogFooter>
    </>
  );
}

export function BillForm({ bill, vendors, brands, month, onDone }: { bill: BillView | null; vendors: Option[]; brands: Option[]; month: string; onDone: () => void }) {
  const [f, setF] = useState({
    billNo: bill?.billNo ?? "", poNo: bill?.poNo ?? "", vendorId: String(bill?.vendorId ?? ""), brandId: String(bill?.brandId ?? ""),
    month: bill?.month ?? month, billDate: bill?.billDate ?? "", amount: bill ? String(bill.amount) : "",
    vatAmount: bill?.vatAmount == null ? "" : String(bill.vatAmount), status: bill?.status ?? "unpaid", paidAt: bill?.paidAt ?? "", note: bill?.note ?? "",
  });
  const [history, setHistory] = useState<History | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value }));
  const pick = (k: keyof typeof f) => (v: string) => setF((x) => ({ ...x, [k]: v }));

  useEffect(() => {
    if (bill) billHistoryAction(bill.id).then((r) => setHistory(r.rows), () => setHistory([]));
  }, [bill]);

  function save() {
    setError(null);
    startTransition(async () => {
      const res = await saveBillAction(bill?.id ?? null, {
        billNo: f.billNo, poNo: f.poNo, vendorId: f.vendorId ? Number(f.vendorId) : null, brandId: f.brandId ? Number(f.brandId) : null,
        month: f.month, billDate: f.billDate, amount: parseAmount(f.amount) ?? NaN, vatAmount: parseAmount(f.vatAmount),
        status: f.status, paidAt: f.paidAt || null, note: f.note,
      });
      if (res.error) return setError(res.error);
      toast.success(bill ? "Bill updated" : "Bill added");
      onDone();
    });
  }
  function remove() {
    if (!bill || !confirm(`Delete bill ${bill.billNo}?`)) return;
    startTransition(async () => {
      const res = await deleteBillAction(bill.id);
      if (res.error) return setError(res.error);
      toast.success("Bill deleted");
      onDone();
    });
  }

  return (
    <>
      <DialogHeader><DialogTitle>{bill ? `Bill ${bill.billNo}` : "Add bill"}</DialogTitle></DialogHeader>
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="flex flex-col gap-1">Bill no<Input aria-label="Bill no" value={f.billNo} onChange={set("billNo")} /></label>
        <label className="flex flex-col gap-1">PO no<Input aria-label="PO no" value={f.poNo} onChange={set("poNo")} /></label>
        <label className="flex flex-col gap-1">Month<Input aria-label="Bill month" type="month" value={f.month} onChange={set("month")} /></label>
        <label className="flex flex-col gap-1">Vendor
          <FormSelect aria-label="Bill vendor" className="w-full" value={f.vendorId} onValueChange={pick("vendorId")}
            options={[{ value: "", label: "Not set" }, ...vendors.map((v) => ({ value: String(v.id), label: v.name }))]} />
        </label>
        <label className="flex flex-col gap-1">Brand
          <FormSelect aria-label="Bill brand" className="w-full" value={f.brandId} onValueChange={pick("brandId")}
            options={[{ value: "", label: "Not set" }, ...brands.map((b) => ({ value: String(b.id), label: b.name }))]} />
        </label>
        <label className="flex flex-col gap-1">Bill date<Input aria-label="Bill date" type="date" value={f.billDate} onChange={set("billDate")} /></label>
        <label className="flex flex-col gap-1">Amount (BDT, with VAT)<Input aria-label="Bill amount" inputMode="numeric" value={f.amount} onChange={set("amount")} /></label>
        <label className="flex flex-col gap-1">VAT (BDT)<Input aria-label="Bill VAT" inputMode="numeric" value={f.vatAmount} onChange={set("vatAmount")} /></label>
        <label className="flex flex-col gap-1">Status
          <FormSelect aria-label="Bill status" className="w-full" value={f.status} onValueChange={pick("status")}
            options={BILL_STATUSES.map((s) => ({ value: s, label: BILL_STATUS_LABELS[s] }))} />
        </label>
        {f.status === "payment_done" && (
          <label className="flex flex-col gap-1">Paid on<Input aria-label="Bill paid on" type="date" value={f.paidAt} onChange={set("paidAt")} /></label>
        )}
        <label className="flex flex-col gap-1 sm:col-span-3">Note<Textarea aria-label="Bill form note" value={f.note} onChange={set("note")} /></label>
      </div>
      {bill && (
        <div className="rounded-lg border border-border p-3 text-sm">
          <p className="mb-1 font-medium">History</p>
          {history === null ? <p className="text-muted-foreground">Loading…</p> : history.length === 0 ? <p className="text-muted-foreground">No changes yet.</p> : (
            <ul className="max-h-36 space-y-1 overflow-y-auto" data-testid="bill-history">
              {history.map((h) => (
                <li key={h.id} className="flex justify-between gap-2 text-gray-600 dark:text-muted-foreground">
                  <span>{h.reason ?? (h.action === "create" ? "Added" : h.action === "upload" ? "Uploaded" : "Edited")}{h.after?.status ? ` · ${BILL_STATUS_LABELS[h.after.status as keyof typeof BILL_STATUS_LABELS] ?? h.after.status}` : ""}</span>
                  <span className="text-xs text-gray-400 dark:text-muted-foreground">{new Date(h.at).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</span>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-2 text-xs text-muted-foreground">Month {formatMonth(bill.month)} · {bill.source === "manual" ? "Manual edit" : "Uploaded"}</p>
        </div>
      )}
      {error && <p role="alert" className="text-sm text-red-700 dark:text-red-400">{error}</p>}
      <DialogFooter className="gap-2">
        {bill && <Button variant="ghost" onClick={remove} disabled={pending}>Delete</Button>}
        <Button onClick={save} disabled={pending}>{pending ? "Saving…" : "Save bill"}</Button>
      </DialogFooter>
    </>
  );
}
