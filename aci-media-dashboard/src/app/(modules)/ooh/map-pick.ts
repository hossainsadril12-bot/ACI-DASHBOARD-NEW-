import { inBangladeshBox } from "@/lib/ooh/divisions";
import { OUTSIDE_MAP } from "@/lib/ooh/edits";

// Pick mode (the admin's Set on map / Move pin) as pure steps, so the map component only wires events to them.

/** One site being placed: its refusal message (outside the box, or the server's), and whether its save is in flight. */
export type Pick = { siteId: string; location: string; error: string | null; saving: boolean };
export type PickEvent =
  | { type: "start"; siteId: string; location: string }
  | { type: "cancel" }
  | { type: "place"; lat: number; lng: number }
  | { type: "failed"; error: string }
  | { type: "saved" }
  | { type: "dismiss" };

export function pickStep(s: Pick | null, e: PickEvent): Pick | null {
  if (e.type === "start") return { siteId: e.siteId, location: e.location, error: null, saving: false };
  if (!s) return null;
  switch (e.type) {
    case "cancel": return s.saving ? s : null;
    case "place":
      if (s.saving) return s;
      return inBangladeshBox(e.lat, e.lng) ? { ...s, error: null, saving: true } : { ...s, error: OUTSIDE_MAP };
    case "failed": return { ...s, error: e.error, saving: false };
    case "saved": return null;
    case "dismiss": return { ...s, error: null };
  }
}

/** What the press under a released pointer was on. */
export type PressTarget = { pin: string } | { division: string } | null;

/** A released pointer: a drag only panned; a click places the pin while picking (whatever is under it), else opens the
 *  pin or selects the division it was on. */
export function releaseAction({ picking, moved, target }: { picking: boolean; moved: boolean; target: PressTarget }): "place" | PressTarget {
  if (moved) return null;
  return picking ? "place" : target;
}

/** After a save: the pin to focus once the refreshed map draws it at the saved point (viewBox units), else null. A site
 *  that had no pin waits for the refresh to add it; a moved one waits while it is still drawn at its old place. */
export function pinToFocus(pending: { id: string; x: number; y: number } | null, pins: readonly { id: string; x: number; y: number }[]): string | null {
  if (!pending) return null;
  const pin = pins.find((p) => p.id === pending.id);
  return pin && Math.abs(pin.x - pending.x) < 1e-6 && Math.abs(pin.y - pending.y) < 1e-6 ? pin.id : null;
}

/** The table's View: nothing while picking (the highlight stays on the site being placed, no pop-up); else focus the
 *  site on the map, or open the pop-up of one that is not on it. */
export function viewAction({ picking, onMap }: { picking: boolean; onMap: boolean }): "focus" | "open" | null {
  if (picking) return null;
  return onMap ? "focus" : "open";
}

/** Esc cancels pick mode, unless something already handled it or an admin dialog is open (its Esc is the dialog's). */
export function escCancelsPick(e: { key: string; defaultPrevented: boolean }, dialogOpen: boolean): boolean {
  return e.key === "Escape" && !e.defaultPrevented && !dialogOpen;
}
