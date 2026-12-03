"use client";

import { useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { OohSiteView } from "@/lib/pages/ooh";
import { DASH } from "@/lib/pages/ooh-texts";
import { cn } from "@/lib/utils";
import { useOohAdmin } from "./admin/admin-context";
import { DivisionPill, LivePill, orDash } from "./ooh-pills";

// The site pop-up: the photo viewer and every field of one billboard site, read-only. Esc or Close shuts it.
// Photos are served at /api/ooh/photos/<id>. The admin also gets Edit, which swaps this pop-up for the edit form, and
// Set on map / Move pin, which closes it and starts pick mode on the map.

export const photoUrl = (id: string) => `/api/ooh/photos/${encodeURIComponent(id)}`;

export function SiteDialog({ site, onClose, onPick }: { site: OohSiteView | null; onClose(): void; onPick?: (id: string) => void }) {
  // Keeps the last site while the pop-up fades out after closing.
  const [last, setLast] = useState(site);
  if (site && site !== last) setLast(site);
  const shown = site ?? last;
  return (
    <Dialog open={site !== null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent showCloseButton={false} className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-2xl">
        {shown && <SiteDetails key={shown.id} site={shown} onClose={onClose} onPick={onPick && (() => onPick(shown.id))} />}
      </DialogContent>
    </Dialog>
  );
}

const NUMERIC = new Set(["Start", "End", "Cost (BDT)", "Latitude", "Longitude"]);

/** The pop-up's content: photos, every field, Close, and for the admin only Set on map / Move pin and Edit. */
export function SiteDetails({ site, onClose, onPick }: { site: OohSiteView; onClose(): void; onPick?: () => void }) {
  const admin = useOohAdmin();
  const fields: [string, ReactNode][] = [
    ["Brand", orDash(site.brand)],
    ["Location", orDash(site.location)],
    ["City / district", orDash(site.city)],
    ["Size / format", orDash(site.size)],
    ["Vendor", orDash(site.vendor)],
    ["Business", orDash(site.business)],
    ["Division", site.division ? <DivisionPill name={site.division} /> : DASH],
    ["Start", orDash(site.start)],
    ["End", orDash(site.end)],
    ["Cost (BDT)", orDash(site.costText)],
    ["Latitude", orDash(site.latText)],
    ["Longitude", orDash(site.lngText)],
  ];
  return (
    <>
      <DialogHeader>
        <DialogTitle className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 pr-2">
          <span className="min-w-0 break-words">{orDash(site.location)}</span>
          {site.city && <span className="text-base font-normal text-muted-foreground">{site.city}</span>}
          {site.live && <LivePill />}
        </DialogTitle>
        <DialogDescription className="sr-only">Billboard site details</DialogDescription>
      </DialogHeader>
      <Photos photos={site.photos} location={site.location} />
      <dl className="grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2">
        {fields.map(([label, value]) => (
          <div key={label} className="min-w-0 border-b border-border/60 pb-2">
            <dt className="text-xs text-muted-foreground">{label}</dt>
            <dd className={cn("mt-0.5 break-words text-foreground", NUMERIC.has(label) && "tabular-nums")}>{value}</dd>
          </div>
        ))}
      </dl>
      <DialogFooter showCloseButton>
        {admin && onPick && (
          <Button type="button" variant="outline" onClick={() => { onClose(); onPick(); }}>{site.division ? "Move pin" : "Set on map"}</Button>
        )}
        {admin && (
          <Button type="button" variant="outline" onClick={() => { onClose(); admin.open({ kind: "edit", siteId: site.id }); }}>Edit</Button>
        )}
      </DialogFooter>
    </>
  );
}

function Photos({ photos, location }: { photos: string[]; location: string }) {
  const [i, setI] = useState(0);
  if (!photos.length) {
    return (
      <div className="flex h-36 items-center justify-center rounded-lg border border-dashed border-border bg-gray-50 text-sm text-muted-foreground dark:bg-muted/40">
        No billboard photo yet
      </div>
    );
  }
  const current = photos[Math.min(i, photos.length - 1)];
  return (
    <div className="space-y-2">
      {/* eslint-disable-next-line @next/next/no-img-element -- served by our own route; sizes vary per upload */}
      <img src={photoUrl(current)} alt={`Billboard at ${location}`} className="aspect-[4/3] w-full rounded-lg bg-muted object-cover" />
      {photos.length > 1 && (
        <div className="flex flex-wrap gap-2">
          {photos.map((p, n) => (
            <button key={p} type="button" onClick={() => setI(n)} aria-label={`Photo ${n + 1} of ${photos.length}`} aria-pressed={p === current}
              className={cn("overflow-hidden rounded-md ring-offset-2 ring-offset-popover", p === current ? "ring-2 ring-primary" : "opacity-80 hover:opacity-100")}>
              {/* eslint-disable-next-line @next/next/no-img-element -- as above */}
              <img src={photoUrl(p)} alt="" className="h-[52px] w-[72px] object-cover" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
