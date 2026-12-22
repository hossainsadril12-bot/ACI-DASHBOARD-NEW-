"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { FormSelect } from "@/components/ui/form-select";
import { Input } from "@/components/ui/input";
import { formatMillion, formatTaka, parseAmount } from "@/lib/money";
import { BAD_PLANNED_AMOUNT, PLAN_CHANNELS, isTaka, type CampaignStatus, type CampaignView, type PlanChannel } from "@/lib/plan";
import { deleteCampaignAction, saveCampaignAction } from "./actions";

type Option = { id: number; name: string };
type Line = { channel: PlanChannel; amount: string };

/** The first channel not used yet, in list order; undefined when all are used. */
export const freeChannel = (used: PlanChannel[]) => PLAN_CHANNELS.find((c) => !used.includes(c.code))?.code;

export function CampaignDialog({
  open,
  onOpenChange,
  campaign,
  brands,
  defaultStart,
  defaultBrandId,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  campaign: CampaignView | null;
  brands: Option[];
  defaultStart: string;
  defaultBrandId?: number;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl">
        {open && (
          <CampaignForm
            key={campaign?.id ?? "new"}
            campaign={campaign}
            brands={brands}
            defaultStart={defaultStart}
            defaultBrandId={defaultBrandId}
            onDone={() => onOpenChange(false)}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

export function CampaignForm({
  campaign,
  brands,
  defaultStart,
  defaultBrandId,
  onDone,
}: {
  campaign: CampaignView | null;
  brands: Option[];
  defaultStart: string;
  defaultBrandId?: number;
  onDone: () => void;
}) {
  const [brandId, setBrandId] = useState(String(campaign?.brandId ?? defaultBrandId ?? brands[0]?.id ?? ""));
  const [name, setName] = useState(campaign?.name ?? "");
  const [startDate, setStartDate] = useState(campaign?.startDate ?? defaultStart);
  const [endDate, setEndDate] = useState(campaign?.endDate ?? defaultStart);
  const [status, setStatus] = useState<CampaignStatus>(campaign?.status ?? "planned");
  const [notes, setNotes] = useState(campaign?.notes ?? "");
  const [lines, setLines] = useState<Line[]>(
    campaign?.lines.map((l) => ({ channel: l.code, amount: String(l.plannedAmount) })) ?? [{ channel: PLAN_CHANNELS[0].code, amount: "" }],
  );
  const nextChannel = freeChannel(lines.map((l) => l.channel));
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  // Lines whose amount is blank, not a number or not whole taka are left out here: the total skips them, Save refuses them.
  const planned = lines.flatMap((l) => {
    const plannedAmount = parseAmount(l.amount);
    return isTaka(plannedAmount) ? [{ channel: l.channel, plannedAmount }] : [];
  });
  const total = planned.reduce((sum, l) => sum + l.plannedAmount, 0);
  const setLine = (i: number, patch: Partial<Line>) => setLines((ls) => ls.map((l, j) => (j === i ? { ...l, ...patch } : l)));

  function save() {
    if (planned.length < lines.length) return setError(BAD_PLANNED_AMOUNT);
    setError(null);
    startTransition(async () => {
      const res = await saveCampaignAction(campaign?.id ?? null, {
        brandId: Number(brandId),
        name,
        startDate,
        endDate,
        status,
        notes,
        lines: planned,
      });
      if (res.error) return setError(res.error);
      toast.success(campaign ? "Campaign updated" : "Campaign added");
      onDone();
    });
  }

  function remove() {
    if (!campaign || !confirm(`Delete "${campaign.name}"? This cannot be undone.`)) return;
    startTransition(async () => {
      const res = await deleteCampaignAction(campaign.id);
      if (res.error) return setError(res.error);
      toast.success("Campaign deleted");
      onDone();
    });
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>{campaign ? "Edit campaign" : "Add campaign"}</DialogTitle>
      </DialogHeader>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="flex flex-col gap-1">
          Brand
          <FormSelect aria-label="Campaign brand" className="w-full" value={brandId} onValueChange={setBrandId}
            options={brands.map((b) => ({ value: String(b.id), label: b.name }))} />
        </label>
        <label className="flex flex-col gap-1">
          Campaign name
          <Input aria-label="Campaign name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Puja TV burst" />
        </label>
        <label className="flex flex-col gap-1">
          Start date
          <Input aria-label="Start date" type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
        </label>
        <label className="flex flex-col gap-1">
          End date
          <Input aria-label="End date" type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} />
        </label>
        <label className="flex flex-col gap-1">
          Status
          <FormSelect aria-label="Status" className="w-full" value={status} onValueChange={(v) => setStatus(v as CampaignStatus)}
            options={[{ value: "planned", label: "Planned" }, { value: "live", label: "Live" }, { value: "done", label: "Done" }]} />
        </label>
        <label className="flex flex-col gap-1">
          Notes
          <Input aria-label="Notes" value={notes} onChange={(e) => setNotes(e.target.value)} />
        </label>
      </div>

      <fieldset className="space-y-2">
        <legend className="mb-1 font-medium">Planned cost by channel (BDT, with VAT)</legend>
        {lines.map((l, i) => (
          <div key={i} className="flex gap-2">
            {/* The channel keeps a fixed width so its name always shows; the amount takes the rest. */}
            <FormSelect aria-label={`Channel ${i + 1}`} className="w-36 shrink-0 sm:w-44" value={l.channel} onValueChange={(v) => setLine(i, { channel: v as PlanChannel })}
              options={PLAN_CHANNELS.map((c) => ({ value: c.code, label: c.name }))} />
            <Input
              aria-label={`Amount ${i + 1}`}
              className="min-w-0 flex-1"
              inputMode="numeric"
              value={l.amount}
              onChange={(e) => setLine(i, { amount: e.target.value })}
            />
            <Button type="button" variant="ghost" size="sm" aria-label={`Remove channel ${i + 1}`} disabled={lines.length === 1}
              onClick={() => setLines((ls) => ls.filter((_, j) => j !== i))}>
              ×
            </Button>
          </div>
        ))}
        <div className="flex items-center justify-between">
          <Button type="button" variant="outline" size="sm" disabled={!nextChannel}
            onClick={() => nextChannel && setLines((ls) => [...ls, { channel: nextChannel, amount: "" }])}>
            Add channel
          </Button>
          <p className="text-sm text-gray-600 dark:text-muted-foreground">Total: {formatTaka(total)} BDT ({formatMillion(total)}M)</p>
        </div>
      </fieldset>

      {error && <p role="alert" className="text-sm text-red-700 dark:text-red-400">{error}</p>}

      <DialogFooter className="flex-row justify-between sm:justify-between">
        {campaign ? (
          <Button type="button" variant="destructive" onClick={remove} disabled={pending}>Delete</Button>
        ) : <span />}
        <Button type="button" onClick={save} disabled={pending}>{pending ? "Saving…" : "Save campaign"}</Button>
      </DialogFooter>
    </>
  );
}
