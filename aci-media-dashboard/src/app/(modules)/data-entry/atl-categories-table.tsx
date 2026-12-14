"use client";

import { useState } from "react";
import { X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DialogFooter } from "@/components/ui/dialog";
import { FormSelect } from "@/components/ui/form-select";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { competitorCount, plural, type SetupRow } from "./atl-batch";
import { MAX_NEW_BUSINESS_NAME, MAX_OWN_BRANDS, NEW_BUSINESS, pickValue, same, type BusinessOption, type BusinessPick } from "./logic";

/** Confirm opens when every row has a business and between 1 and 50 own brands. */
export const canConfirm = (rows: SetupRow[]) =>
  rows.length > 0 && rows.every((r) => !!pickValue(r.business) && r.ownBrands.length > 0 && r.ownBrands.length <= MAX_OWN_BRANDS);

/** A row's own brands pass the limit: Confirm says so under the button. */
export const tooManyOwn = (rows: SetupRow[]) => rows.some((r) => r.ownBrands.length > MAX_OWN_BRANDS);

/** "Put them under": the ticked rows (by file index) take the business. */
export const putUnder = (rows: SetupRow[], ticked: number[], business: BusinessPick): SetupRow[] =>
  rows.map((r) => (ticked.includes(r.index) ? { ...r, business } : r));

const withOwn = (r: SetupRow, ownBrands: string[]): SetupRow => ({ ...r, ownBrands, competitors: competitorCount(r.fileBrands, ownBrands) });

/** One more of our brands, kept in the file's order. */
export function addOwn(r: SetupRow, brand: string): SetupRow {
  if (r.ownBrands.some((o) => same(o, brand))) return r;
  return withOwn(r, r.fileBrands.filter((b) => same(b, brand) || r.ownBrands.some((o) => same(o, b))));
}

export const removeOwn = (r: SetupRow, brand: string): SetupRow => withOwn(r, r.ownBrands.filter((o) => !same(o, brand)));

export const toConfirm = (rows: SetupRow[]) => rows.map((r) => ({ index: r.index, business: r.business, ownBrands: r.ownBrands }));

const businessOptions = (businesses: BusinessOption[]) => businesses.map((b) => ({ value: b.slug, label: b.name }));
/** Red when no business is picked yet, so the empty select reads "Pick a business" in red. */
const NEEDS = "border-danger-foreground/60 data-placeholder:text-danger-foreground";

/** The bar over the table while rows are ticked: put them all under one business, or a new one typed here. */
export function TickedBar({ count, businesses, onPut }: { count: number; businesses: BusinessOption[]; onPut: (b: BusinessPick) => void }) {
  const [typing, setTyping] = useState(false);
  const [name, setName] = useState("");
  const commit = () => {
    if (name.trim()) onPut({ value: NEW_BUSINESS, newName: name });
    setTyping(false);
    setName("");
  };
  return (
    <div role="group" aria-label="Ticked categories" className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border border-border bg-accent px-3 py-2">
      <span className="text-sm font-medium text-foreground tabular-nums">{`${count} ticked`}</span>
      <span className="text-sm text-muted-foreground">Put them under</span>
      <FormSelect aria-label="Put the ticked categories under" size="sm" className="w-full min-w-0 sm:w-48" placeholder="Pick a business"
        value="" options={businessOptions(businesses)} onValueChange={(v) => { if (v) onPut({ value: v, newName: "" }); }} />
      {typing ? (
        <Input autoFocus aria-label="New business name for the ticked categories" value={name} maxLength={MAX_NEW_BUSINESS_NAME} className="h-8 w-full sm:w-48"
          onChange={(e) => setName(e.target.value)} onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === "Enter") { e.preventDefault(); commit(); }
            if (e.key === "Escape") { e.stopPropagation(); setTyping(false); setName(""); }
          }} />
      ) : (
        <Button variant="outline" size="sm" onClick={() => setTyping(true)}>New business</Button>
      )}
    </div>
  );
}

/** A row's business: the businesses on the list, then New business… with a name box. */
function BusinessCell({ row, businesses, onPick }: { row: SetupRow; businesses: BusinessOption[]; onPick: (b: BusinessPick) => void }) {
  const empty = !pickValue(row.business);
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <FormSelect aria-label={`Business for ${row.name}`} value={row.business.value} size="sm" placeholder="Pick a business"
        className={cn("w-full min-w-0", row.business.value === "" && NEEDS)}
        options={[...businessOptions(businesses), { value: NEW_BUSINESS, label: "New business…" }]}
        onValueChange={(v) => onPick({ value: v, newName: v === NEW_BUSINESS ? row.business.newName : "" })} />
      {row.business.value === NEW_BUSINESS && (
        <Input aria-label={`New business name for ${row.name}`} aria-invalid={empty || undefined} value={row.business.newName}
          maxLength={MAX_NEW_BUSINESS_NAME} className="h-8 w-full" placeholder="Business name"
          onChange={(e) => onPick({ value: NEW_BUSINESS, newName: e.target.value })} />
      )}
    </div>
  );
}

