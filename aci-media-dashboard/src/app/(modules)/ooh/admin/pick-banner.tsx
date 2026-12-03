"use client";

import { useEffect, useRef } from "react";
import { Crosshair } from "lucide-react";
import { Button } from "@/components/ui/button";
import { escCancelsPick } from "../map-pick";
import { useOohAdmin } from "./admin-context";
import { SaveError } from "./save-error";

// The admin's pick-mode banner over the map (Set on map / Move pin): which site the next click places, the zoom hint,
// Cancel (or Esc), and a refusal: outside Bangladesh, or the server's (stale with Reload). Takes keyboard focus when it
// opens, without scrolling, so Esc and Tab start here. On a narrow map (under 18rem, as at an 800 px window or a phone)
// it drops the icon, tightens the padding and sets the title smaller, so it covers less of the map. The hint stays, except while an error shows.

export function PickBanner({ location, error, saving, onCancel, onDismiss }: {
  location: string; error: string | null; saving: boolean; onCancel(): void;
  /** Reload after a stale refusal: clears the message; pick mode stays on for the refreshed page. */
  onDismiss(): void;
}) {
  const panel = useRef<HTMLDivElement>(null);
  const dialogOpen = !!useOohAdmin()?.dialog;
  useEffect(() => { panel.current?.focus({ preventScroll: true }); }, []);
  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (escCancelsPick(e, dialogOpen)) onCancel(); };
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [onCancel, dialogOpen]);

  return (
    // Clear of the zoom buttons (top left); centred over the rest of the map. The container sizes the narrow layout.
    <div className="@container pointer-events-none absolute inset-x-3 top-3 z-10 flex justify-center pl-10">
      <div ref={panel} tabIndex={-1} role="region" aria-label="Placing a pin" data-testid="ooh-pick-banner"
        className="pointer-events-auto w-full max-w-md rounded-lg border border-l-4 border-border border-l-amber-600 bg-white p-2.5 shadow-sm shadow-slate-900/5 outline-none focus-visible:ring-2 focus-visible:ring-primary/40 @2xs:p-3 dark:border-l-amber-400 dark:bg-card dark:shadow-black/30">
        <div className="flex items-start gap-2 @2xs:gap-3">
          <Crosshair className="mt-0.5 hidden size-4 shrink-0 text-amber-700 @2xs:block dark:text-amber-400" strokeWidth={2} aria-hidden />
          <div className="min-w-0 flex-1 space-y-0.5" aria-live="polite">
            <p className="text-xs font-medium break-words text-foreground @2xs:text-sm">{`Click on the map to place '${location}'`}</p>
            {saving
              ? <p className="text-xs text-muted-foreground">Saving the pin…</p>
              : !error && <p className="text-xs text-muted-foreground">Zoom in with + / − or scroll for an exact spot.</p>}
          </div>
          <Button type="button" size="xs" variant="outline" onClick={onCancel} disabled={saving}>Cancel</Button>
        </div>
        {error && <div className="mt-2 @2xs:mt-2.5"><SaveError error={error} onReload={onDismiss} /></div>}
      </div>
    </div>
  );
}
