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