/** Our brands: removable green chips, and + add from the file's other brands. */
function OwnBrands({ row, onRow }: { row: SetupRow; onRow: (r: SetupRow) => void }) {
  const rest = row.fileBrands.filter((b) => !row.ownBrands.some((o) => same(o, b)));
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-1.5">
      {row.ownBrands.map((b) => (
        <Badge key={b} variant="success" className="max-w-full pr-0.5 max-md:h-11">
          <span className="min-w-0 truncate" title={b}>{b}</span>
          <button type="button" aria-label={`Remove ${b} from ${row.name}`} onClick={() => onRow(removeOwn(row, b))}
            className="flex size-5 shrink-0 items-center justify-center rounded-sm hover:bg-background/60 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset focus-visible:outline-none max-md:size-11">
            <X aria-hidden className="size-3" />
          </button>
        </Badge>
      ))}
      {row.ownBrands.length === 0 && <span className="text-xs font-medium text-danger-foreground">Pick an own brand</span>}
      {rest.length > 0 && (
        <FormSelect aria-label={`Add one of our brands to ${row.name}`} size="sm" className="h-7 w-auto min-w-0 max-md:h-11" placeholder="+ add"
          value="" options={rest.map((b) => ({ value: b, label: b }))} onValueChange={(v) => { if (v) onRow(addOwn(row, v)); }} />
      )}
    </div>
  );
}

const COLS = "md:grid md:grid-cols-[1.25rem_minmax(0,1fr)_minmax(0,1.2fr)_minmax(0,1.6fr)_7rem] md:items-start md:gap-3";

/**
 * The categories table (frame 16): one row per new TV category with its business and our brands. Holds a copy of the
 * rows; Confirm hands the answers back to the card, which previews the files again. On a phone each row is a card.
 */
export function AtlCategoriesTable({ rows: start, businesses, busy, refused = [], onBack, onConfirm }: {
  rows: SetupRow[]; businesses: BusinessOption[]; busy: boolean;
  /** Confirmed categories the server did not take, and why (by file index). */
  refused?: { index: number; reason: string }[];
  onBack: () => void;
  onConfirm: (next: { index: number; business: BusinessPick; ownBrands: string[] }[]) => void;
}) {
  const [rows, setRows] = useState(start);
  const [ticked, setTicked] = useState<number[]>([]);
  const setRow = (r: SetupRow) => setRows((prev) => prev.map((x) => (x.index === r.index ? r : x)));
  const refusedOf = (index: number) => refused.find((x) => x.index === index)?.reason ?? null;
  const tick = (index: number, on: boolean) => setTicked((prev) => (on ? [...prev, index] : prev.filter((i) => i !== index)));
  return (
    <>
      <div className="space-y-1">
        <h3 className="font-semibold text-foreground">TV categories</h3>
        <p className="text-sm text-muted-foreground">Check the guesses. Change any business or brand by clicking it.</p>
      </div>
      {ticked.length > 0 && <TickedBar count={ticked.length} businesses={businesses} onPut={(b) => setRows((prev) => putUnder(prev, ticked, b))} />}
      <div className="min-w-0 rounded-xl border border-border">
        <div aria-hidden className={cn("hidden border-b border-border px-4 py-2 text-xs font-medium text-muted-foreground", COLS)}>
          <span />
          <span>TV category</span>
          <span>Business</span>
          <span>Our brands</span>
          <span>Competitors</span>
        </div>
        <ul className="min-w-0 divide-y divide-border">
          {rows.map((r) => (
            <li key={r.index} data-testid="category-row" className={cn("flex min-w-0 flex-col gap-2 px-4 py-3", COLS)}>
              <label className="flex min-w-0 items-center gap-2 max-md:min-h-11 md:contents">
                <input type="checkbox" aria-label={`Tick ${r.name}`} checked={ticked.includes(r.index)} onChange={(e) => tick(r.index, e.target.checked)}
                  className="size-4 shrink-0 accent-primary focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background focus-visible:outline-none md:mt-2" />
                <span className="min-w-0 text-sm font-medium break-words text-foreground md:pt-1.5">{r.name}</span>
              </label>
              <BusinessCell row={r} businesses={businesses} onPick={(business) => setRow({ ...r, business })} />
              <OwnBrands row={r} onRow={setRow} />
              <span className="text-sm text-muted-foreground tabular-nums md:pt-1.5">{`+ ${plural(r.competitors, "competitor", "competitors")}`}</span>
              {refusedOf(r.index) && <p className="text-sm break-words text-danger-foreground md:col-span-4 md:col-start-2">{refusedOf(r.index)}</p>}
            </li>
          ))}
        </ul>
      </div>
      <DialogFooter className="flex-wrap items-center sm:justify-between">
        <p className="text-sm text-muted-foreground">Businesses you type here are added to Businesses &amp; Brands.</p>
        <div className="flex flex-col gap-1 sm:items-end">
          <div className="flex flex-col-reverse gap-2 sm:flex-row">
            <Button variant="outline" onClick={onBack}>Back</Button>
            <Button disabled={busy || !canConfirm(rows)} onClick={() => onConfirm(toConfirm(rows))}>{`Confirm ${plural(rows.length, "category", "categories")}`}</Button>
          </div>
          {tooManyOwn(rows) && <p className="text-sm text-danger-foreground">{`Our brands can be at most ${MAX_OWN_BRANDS}.`}</p>}
        </div>
      </DialogFooter>
    </>
  );
}
