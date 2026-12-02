"use client";

import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from "react";
import type { OohSiteView } from "@/lib/pages/ooh";
import { SiteDialog } from "./site-dialog";

// Links the map, the sites table and the site pop-up: the table asks the map to show a site, a pin opens the pop-up.
// State is per page view (no storage).

type MapHandler = (id: string) => void;
type Sites = {
  /** The site the table last asked the map to show; its pin is drawn amber and bigger. */
  focusId: string | null;
  /** Scrolls the map into view, zooms to the site's pin and focuses it. A site with no pin opens its pop-up instead. */
  focusSite(id: string): void;
  openSite(id: string): void;
  /** For the map: clears the amber pin (Reset). */
  clearFocus(): void;
  /** For the map: the one handler focusSite calls; returns the unregister function. */
  registerMap(fn: MapHandler): () => void;
};

const Ctx = createContext<Sites | null>(null);

export function OohSitesProvider({ sites, children }: { sites: OohSiteView[]; children: ReactNode }) {
  const [focusId, setFocusId] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const map = useRef<MapHandler | null>(null);

  const openSite = useCallback((id: string) => setOpenId(id), []);
  const focusSite = useCallback((id: string) => {
    const s = sites.find((x) => x.id === id);
    if (!s?.division || !map.current) {
      setOpenId(id);
      return;
    }
    setFocusId(id);
    map.current(id);
  }, [sites]);
  const clearFocus = useCallback(() => setFocusId(null), []);
  const registerMap = useCallback((fn: MapHandler) => {
    map.current = fn;
    return () => {
      if (map.current === fn) map.current = null;
    };
  }, []);

  const value = useMemo(() => ({ focusId, focusSite, openSite, clearFocus, registerMap }), [focusId, focusSite, openSite, clearFocus, registerMap]);
  return (
    <Ctx.Provider value={value}>
      {children}
      <SiteDialog site={sites.find((s) => s.id === openId) ?? null} onClose={() => setOpenId(null)} />
    </Ctx.Provider>
  );
}

export function useOohSites(): Sites {
  const v = useContext(Ctx);
  if (!v) throw new Error("useOohSites needs OohSitesProvider");
  return v;
}
