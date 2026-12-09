import { MOBILE_QUERY } from "@/components/ui/animated-sidebar";
import { isStreamSettled, onStreamSettled } from "@/components/ui/animated-sidebar-utils/stream-settled";
import { readSidebarState, writeSidebarState, type SidebarStored } from "./sidebar-state";

// Sidebar requests made before the page's stream has settled (see stream-settled.ts).
//
// Until then the sidebar's provider still shows the server's state (expanded, not a phone), so it cannot work out
// what a toggle means. What is on screen is decided elsewhere: a remembered fold is painted as the rail by the
// first-paint rule, and a phone width shows the Menu button. A request is therefore kept as an intent and resolved
// against that, the moment the stream settles.

/** A toggle (top-bar button, Menu, Ctrl+B, the edge strip), or an explicit desktop fold / phone drawer request. */
export type EarlyRequest = { kind: "toggle" } | { kind: "desktop"; open: boolean } | { kind: "mobile"; open: boolean };

/** The shell's state once settled. `instant` when the result is a fold, so nothing springs under the first-paint rule. */
export interface SettledSidebar {
  open: boolean;
  openMobile: boolean;
  instant: boolean;
}

/** What is really on screen before settle: the remembered fold, and whether this is a phone. */
export interface EffectiveSidebar {
  stored: SidebarStored;
  phone: boolean;
}

/**
 * Resolves the latest early request against what is on screen. A toggle flips what the person sees: the phone
 * drawer on a phone (never saved), else the remembered fold (saved). Repeated toggles count once: before settle
 * nothing visibly happens, so a second press is the same wish, not an undo.
 */
export function resolveEarlyRequest(
  request: EarlyRequest | null,
  { stored, phone }: EffectiveSidebar,
): { state: SettledSidebar; write: SidebarStored | null } {
  let open = stored !== "collapsed";
  let openMobile = false;
  let write: SidebarStored | null = null;
  if (request?.kind === "mobile" || (request?.kind === "toggle" && phone)) {
    openMobile = request.kind === "mobile" ? request.open : true;
  } else if (request) {
    open = request.kind === "desktop" ? request.open : !open;
    write = open ? "expanded" : "collapsed";
  }
  return { state: { open, openMobile, instant: !open }, write };
}

function effective(): EffectiveSidebar {
  return { stored: readSidebarState(), phone: window.matchMedia(MOBILE_QUERY).matches };
}

/** One per shell: keeps the latest early request and hands the resolved state over at settle. */
export function createEarlySidebar() {
  let pending: EarlyRequest | null = null;
  return {
    /** Before settle: keeps `request` (the latest wins) and returns true. After: false, so the caller applies it. */
    hold(request: EarlyRequest): boolean {
      if (isStreamSettled()) return false;
      pending = request;
      return true;
    },
    /** Calls `apply` with the resolved state once settled, after saving a resolved fold. Returns a cancel function. */
    whenSettled(apply: (state: SettledSidebar) => void): () => void {
      return onStreamSettled(() => {
        const { state, write } = resolveEarlyRequest(pending, effective());
        pending = null;
        if (write) writeSidebarState(write);
        apply(state);
      });
    },
  };
}

/** True before settle when a remembered fold is on screen (the provider still says expanded). */
export function foldedBeforeSettle(): boolean {
  return !isStreamSettled() && readSidebarState() === "collapsed";
}
