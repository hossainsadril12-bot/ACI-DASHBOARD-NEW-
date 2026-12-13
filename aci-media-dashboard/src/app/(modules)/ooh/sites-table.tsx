"use client";

import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { OohSiteView } from "@/lib/pages/ooh";
import { DASH, NO_DATES } from "@/lib/pages/ooh-texts";
import { cn } from "@/lib/utils";
import { DivisionPill, NotOnMapPill, orDash, StatusPill } from "./ooh-pills";
import { useOohAdmin } from "./admin/admin-context";
import { useOohSites } from "./ooh-sites-context";
import { OohColumnsScope } from "./sites-columns";
import { photoUrl } from "./site-dialog";

// All billboard sites, in the builder's order (SL, blank last, then location). Money is whole BDT in en-IN grouping,
// already formatted by the builder. A location (or View) shows the site on the map; a photo opens the pop-up.
// The admin also gets + Photo for a site with no photo, Set on map / Move pin in the Map pin column, and Edit on every
// row; a viewer gets none of them.

const RIGHT = "text-right tabular-nums";
const MUTED = "text-muted-foreground";
// On a phone each of these text buttons is a 44 px touch target (max-sm:min-h-11).
const LINK = "rounded-sm max-sm:min-h-11 text-left font-medium text-foreground underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:ring-primary/40 focus-visible:outline-none";
const CELL = "border-b";

export function SitesTable({ sites, fyShort }: { sites: OohSiteView[]; fyShort: string }) {
  const { focusSite, openSite, startPick, endPick } = useOohSites();
  const admin = useOohAdmin();
  /** An admin dialog takes over from pick mode. */
  const edit = (siteId: string, photos?: boolean) => { endPick(); admin?.open({ kind: "edit", siteId, ...(photos ? { photos } : {}) }); };
  const heads = ["SL", "Photo", "Location", "Division", "Brand", "Size / format", "Vendor", "Business", "Status", "Period"];
  const money = ["Contract cost (BDT)", "Per month", `FY ${fyShort} (BDT)`];
  return (
    // A focusable region, so a keyboard can scroll the wide table on a phone; the page itself never scrolls sideways.
    // The Columns scope wraps the region and the table search above it.
    // Phone cards: titled by the location (column 2; SL, column 0, is often a dash), with brand, status, period and the
    // FY cost.
    <OohColumnsScope>
      <Table searchLabel="Search billboard sites" columns={false} phone={{ keys: [2, 4, 8, 9, 12], title: 2 }} className="w-full border-separate border-spacing-0 text-sm" container={{
        "data-testid": "ooh-sites-table", tabIndex: 0, role: "region", "aria-label": "All billboard sites",
        className: "min-w-0 overflow-x-auto rounded-md focus-visible:ring-2 focus-visible:ring-primary/40 focus-visible:outline-none",
      }}>
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            {heads.map((h) => <TableHead key={h}>{h}</TableHead>)}
            {money.map((h) => <TableHead key={h} className="text-right">{h}</TableHead>)}
            <TableHead>Map pin</TableHead>
            {/* relative: the hidden label is absolute, and must stay inside the table's scroll box (else a phone page scrolls sideways). */}
            {admin && <TableHead className="relative"><span className="sr-only">Edit</span></TableHead>}
          </TableRow>
        </TableHeader>
        <TableBody>
          {sites.map((s) => (
            <TableRow key={s.id}>
              <TableCell className={cn(CELL, MUTED)}>{orDash(s.sl)}</TableCell>
              <TableCell className={CELL}>
                {s.photos.length ? (
                  <button type="button" onClick={() => openSite(s.id)} aria-label={`Photos of ${s.location}`}
                    className="block overflow-hidden rounded-md ring-1 ring-border focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none">
                    {/* eslint-disable-next-line @next/next/no-img-element -- served by our own route */}
                    <img src={photoUrl(s.photos[0])} alt="" className="h-9 w-12 object-cover" />
                  </button>
                ) : admin ? (
                  <button type="button" onClick={() => edit(s.id, true)} aria-label={`Add a photo of ${s.location}`}
                    className={cn(LINK, "text-xs whitespace-nowrap text-primary dark:text-primary")}>+ Photo</button>
                ) : <span className={MUTED}>{DASH}</span>}
              </TableCell>
              <TableCell className={cn(CELL, "whitespace-normal")}>
                <button type="button" onClick={() => focusSite(s.id)} className={cn(LINK, "block min-w-32 max-w-56 break-words")}>{orDash(s.location)}</button>
                {s.city && <span className={cn("mt-0.5 block text-xs", MUTED)}>{s.city}</span>}
              </TableCell>
              <TableCell className={CELL}><DivisionPill name={s.division} /></TableCell>
              <TableCell className={cn(CELL, "min-w-32 max-w-48 whitespace-normal break-words")}>{orDash(s.brand)}</TableCell>
              <TableCell className={CELL}>{orDash(s.size)}</TableCell>
              <TableCell className={CELL}>{orDash(s.vendor)}</TableCell>
              <TableCell className={cn(CELL, s.business === DASH && MUTED)}>{s.business}</TableCell>
              <TableCell className={CELL}><StatusPill status={s.status} /></TableCell>
              <TableCell className={cn(CELL, s.period === DASH && MUTED)}>{s.period}</TableCell>
              <TableCell className={cn(CELL, RIGHT)}>{orDash(s.costText)}</TableCell>
              <TableCell className={cn(CELL, RIGHT, s.perMonthText === NO_DATES && MUTED)}>{orDash(s.perMonthText)}</TableCell>
              <TableCell className={cn(CELL, RIGHT)}>{orDash(s.fyText)}</TableCell>
              <TableCell className={CELL}>
                <span className="flex items-center gap-2 max-sm:flex-wrap">
                  {s.division ? (
                    <>
                      <button type="button" onClick={() => focusSite(s.id)} aria-label={`View ${s.location} on the map`}
                        className={cn(LINK, "text-primary dark:text-primary")}>View</button>
                      <span className={cn("text-xs tabular-nums", MUTED)}>{s.pinText}</span>
                    </>
                  ) : <NotOnMapPill />}
                  {admin && (
                    <button type="button" onClick={(e) => startPick(s.id, e.currentTarget)} aria-label={`${s.division ? "Move pin" : "Set on map"}: ${s.location}`}
                      className={cn(LINK, "text-xs whitespace-nowrap text-primary dark:text-primary")}>{s.division ? "Move pin" : "Set on map"}</button>
                  )}
                </span>
              </TableCell>
              {admin && (
                <TableCell className={cn(CELL, "text-right")}>
                  <Button type="button" variant="outline" size="xs" aria-label={`Edit ${s.location}`} onClick={() => edit(s.id)}>Edit</Button>
                </TableCell>
              )}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </OohColumnsScope>
  );
}
