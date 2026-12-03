"use client";

import { createContext, useCallback, useContext, useMemo, useReducer, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import type { OohSiteView } from "@/lib/pages/ooh";
import { saveOohSiteAction } from "./actions";
import { useOohAdmin } from "./admin/admin-context";
import { safeAction } from "./admin/requests";
import { pickStep, viewAction, type Pick } from "./map-pick";
import { SiteDialog } from "./site-dialog";

// Links the map, the sites table and the site pop-up: the table asks the map to show a site, a pin opens the pop-up.
// The admin's pick mode (Set on map / Move pin) lives here too: the table or the pop-up starts it, the map's click
// places the pin. While picking, View and the pop-up are off. Cancel and Esc give focus back to what started it; a
// save hands focus to the pin once the refresh draws it. State is per page view (no storage).

type MapHandlers = {
  /** Zoom to the site's pin and focus it. */
  focus(id: string): void;
  /** Pick mode starts for the site: clear the division, jump to its pin if it has one. */
  pick(id: string): void;
  /** Focus the site's pin, if the map draws it; false when it doesn't. */
  focusPin(id: string): boolean;
  /** After a save: focus the pin once the refresh draws it at this lat/lng. */
  focusAfterSave(id: string, lat: number, lng: number): void;
};
/** Something keyboard focus can go back to (a button, or the pin behind the pop-up). */
type FocusTarget = { focus(options?: FocusOptions): void; isConnected: boolean };
type Sites = {
  /** The site the table last asked the map to show, or the one being placed; its pin is drawn amber and bigger. */
  focusId: string | null;
  /** Scrolls the map into view, zooms to the site's pin and focuses it. A site with no pin opens its pop-up instead. */
  focusSite(id: string): void;
  openSite(id: string): void;
  /** For the map: clears the amber pin (Reset). */
  clearFocus(): void;
  /** For the map: the handlers focusSite, startPick and the save call; returns the unregister function. */
  registerMap(h: MapHandlers): () => void;
  /** The admin's pick mode, or null. */
  pick: Pick | null;
  /** `from`: the control that started it (focus goes back there on Cancel); from the pop-up, the site's pin. */
  startPick(id: string, from?: FocusTarget | null): void;
  /** Cancel or Esc: leaves pick mode and gives focus back. */
  cancelPick(): void;
  /** Another tool takes over (a dialog opens): leaves pick mode, focus stays with that tool. */
  endPick(): void;
  /** For the map: a click at this lat/lng (6 decimals) while picking. Outside Bangladesh it only shows the message. */
  placePin(lat: number, lng: number): void;
  /** Reload after a refusal: clears the message, pick mode stays on. */
  dismissPickError(): void;
};

const Ctx = createContext<Sites | null>(null);

export function OohSitesProvider({ sites, children }: { sites: OohSiteView[]; children: ReactNode }) {
  const router = useRouter();
  const admin = useOohAdmin();
  const [focusId, setFocusId] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [pick, dispatch] = useReducer(pickStep, null);
  const map = useRef<MapHandlers | null>(null);
  const saving = useRef(false); // two quick clicks must not send two saves
  const popupOpener = useRef<FocusTarget | null>(null); // what had focus when the pop-up opened
  const returnTo = useRef<{ pinId: string | null; el: FocusTarget | null } | null>(null);
  const picking = pick !== null;

  const openSite = useCallback((id: string) => {
    if (picking) return;
    popupOpener.current = document.activeElement instanceof HTMLElement || document.activeElement instanceof SVGElement ? document.activeElement : null;
    setOpenId(id);
  }, [picking]);
  const focusSite = useCallback((id: string) => {
    const s = sites.find((x) => x.id === id);
    const act = viewAction({ picking, onMap: !!s?.division && !!map.current });
    if (act === "open") openSite(id);
    else if (act === "focus") {
      setFocusId(id);
      map.current!.focus(id);
    }
  }, [sites, picking, openSite]);
  const clearFocus = useCallback(() => setFocusId(null), []);
  const registerMap = useCallback((h: MapHandlers) => {
    map.current = h;
    return () => {
      if (map.current === h) map.current = null;
    };
  }, []);

  const startPick = useCallback((id: string, from?: FocusTarget | null) => {
    const s = sites.find((x) => x.id === id);
    if (!s || saving.current) return;
    // From a row: back to its button. From the pop-up: back to the site's pin, else to what opened the pop-up.
    returnTo.current = from ? { pinId: null, el: from } : { pinId: id, el: popupOpener.current };
    setOpenId(null);
    dispatch({ type: "start", siteId: id, location: s.location });
    setFocusId(s.division ? id : null); // the pin being moved shows amber
    map.current?.pick(id);
  }, [sites]);
  const endPick = useCallback(() => dispatch({ type: "cancel" }), []);
  const cancelPick = useCallback(() => {
    if (!pick || pick.saving) return; // a save in flight finishes first
    dispatch({ type: "cancel" });
    const r = returnTo.current;
    returnTo.current = null;
    if (r?.pinId && map.current?.focusPin(r.pinId)) return;
    if (r?.el?.isConnected) r.el.focus();
  }, [pick]);
  const dismissPickError = useCallback(() => dispatch({ type: "dismiss" }), []);

  const placePin = useCallback(async (lat: number, lng: number) => {
    if (!pick || !admin || saving.current) return;
    // pickStep is pure: run it here once to learn whether this click saves (inside the box), then dispatch the same step.
    const next = pickStep(pick, { type: "place", lat, lng });
    dispatch({ type: "place", lat, lng });
    if (!next?.saving) return; // outside Bangladesh: the banner says so, still picking
    saving.current = true;
    try {
      const res = await safeAction(() => saveOohSiteAction({ op: "pin", siteId: pick.siteId, lat, lng, baseVersionId: admin.baseVersionId }));
      if (res.error !== null) {
        dispatch({ type: "failed", error: res.error });
        return;
      }
      if (res.versionId) admin.noteVersion(res.versionId);
      dispatch({ type: "saved" });
      returnTo.current = null;
      setFocusId(pick.siteId); // amber at its new place once the refresh draws it
      map.current?.focusAfterSave(pick.siteId, lat, lng); // and keyboard focus on it then
      router.refresh();
      toast.success(`Saved the pin for ${pick.location}.`);
    } finally {
      saving.current = false;
    }
  }, [pick, admin, router]);

  const value = useMemo(() => ({
    focusId, focusSite, openSite, clearFocus, registerMap, pick, startPick, cancelPick, endPick,
    placePin: (lat: number, lng: number) => void placePin(lat, lng), dismissPickError,
  }), [focusId, focusSite, openSite, clearFocus, registerMap, pick, startPick, cancelPick, endPick, placePin, dismissPickError]);
  return (
    <Ctx.Provider value={value}>
      {children}
      <SiteDialog site={sites.find((s) => s.id === openId) ?? null} onClose={() => setOpenId(null)} onPick={admin ? (id) => startPick(id) : undefined} />
    </Ctx.Provider>
  );
}

export function useOohSites(): Sites {
  const v = useContext(Ctx);
  if (!v) throw new Error("useOohSites needs OohSitesProvider");
  return v;
}

const NOOP = () => {};
/** For tools that open an admin dialog (toolbar, Edit, + Photo): ends pick mode first. A no-op outside the provider
 *  (the empty page's toolbar). */
export function useEndPick(): () => void {
  return useContext(Ctx)?.endPick ?? NOOP;
}
