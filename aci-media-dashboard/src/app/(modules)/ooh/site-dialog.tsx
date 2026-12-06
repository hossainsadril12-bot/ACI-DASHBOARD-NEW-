"use client";

import { useRef, useState, type ReactNode } from "react";
import { ChevronLeft, ChevronRight, ExternalLink } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { googleMapEmbedUrl, googleMapsLink } from "@/lib/ooh/google-map";
import type { OohSiteView } from "@/lib/pages/ooh";
import { DASH } from "@/lib/pages/ooh-texts";
import { cn } from "@/lib/utils";
import { useOohAdmin } from "./admin/admin-context";
import { DivisionPill, LivePill, orDash } from "./ooh-pills";

// The site pop-up: a large viewer, read-only. The photo on the left; on the right, the site's exact spot on a Google
// map with a link to Google Maps, then every field. One column below lg: photo, map, details. Esc or Close shuts it
// (Esc does nothing while keyboard focus is inside the Google map frame; Close and the X still work).
// Photos are served at /api/ooh/photos/<id>. The admin also gets Edit, which swaps this pop-up for the edit form, and
// Set on map / Move pin, which closes it and starts pick mode on the map.

export const photoUrl = (id: string) => `/api/ooh/photos/${encodeURIComponent(id)}`;

export function SiteDialog({ site, onClose, onPick }: { site: OohSiteView | null; onClose(): void; onPick?: (id: string) => void }) {
  // Keeps the last site while the pop-up fades out after closing.
  const [last, setLast] = useState(site);
  if (site && site !== last) setLast(site);
  const shown = site ?? last;
  // Focus starts on the pop-up itself, not the first focusable thing in it (the Google map frame), so Esc works at once.
  const popup = useRef<HTMLDivElement>(null);
  return (
    <Dialog open={site !== null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent ref={popup} initialFocus={popup} showCloseButton={false} className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-6xl">
        {shown && <SiteDetails key={shown.id} site={shown} onClose={onClose} onPick={onPick && (() => onPick(shown.id))} />}
      </DialogContent>
    </Dialog>
  );
}

const NUMERIC = new Set(["Start", "End", "Cost (BDT)", "Latitude", "Longitude"]);

/** An empty field says so in words, in muted text, instead of a bare dash. */
const given = (s: string): ReactNode => (s.trim() && s !== DASH ? s : <span className="text-muted-foreground">Not given</span>);

/** The business; brand text that matched nothing on the Brands list says so. */
function businessValue(site: OohSiteView): ReactNode {
  if (site.business.trim() && site.business !== DASH) return site.business;
  if (!site.brand.trim()) return given("");
  return (
    <>
      No business
      <span className="mt-0.5 block text-xs text-muted-foreground">Brand not on the Brands list</span>
    </>
  );
}

/** The pop-up's content: photo, map, every field, Close, and for the admin only Set on map / Move pin and Edit. */
export function SiteDetails({ site, onClose, onPick }: { site: OohSiteView; onClose(): void; onPick?: () => void }) {
  const admin = useOohAdmin();
  const fields: [string, ReactNode][] = [
    ["Brand", given(site.brand)],
    ["Location", given(site.location)],
    ["City / district", given(site.city)],
    ["Size / format", given(site.size)],
    ["Vendor", given(site.vendor)],
    ["Business", businessValue(site)],
    ["Division", <DivisionPill key="d" name={site.division} />],
    ["Start", given(site.start)],
    ["End", given(site.end)],
    ["Cost (BDT)", given(site.costText)],
    ["Latitude", given(site.latText)],
    ["Longitude", given(site.lngText)],
  ];
  return (
    <>
      <DialogHeader>
        <DialogTitle className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 pr-2">
          <span className="min-w-0 break-words">{orDash(site.location)}</span>
          {site.city && <span className="text-base font-normal text-muted-foreground">{site.city}</span>}
          {site.live && <LivePill />}
        </DialogTitle>
        <DialogDescription className="sr-only">Billboard site photo, map and details</DialogDescription>
      </DialogHeader>
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)]">
        <Photos photos={site.photos} location={site.location} />
        <div className="flex min-w-0 flex-col gap-5">
          <SiteMap pin={site.pin} location={site.location} />
          <dl data-testid="ooh-site-details" className="grid grid-cols-2 gap-x-6 gap-y-3">
            {fields.map(([label, value]) => (
              <div key={label} className="min-w-0 border-b border-border/60 pb-2">
                <dt className="text-xs text-muted-foreground">{label}</dt>
                <dd className={cn("mt-0.5 break-words text-foreground", NUMERIC.has(label) && "tabular-nums")}>{value}</dd>
              </div>
            ))}
          </dl>
        </div>
      </div>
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

const EMPTY_BOX = "flex items-center justify-center rounded-lg border border-dashed border-border bg-gray-50 px-4 text-center text-sm text-muted-foreground dark:bg-muted/40";

function Photos({ photos, location }: { photos: string[]; location: string }) {
  const [i, setI] = useState(0);
  if (!photos.length) {
    return <div data-testid="ooh-site-photo" className={cn(EMPTY_BOX, "aspect-[4/3]")}>No billboard photo yet</div>;
  }
  const at = Math.min(i, photos.length - 1);
  const current = photos[at];
  const go = (step: number) => setI((at + step + photos.length) % photos.length);
  return (
    <div data-testid="ooh-site-photo" className="min-w-0 space-y-3">
      <div className="relative">
        {/* eslint-disable-next-line @next/next/no-img-element -- served by our own route; sizes vary per upload */}
        <img src={photoUrl(current)} alt={`Billboard at ${location}`} className="aspect-[4/3] w-full rounded-lg bg-muted object-contain" />
        {photos.length > 1 && (
          <>
            <Button type="button" variant="secondary" size="icon" aria-label="Previous photo" onClick={() => go(-1)}
              className="absolute top-1/2 left-3 -translate-y-1/2 rounded-full shadow-sm">
              <ChevronLeft aria-hidden="true" />
            </Button>
            <Button type="button" variant="secondary" size="icon" aria-label="Next photo" onClick={() => go(1)}
              className="absolute top-1/2 right-3 -translate-y-1/2 rounded-full shadow-sm">
              <ChevronRight aria-hidden="true" />
            </Button>
          </>
        )}
      </div>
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

const MAP_SIZE = "aspect-[4/3] w-full lg:aspect-auto lg:h-72";

function SiteMap({ pin, location }: { pin: OohSiteView["pin"]; location: string }) {
  if (!pin) return <div data-testid="ooh-site-map" className={cn(EMPTY_BOX, MAP_SIZE)}>Location not set yet</div>;
  return (
    <div data-testid="ooh-site-map" className="min-w-0 space-y-2">
      <iframe src={googleMapEmbedUrl(pin)} title={`Google map of ${location || "this site"}`} loading="lazy" referrerPolicy="no-referrer"
        className={cn(MAP_SIZE, "rounded-lg border border-border bg-muted")} />
      <a href={googleMapsLink(pin)} target="_blank" rel="noopener noreferrer"
        className="inline-flex items-center gap-1.5 text-sm font-medium text-primary underline-offset-4 hover:underline">
        Open in Google Maps
        <ExternalLink aria-hidden="true" className="size-3.5" />
      </a>
    </div>
  );
}
