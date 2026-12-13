"use client";

import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { DivisionName } from "@/lib/ooh/divisions";
import { mnText } from "@/lib/pages/mn-format";
import type { OohView } from "@/lib/pages/ooh";
import { DASH } from "@/lib/pages/ooh-texts";
import { cn } from "@/lib/utils";

// The division table beside the map: the builder's rows in its order (by the chosen metric), then the Total row.
// A row (or its name, by keyboard) selects that division on the map; again clears it. The shared Table's gliding
// highlight shows the hover, so a row keeps no hover tint of its own. Zero shows a dash. A Not on map row
// (sites with no usable pin) comes before Total when there are any, so the rows add up.

const RIGHT = "text-right tabular-nums";
const WRAP = "min-w-[4.5rem] text-right leading-tight whitespace-normal";
const count = (n: number) => (n ? String(n) : DASH);
const mn = (n: number) => (n ? mnText(n) : DASH);

export function DivisionTable({ view, selected, onSelect }: { view: OohView; selected: DivisionName | null; onSelect(name: DivisionName): void }) {
  const t = view.total;
  const note = `Contract = full cost of the sites; ${view.fyLabel} = the part of each contract in that financial year (cost spread evenly by day).`;
  return (
    <div className="min-w-0 space-y-3">
      {/* Compact cells, and the long headings and brands wrap, so all seven columns fit beside the map at a laptop width.
          The eight divisions and a Total sit beside the map, so no table search. Phone cards: every field (six short
          ones), so no Show all inside a row that selects a division. */}
      <Table data-testid="ooh-division-table" search={false} phone={{ keys: "all" }}
        className="w-full border-separate border-spacing-0 text-sm [&_td]:px-2 [&_th]:px-2"
        container={{
          tabIndex: 0, role: "region", "aria-label": "Billboard sites by division",
          className: "min-w-0 overflow-x-auto rounded-md focus-visible:ring-2 focus-visible:ring-primary/40 focus-visible:outline-none",
        }}>
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead>Division</TableHead>
            <TableHead className="text-right">Sites</TableHead>
            <TableHead className="text-right">Live</TableHead>
            <TableHead className={WRAP}>Contract (Mn)</TableHead>
            <TableHead className={WRAP}>{`FY ${view.fyShort} (Mn)`}</TableHead>
            <TableHead className="text-right">Share</TableHead>
            <TableHead>Brands</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {view.divisions.map((d) => {
            const on = selected === d.name;
            return (
              <TableRow key={d.name} onClick={() => onSelect(d.name)} data-selected={on || undefined}
                className={cn("cursor-pointer", on && "bg-primary/10 dark:bg-primary/20")}>
                <TableCell className="border-b">
                  <button type="button" aria-pressed={on} onClick={(e) => { e.stopPropagation(); onSelect(d.name); }}
                    className="flex items-center gap-2 rounded-sm font-semibold max-sm:min-h-11 text-foreground focus-visible:ring-2 focus-visible:ring-primary/40 focus-visible:outline-none">
                    <span className="size-2.5 shrink-0 rounded-[3px]" style={{ backgroundColor: d.color }} aria-hidden />
                    {d.name}
                  </button>
                </TableCell>
                <TableCell className={cn("border-b", RIGHT)}>{count(d.sites)}</TableCell>
                <TableCell className={cn("border-b", RIGHT)}>{count(d.live)}</TableCell>
                <TableCell className={cn("border-b", RIGHT)}>{mn(d.contractMn)}</TableCell>
                <TableCell className={cn("border-b", RIGHT)}>{mn(d.fyMn)}</TableCell>
                <TableCell className={cn("border-b text-muted-foreground", RIGHT)}>{d.share}</TableCell>
                <TableCell className="min-w-24 border-b text-xs leading-snug whitespace-normal text-muted-foreground">{d.brands}</TableCell>
              </TableRow>
            );
          })}
          {/* Sites with no usable pin: not a division, so not clickable (and no row glide); here so the rows add up to the Total. */}
          {view.notOnMap && (
            <TableRow data-testid="ooh-division-not-on-map" data-no-glide="" className="hover:bg-transparent">
              <TableCell className="border-b font-semibold text-muted-foreground">
                <span className="flex items-center gap-2">
                  <span className="size-2.5 shrink-0 rounded-[3px] border border-dashed border-muted-foreground" aria-hidden />
                  Not on map
                </span>
              </TableCell>
              <TableCell className={cn("border-b", RIGHT)}>{count(view.notOnMap.sites)}</TableCell>
              <TableCell className={cn("border-b", RIGHT)}>{count(view.notOnMap.live)}</TableCell>
              <TableCell className={cn("border-b", RIGHT)}>{mn(view.notOnMap.contractMn)}</TableCell>
              <TableCell className={cn("border-b", RIGHT)}>{mn(view.notOnMap.fyMn)}</TableCell>
              <TableCell className={cn("border-b text-muted-foreground", RIGHT)}>{view.notOnMap.share}</TableCell>
              <TableCell className="border-b" />
            </TableRow>
          )}
        </TableBody>
        <TableFooter className="bg-transparent">
          <TableRow className="hover:bg-transparent">
            <TableCell className="font-semibold text-foreground">Total</TableCell>
            <TableCell className={cn("font-semibold text-foreground", RIGHT)}>{count(t.sites)}</TableCell>
            <TableCell className={cn("font-semibold text-foreground", RIGHT)}>{count(t.live)}</TableCell>
            <TableCell className={cn("font-semibold text-foreground", RIGHT)}>{mn(t.contractMn)}</TableCell>
            <TableCell className={cn("font-semibold text-foreground", RIGHT)}>{mn(t.fyMn)}</TableCell>
            <TableCell className={cn("font-semibold text-foreground", RIGHT)}>{t.fyMn ? "100%" : DASH}</TableCell>
            <TableCell />
          </TableRow>
        </TableFooter>
      </Table>
      <p className="text-xs leading-relaxed text-muted-foreground">{view.noPin.text ? `${note} ${view.noPin.text}` : note}</p>
    </div>
  );
}
