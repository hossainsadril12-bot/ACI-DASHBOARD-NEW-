"use client";

import { createContext, useCallback, useContext, useMemo, useReducer, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import type { OohSiteView } from "@/lib/pages/ooh";
import { saveOohSiteAction } from "./actions";
import { useOohAdmin } from "./admin/admin-context";
import { safeAction } from "./admin/requests";
import { pickStep, type Pick } from "./map-pick";
import { SiteDialog } from "./site-dialog";

// Links the map, the sites table and the site pop-up: the table asks the map to show a site, a pin opens the pop-up.
// The admin's pick mode (Set on map / Move pin) lives here too: the table or the pop-up starts it, the map's click
// places the pin. State is per page view (no storage).

type MapHandlers = {
  /** Zoom to the site's pin and focus it. */
  focus(id: string): void;
  /** Pick mode starts for the site: clear the division, jump to its pin if it has one. */
  pick(id: string): void;
};
type Sites = {
  /** The site the table last asked the map to show, or the one being placed; its pin is drawn amber and bigger. */
  focusId: string | null;
  /** Scrolls the map into view, zooms to the site's pin and focuses it. A site with no pin opens its pop-up instead. */
  focusSite(id: string): void;
  openSite(id: string): void;
  /** For the map: clears the amber pin (Reset). */
  clearFocus(): void;
  /** For the map: the handlers focusSite and startPick call; returns the unregister function. */
  registerMap(h: MapHandlers): () => void;
  /** The admin's pick mode, or null. */
  pick: Pick | null;
  startPick(id: string): void;
  cancelPick(): void;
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

  const openSite = useCallback((id: string) => setOpenId(id), []);
  const focusSite = useCallback((id: string) => {
    const s = sites.find((x) => x.id === id);
    if (!s?.division || !map.current) {
      setOpenId(id);
      return;
    }
    setFocusId(id);
    map.current.focus(id);
  }, [sites]);
  const clearFocus = useCallback(() => setFocusId(null), []);
  const registerMap = useCallback((h: MapHandlers) => {
    map.current = h;
    return () => {
      if (map.current === h) map.current = null;
    };
  }, []);

  const startPick = useCallback((id: string) => {
    const s = sites.find((x) => x.id === id);
    if (!s || saving.current) return;
    setOpenId(null);
    dispatch({ type: "start", siteId: id, location: s.location });
    setFocusId(s.division ? id : null); // the pin being moved shows amber
    map.current?.pick(id);
  }, [sites]);
  const cancelPick = useCallback(() => dispatch({ type: "cancel" }), []);
  const dismissPickError = useCallback(() => dispatch({ type: "dismiss" }), []);

  const placePin = useCallback(async (lat: number, lng: number) => {
    if (!pick || !admin || saving.current) return;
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
      setFocusId(pick.siteId); // amber at its new place once the refresh draws it
      router.refresh();
      toast.success(`Saved the pin for ${pick.location}.`);
    } finally {
      saving.current = false;
    }
  }, [pick, admin, router]);

  const value = useMemo(() => ({
    focusId, focusSite, openSite, clearFocus, registerMap, pick, startPick, cancelPick, placePin: (lat: number, lng: number) => void placePin(lat, lng), dismissPickError,
  }), [focusId, focusSite, openSite, clearFocus, registerMap, pick, startPick, cancelPick, placePin, dismissPickError]);
  return (
    <Ctx.Provider value={value}>
      {children}
      <SiteDialog site={sites.find((s) => s.id === openId) ?? null} onClose={() => setOpenId(null)} onPick={admin ? startPick : undefined} />
    </Ctx.Provider>
  );
}

export function useOohSites(): Sites {
  const v = useContext(Ctx);
  if (!v) throw new Error("useOohSites needs OohSitesProvider");
  return v;
}
