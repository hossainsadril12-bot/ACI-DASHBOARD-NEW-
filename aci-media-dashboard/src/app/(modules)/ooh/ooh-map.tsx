"use client";

import { useCallback, useEffect, useRef, useState, type PointerEvent } from "react";
import { Minus, Plus, RotateCcw } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { DIVISIONS, type DivisionName } from "@/lib/ooh/divisions";
import { haloOf, textOn } from "@/lib/ooh/text-on";
import { DIVISION_PATHS, MAP_VIEWBOX, project } from "@/lib/ooh/map-geometry";
import type { OohView } from "@/lib/pages/ooh";
import { cn } from "@/lib/utils";
import { PickBanner } from "./admin/pick-banner";
import { OohAdminToolbar } from "./admin/toolbar";
import { DivisionTable } from "./division-table";
import { FyPicker, MetricSwitch } from "./ooh-controls";
import { useOohSites } from "./ooh-sites-context";
import { Pin, pressed } from "./map-pin";
import { MapTooltip, plural, type Tip } from "./map-tooltip";
import { pinToFocus, releaseAction, type PressTarget } from "./map-pick";
import { fitBox, isClick, MIN_K, panBy, panIntoView, screenToLngLat, zoomAt, type MapView } from "./map-view";

// The 2.3 map card: Bangladesh's 8 divisions in plain SVG with the billboard pins, beside the division table.
// Wheel zooms around the pointer, drag pans, + / − / Reset; a division (map or table) zooms in and filters the pins.
// Pins and text keep their screen size at any zoom. Zoom state is per page view.
// The admin's pick mode (Set on map / Move pin): a banner over the map, a crosshair, division and pin clicks off, wheel
// zoom and drag pan still on; a click (not a drag) places the site's pin there.

const W = MAP_VIEWBOX.w, H = MAP_VIEWBOX.h;
const HOME: MapView = { k: 1, x: 0, y: 0 };
const STEP = 1.5;
const BOX = new Map(DIVISIONS.map((d) => {
  const pts = d.polygons.flat(2).map(([lng, lat]) => project(lng, lat));
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  return [d.name, { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) }];
}));
const SEE = { x0: MAP_VIEWBOX.x, y0: MAP_VIEWBOX.y, x1: MAP_VIEWBOX.x + W, y1: MAP_VIEWBOX.y + H }; // the whole viewBox is always on screen
type Drag = { id: number; cx: number; cy: number; start: MapView; target: Element | null; moved: boolean } | null;

/** The pin or division a press started on. */
function pressTarget(el: Element | null): PressTarget {
  const pin = el?.getAttribute("data-pin");
  if (pin) return { pin };
  const division = el?.getAttribute("data-division");
  return division ? { division } : null;
}

export function OohMapCard({ view }: { view: OohView }) {
  const { focusId, openSite, clearFocus, registerMap, pick, cancelPick, placePin, dismissPickError } = useOohSites();
  const picking = pick !== null;
  const [v, setV] = useState<MapView>(HOME);
  const [sel, setSel] = useState<DivisionName | null>(null);
  const [tip, setTip] = useState<Tip | null>(null);
  const [upp, setUpp] = useState(W / 640); // viewBox units per screen pixel
  const card = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const svg = useRef<SVGSVGElement>(null);
  const drag = useRef<Drag>(null);
  const pins = useRef(new Map<string, SVGGElement>());
  const kNow = useRef(1); // the zoom, for the wheel listener
  const landing = useRef<{ timer: number; fn: () => void } | null>(null); // the pending focus after focusSite's scroll
  const afterSave = useRef<{ id: string; x: number; y: number } | null>(null); // the saved pin, focused when the refresh draws it
  const quiet = useRef(false); // while the page scrolls to a pin, hover from the still pointer is ignored
  useEffect(() => { kNow.current = v.k; }, [v.k]);

  /** Client px to viewBox units, and units per pixel (the SVG letterboxes, so both come from its screen matrix). */
  const toMap = useCallback((cx: number, cy: number): [number, number] => {
    const m = svg.current?.getScreenCTM();
    if (!m) return [0, 0];
    const p = new DOMPoint(cx, cy).matrixTransform(m.inverse());
    return [p.x, p.y];
  }, []);

  useEffect(() => {
    const el = svg.current;
    if (!el) return;
    const measure = () => { const m = el.getScreenCTM(); if (m?.a) setUpp(1 / m.a); };
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    // React's wheel listener is passive, so it cannot stop the page scrolling under the map. Fully zoomed out, wheeling
    // down scrolls the page as usual, so the map never traps it.
    const wheel = (e: WheelEvent) => {
      if (e.deltaY > 0 && kNow.current <= MIN_K) return;
      e.preventDefault();
      const [px, py] = toMap(e.clientX, e.clientY);
      setV((cur) => zoomAt(cur, Math.exp(-e.deltaY * 0.0015), px, py));
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => { ro.disconnect(); el.removeEventListener("wheel", wheel); };
  }, [toMap]);

  const cancelLanding = useCallback(() => {
    const l = landing.current;
    if (!l) return;
    window.clearTimeout(l.timer);
    window.removeEventListener("scrollend", l.fn);
    landing.current = null;
    quiet.current = false;
  }, []);
  useEffect(() => cancelLanding, [cancelLanding]); // unmount

  useEffect(() => {
    const smooth = () => !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const atPin = (pin: { x: number; y: number }) => fitBox({ x0: pin.x, y0: pin.y, x1: pin.x, y1: pin.y }, 6);
    return registerMap({
      focus(id) {
        afterSave.current = null;
        const pin = view.pins.find((p) => p.id === id);
        if (!pin) return;
        setSel((s) => (s && s !== pin.division ? null : s));
        setV(atPin(pin));
        setTip(null);
        // Focus the pin (which shows its tooltip) once the scroll has settled and the pin is drawn. A new call cancels the old one.
        cancelLanding();
        const land = () => {
          cancelLanding();
          pins.current.get(id)?.focus({ preventScroll: true });
        };
        quiet.current = true;
        card.current?.scrollIntoView({ behavior: smooth() ? "smooth" : "auto", block: "start" });
        window.addEventListener("scrollend", land, { once: true });
        landing.current = { fn: land, timer: window.setTimeout(land, smooth() ? 900 : 50) }; // no scrollend when nothing had to scroll
      },
      // Pick mode: every pin shows, the map jumps to this site's pin (6x) if it has one, and comes into view.
      pick(id) {
        cancelLanding();
        afterSave.current = null;
        setSel(null);
        setTip(null);
        const pin = view.pins.find((p) => p.id === id);
        if (pin) setV(atPin(pin));
        card.current?.scrollIntoView({ behavior: smooth() ? "smooth" : "auto", block: "start" });
      },
      focusPin(id) {
        const el = pins.current.get(id);
        el?.focus({ preventScroll: true });
        return !!el;
      },
      focusAfterSave(id, lat, lng) {
        const [x, y] = project(lng, lat);
        afterSave.current = { id, x, y };
      },
    });
  }, [registerMap, view.pins, cancelLanding]);

  // A saved pin takes keyboard focus once the refresh draws it at its new place (pinToFocus), as focusSite's pin does.
  useEffect(() => {
    const id = pinToFocus(afterSave.current, view.pins);
    if (!id) return;
    afterSave.current = null;
    pins.current.get(id)?.focus({ preventScroll: true });
  }, [view.pins]);

  const selectDivision = (name: DivisionName) => {
    if (picking) return;
    setTip(null);
    if (sel === name) { setSel(null); setV(HOME); return; }
    setSel(name);
    setV(fitBox(BOX.get(name)!, 4));
  };
  // While picking, the site being placed keeps its amber highlight.
  const reset = () => { setSel(null); setV(HOME); setTip(null); if (!picking) clearFocus(); };
  const zoomBy = (f: number) => setV((cur) => zoomAt(cur, f, W / 2, H / 2));

  const showTip = (kind: "pin" | "division", id: string, cx: number, cy: number) => {
    if (drag.current?.moved || quiet.current || picking) return;
    const r = panel.current?.getBoundingClientRect();
    if (r) setTip({ kind, id, left: cx - r.left, top: cy - r.top, width: r.width });
  };
  const tipAt = (kind: "pin" | "division", id: string, el: Element) => {
    const b = el.getBoundingClientRect();
    showTip(kind, id, b.left + b.width / 2, b.top);
  };

  /** Keyboard focus on something off the panel while zoomed in: pan it into view, then point the tooltip at it. Only
   *  keyboard focus pans: a mouse press (which focuses too) may be the start of a drag, and must not jump the map. */
  const focusTip = (kind: "pin" | "division", id: string, at: [number, number], el: Element) => {
    if (!el.matches(":focus-visible")) { tipAt(kind, id, el); return; }
    const next = panIntoView(v, at, SEE, 32 * upp);
    if (next === v) { tipAt(kind, id, el); return; }
    setV(next);
    requestAnimationFrame(() => { if (el.isConnected && document.activeElement === el) tipAt(kind, id, el); });
  };

  const onDown = (e: PointerEvent<SVGSVGElement>) => {
    if (e.button !== 0) return;
    drag.current = { id: e.pointerId, cx: e.clientX, cy: e.clientY, start: v, target: (e.target as Element).closest("[data-pin],[data-division]"), moved: false };
  };
  const onMove = (e: PointerEvent<SVGSVGElement>) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    const dx = e.clientX - d.cx, dy = e.clientY - d.cy;
    if (!d.moved && isClick(dx, dy)) return;
    if (!d.moved) { d.moved = true; setTip(null); e.currentTarget.setPointerCapture(e.pointerId); }
    setV(panBy(d.start, dx * upp, dy * upp));
  };
  const onUp = (e: PointerEvent<SVGSVGElement>) => {
    const d = drag.current;
    drag.current = null;
    if (!d || d.id !== e.pointerId) return;
    const act = releaseAction({ picking, moved: d.moved, target: pressTarget(d.target) });
    if (act === "place") {
      const m = svg.current?.getScreenCTM();
      if (!m) return;
      const { lat, lng } = screenToLngLat(e.clientX, e.clientY, m.inverse(), v);
      placePin(lat, lng);
    } else if (act && "pin" in act) openSite(act.pin);
    else if (act) selectDivision(act.division as DivisionName);
  };

  const shownPins = sel ? view.pins.filter((p) => p.division === sel) : view.pins;
  const s = upp / v.k; // one screen pixel, in the zoomed map's units
  const tipPin = tip?.kind === "pin" ? view.pins.find((p) => p.id === tip.id) : undefined;
  const tipDiv = tip?.kind === "division" ? view.divisions.find((d) => d.name === tip.id) : undefined;

  return (
    <Card ref={card} data-testid="ooh-map" className="min-w-0 scroll-mt-4">
      <CardHeader>
        <div className="flex min-w-0 flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <CardTitle>OOH map · Bangladesh by division</CardTitle>
            <CardDescription>Billboard sites entered in the dashboard, placed by their map pin. Click a division to zoom in; hover a pin for details.</CardDescription>
          </div>
          <div className="flex min-w-0 max-w-full flex-wrap items-end gap-2">
            <MetricSwitch view={view} />
            <FyPicker view={view} />
          </div>
        </div>
        {/* Admin only (renders nothing for a viewer). */}
        <div className="empty:hidden mt-3 border-t border-border pt-3">
          <OohAdminToolbar />
        </div>
      </CardHeader>
      {/* The map is taller than wide, so its panel letterboxes: halves up to 2xl give the table its seven columns. */}
      <CardContent className="grid gap-6 lg:grid-cols-2 2xl:grid-cols-[11fr_9fr]">
        {/* While picking, an amber edge (amber-700 / amber-400: over 4.5:1 on the map's background in both modes). */}
        <div ref={panel} data-picking={picking || undefined}
          className={cn("relative h-[420px] min-w-0 overflow-hidden rounded-lg bg-slate-100 sm:h-[520px] lg:h-[600px] dark:bg-slate-900/60",
            picking && "ring-2 ring-amber-700 ring-inset dark:ring-amber-400")}>
          {/* Before the map in the DOM so Tab reaches them first; shown top left. */}
          <div className="absolute top-3 left-3 flex flex-col overflow-hidden rounded-md border border-border bg-card shadow-xs">
            {[
              { label: "Zoom in", icon: Plus, act: () => zoomBy(STEP) },
              { label: "Zoom out", icon: Minus, act: () => zoomBy(1 / STEP) },
              { label: "Reset map", icon: RotateCcw, act: reset },
            ].map(({ label, icon: Icon, act }) => (
              <button key={label} type="button" aria-label={label} title={label} onClick={act}
                className="flex size-8 max-sm:size-11 items-center justify-center text-gray-600 transition-colors not-first:border-t not-first:border-border hover:bg-gray-50 hover:text-foreground focus-visible:ring-2 focus-visible:ring-primary/40 focus-visible:outline-none focus-visible:ring-inset active:scale-95 dark:text-muted-foreground dark:hover:bg-muted">
                <Icon className="size-4" strokeWidth={2} aria-hidden />
              </button>
            ))}
          </div>
          <svg ref={svg} viewBox={`${MAP_VIEWBOX.x} ${MAP_VIEWBOX.y} ${W} ${H}`} role="group" aria-label="Map of Bangladesh by division"
            className={cn("size-full select-none", v.k > 1 ? "touch-none" : "touch-pan-y", picking ? "cursor-crosshair" : v.k > 1 && "cursor-grab active:cursor-grabbing")}
            onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={() => { drag.current = null; }}>
            <g transform={`translate(${v.x} ${v.y}) scale(${v.k})`}>
              {DIVISION_PATHS.map((p) => {
                const row = view.divisions.find((d) => d.name === p.name)!;
                return (
                  <path key={p.name} d={p.d} data-division={p.name} fill={row.color} role="button" tabIndex={0}
                    aria-label={`${p.name} division, ${plural(row.sites, "site")}`} aria-pressed={sel === p.name}
                    className={cn("stroke-white transition-opacity outline-none focus-visible:stroke-amber-300 dark:stroke-slate-900", !picking && "cursor-pointer")}
                    strokeWidth={1.5} vectorEffect="non-scaling-stroke" opacity={sel && sel !== p.name ? 0.3 : 1}
                    onPointerEnter={(e) => showTip("division", p.name, e.clientX, e.clientY)}
                    onPointerMove={(e) => { if (tip?.kind === "division") showTip("division", p.name, e.clientX, e.clientY); }}
                    onPointerLeave={() => setTip(null)} onFocus={(e) => focusTip("division", p.name, p.label, e.currentTarget)} onBlur={() => setTip(null)}
                    onKeyDown={(e) => { if (pressed(e)) { e.preventDefault(); selectDivision(p.name); } }}
                    onClick={(e) => { if (e.detail === 0) selectDivision(p.name); }} />
                );
              })}
              {DIVISION_PATHS.map((p) => {
                const row = view.divisions.find((d) => d.name === p.name)!;
                const [x, y] = p.label;
                const ink = textOn(row.color), halo = haloOf(ink);
                // Text in the colour that reads on the division, with a thin screen-pixel halo so pins and borders never hide it.
                const outline = { stroke: halo, strokeWidth: 2.5, strokeLinejoin: "round" as const, paintOrder: "stroke" as const, vectorEffect: "non-scaling-stroke" as const };
                return (
                  <g key={p.name} className="pointer-events-none" opacity={sel && sel !== p.name ? 0.3 : 1} aria-hidden>
                    <circle cx={x} cy={y} r={3 * s} fill={ink} stroke={halo} strokeWidth={1} vectorEffect="non-scaling-stroke" />
                    <text x={x} y={y - 7 * s} textAnchor="middle" fontSize={13 * s} fontWeight={700} fill={ink} {...outline}>{p.name}</text>
                    <text x={x} y={y + 15 * s} textAnchor="middle" fontSize={11 * s} fontWeight={600} fill={ink} {...outline}>{row.metricText}</text>
                  </g>
                );
              })}
              {shownPins.map((pin) => <Pin key={pin.id} pin={pin} s={s} focused={pin.id === focusId} label={v.k >= 3}
                refOf={(el) => { if (el) pins.current.set(pin.id, el); else pins.current.delete(pin.id); }}
                onOpen={() => { if (!picking) openSite(pin.id); }} onTip={(el, cx, cy) => (el ? focusTip("pin", pin.id, [pin.x, pin.y], el) : showTip("pin", pin.id, cx!, cy!))} onTipEnd={() => setTip(null)} />)}
            </g>
          </svg>
          {!picking && <p className="pointer-events-none absolute top-3 right-3 rounded bg-slate-100/85 px-1.5 py-0.5 text-xs font-semibold tracking-wide text-slate-600 dark:bg-slate-900/85 dark:text-slate-300">BANGLADESH · 8 divisions</p>}
          <p className="pointer-events-none absolute right-2 bottom-2 rounded bg-slate-100/85 px-1.5 py-0.5 text-[10px] max-sm:text-xs text-slate-600 dark:bg-slate-900/85 dark:text-slate-400">Boundaries: BBS / OCHA via geoBoundaries (CC BY 4.0)</p>
          {view.pins.length === 0 && (
            <p className="pointer-events-none absolute inset-x-0 bottom-9 mx-auto w-fit rounded-md bg-card/95 px-3 py-1.5 text-sm text-muted-foreground shadow-xs">No billboard pins yet</p>
          )}
          {pick && <PickBanner location={pick.location} error={pick.error} saving={pick.saving} onCancel={cancelPick} onDismiss={dismissPickError} />}
          {tip && (tipPin || tipDiv) && <MapTooltip tip={tip} pin={tipPin} division={tipDiv} fyLabel={view.fyLabel} />}
        </div>
        <DivisionTable view={view} selected={sel} onSelect={selectDivision} />
      </CardContent>
    </Card>
  );
}
