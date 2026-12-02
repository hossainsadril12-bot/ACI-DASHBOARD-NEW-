"use client";

import { useCallback, useEffect, useRef, useState, type PointerEvent } from "react";
import { Minus, Plus, RotateCcw } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { DIVISIONS, type DivisionName } from "@/lib/ooh/divisions";
import { DIVISION_PATHS, MAP_VIEWBOX, project } from "@/lib/ooh/map-geometry";
import { formatMn } from "@/lib/pages/fy-spend";
import type { OohPin, OohView } from "@/lib/pages/ooh";
import { cn } from "@/lib/utils";
import { DivisionTable } from "./division-table";
import { FyPicker, MetricSwitch } from "./ooh-controls";
import { useOohSites } from "./ooh-sites-context";
import { Pin, pressed } from "./map-pin";
import { photoUrl } from "./site-dialog";
import { fitBox, isClick, MIN_K, panBy, zoomAt, type MapView } from "./map-view";

// The 2.3 map card: Bangladesh's 8 divisions in plain SVG with the billboard pins, beside the division table.
// Wheel zooms around the pointer, drag pans, + / − / Reset; a division (map or table) zooms in and filters the pins.
// Pins and text keep their screen size at any zoom. Zoom state is per page view.

const W = MAP_VIEWBOX.w, H = MAP_VIEWBOX.h;
const HOME: MapView = { k: 1, x: 0, y: 0 };
const STEP = 1.5;
const BOX = new Map(DIVISIONS.map((d) => {
  const pts = d.polygons.flat(2).map(([lng, lat]) => project(lng, lat));
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  return [d.name, { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) }];
}));
const plural = (n: number, one: string) => `${n} ${n === 1 ? one : `${one}s`}`;

/** Where the tooltip points, in panel pixels, and the panel's width. */
type Tip = { kind: "pin" | "division"; id: string; left: number; top: number; width: number };
type Drag = { id: number; cx: number; cy: number; start: MapView; target: Element | null; moved: boolean } | null;

export function OohMapCard({ view }: { view: OohView }) {
  const { focusId, openSite, clearFocus, registerMap } = useOohSites();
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

  useEffect(() => registerMap((id) => {
    const pin = view.pins.find((p) => p.id === id);
    if (!pin) return;
    setSel((s) => (s && s !== pin.division ? null : s));
    setV(fitBox({ x0: pin.x, y0: pin.y, x1: pin.x, y1: pin.y }, 6));
    setTip(null);
    // Focus the pin (which shows its tooltip) once the scroll has settled and the pin is drawn.
    let done = false;
    const land = () => {
      if (done) return;
      done = true;
      quiet.current = false;
      pins.current.get(id)?.focus({ preventScroll: true });
    };
    quiet.current = true;
    const smooth = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    card.current?.scrollIntoView({ behavior: smooth ? "smooth" : "auto", block: "start" });
    window.addEventListener("scrollend", land, { once: true });
    window.setTimeout(land, smooth ? 900 : 50); // no scrollend when nothing had to scroll
  }), [registerMap, view.pins]);

  const selectDivision = (name: DivisionName) => {
    setTip(null);
    if (sel === name) { setSel(null); setV(HOME); return; }
    setSel(name);
    setV(fitBox(BOX.get(name)!, 4));
  };
  const reset = () => { setSel(null); setV(HOME); setTip(null); clearFocus(); };
  const zoomBy = (f: number) => setV((cur) => zoomAt(cur, f, W / 2, H / 2));

  const showTip = (kind: "pin" | "division", id: string, cx: number, cy: number) => {
    if (drag.current?.moved || quiet.current) return;
    const r = panel.current?.getBoundingClientRect();
    if (r) setTip({ kind, id, left: cx - r.left, top: cy - r.top, width: r.width });
  };
  const tipAt = (kind: "pin" | "division", id: string, el: Element) => {
    const b = el.getBoundingClientRect();
    showTip(kind, id, b.left + b.width / 2, b.top);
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
    if (!d || d.id !== e.pointerId || d.moved || !d.target) return;
    const pin = d.target.getAttribute("data-pin");
    if (pin) openSite(pin);
    else selectDivision(d.target.getAttribute("data-division") as DivisionName);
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
      </CardHeader>
      {/* The map is taller than wide, so its panel letterboxes: halves up to 2xl give the table its seven columns. */}
      <CardContent className="grid gap-6 lg:grid-cols-2 2xl:grid-cols-[11fr_9fr]">
        <div ref={panel} className="relative h-[420px] min-w-0 overflow-hidden rounded-lg bg-slate-100 sm:h-[520px] lg:h-[600px] dark:bg-slate-900/60">
          <svg ref={svg} viewBox={`${MAP_VIEWBOX.x} ${MAP_VIEWBOX.y} ${W} ${H}`} role="group" aria-label="Map of Bangladesh by division"
            className={cn("size-full select-none", v.k > 1 ? "cursor-grab touch-none active:cursor-grabbing" : "touch-pan-y")}
            onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={() => { drag.current = null; }}>
            <g transform={`translate(${v.x} ${v.y}) scale(${v.k})`}>
              {DIVISION_PATHS.map((p) => {
                const row = view.divisions.find((d) => d.name === p.name)!;
                return (
                  <path key={p.name} d={p.d} data-division={p.name} fill={row.color} role="button" tabIndex={0}
                    aria-label={`${p.name} division, ${plural(row.sites, "site")}`} aria-pressed={sel === p.name}
                    className="cursor-pointer stroke-white transition-opacity outline-none focus-visible:stroke-amber-300 dark:stroke-slate-900"
                    strokeWidth={1.5} vectorEffect="non-scaling-stroke" opacity={sel && sel !== p.name ? 0.3 : 1}
                    onPointerEnter={(e) => showTip("division", p.name, e.clientX, e.clientY)}
                    onPointerMove={(e) => { if (tip?.kind === "division") showTip("division", p.name, e.clientX, e.clientY); }}
                    onPointerLeave={() => setTip(null)} onFocus={(e) => tipAt("division", p.name, e.currentTarget)} onBlur={() => setTip(null)}
                    onKeyDown={(e) => { if (pressed(e)) { e.preventDefault(); selectDivision(p.name); } }} />
                );
              })}
              {DIVISION_PATHS.map((p) => {
                const row = view.divisions.find((d) => d.name === p.name)!;
                const [x, y] = p.label;
                return (
                  <g key={p.name} className="pointer-events-none" opacity={sel && sel !== p.name ? 0.3 : 1} aria-hidden>
                    <circle cx={x} cy={y} r={3 * s} fill="white" />
                    <text x={x} y={y - 7 * s} textAnchor="middle" fontSize={13 * s} fontWeight={700} fill="white">{p.name}</text>
                    <text x={x} y={y + 15 * s} textAnchor="middle" fontSize={11 * s} fontWeight={500} fill="white" fillOpacity={0.92}>{row.metricText}</text>
                  </g>
                );
              })}
              {shownPins.map((pin) => <Pin key={pin.id} pin={pin} s={s} focused={pin.id === focusId} label={v.k >= 3}
                refOf={(el) => { if (el) pins.current.set(pin.id, el); else pins.current.delete(pin.id); }}
                onOpen={() => openSite(pin.id)} onTip={(el, cx, cy) => (el ? tipAt("pin", pin.id, el) : showTip("pin", pin.id, cx!, cy!))} onTipEnd={() => setTip(null)} />)}
            </g>
          </svg>
          <div className="absolute top-3 left-3 flex flex-col overflow-hidden rounded-md border border-border bg-card shadow-xs">
            {[
              { label: "Zoom in", icon: Plus, act: () => zoomBy(STEP) },
              { label: "Zoom out", icon: Minus, act: () => zoomBy(1 / STEP) },
              { label: "Reset map", icon: RotateCcw, act: reset },
            ].map(({ label, icon: Icon, act }) => (
              <button key={label} type="button" aria-label={label} title={label} onClick={act}
                className="flex size-8 items-center justify-center text-gray-600 transition-colors not-first:border-t not-first:border-border hover:bg-gray-50 hover:text-foreground focus-visible:ring-2 focus-visible:ring-primary/40 focus-visible:outline-none focus-visible:ring-inset active:scale-95 dark:text-muted-foreground dark:hover:bg-muted">
                <Icon className="size-4" strokeWidth={2} aria-hidden />
              </button>
            ))}
          </div>
          <p className="pointer-events-none absolute top-3 right-3 rounded bg-slate-100/85 px-1.5 py-0.5 text-xs font-semibold tracking-wide text-slate-600 dark:bg-slate-900/85 dark:text-slate-300">BANGLADESH · 8 divisions</p>
          <p className="pointer-events-none absolute right-2 bottom-2 rounded bg-slate-100/85 px-1.5 py-0.5 text-[10px] text-slate-600 dark:bg-slate-900/85 dark:text-slate-400">Boundaries: BBS / OCHA via geoBoundaries (CC BY 4.0)</p>
          {view.pins.length === 0 && (
            <p className="pointer-events-none absolute inset-x-0 bottom-9 mx-auto w-fit rounded-md bg-card/95 px-3 py-1.5 text-sm text-muted-foreground shadow-xs">No billboard pins yet</p>
          )}
          {tip && (tipPin || tipDiv) && <MapTooltip tip={tip} pin={tipPin} division={tipDiv} fyLabel={view.fyLabel} />}
        </div>
        <DivisionTable view={view} selected={sel} onSelect={selectDivision} />
      </CardContent>
    </Card>
  );
}


function MapTooltip({ tip, pin, division, fyLabel }: { tip: Tip; pin?: OohPin; division?: OohView["divisions"][number]; fyLabel: string }) {
  // Above the point, or below it near the top; kept inside the panel sideways.
  const x = Math.min(Math.max(tip.left, 130), Math.max(130, tip.width - 130));
  const below = tip.top < (pin?.photo ? 260 : 150);
  return (
    <div role="tooltip" style={{ left: x, top: tip.top }}
      className={cn("pointer-events-none absolute z-10 w-max max-w-60 -translate-x-1/2 rounded-lg border border-border bg-popover px-3 py-2.5 text-xs text-popover-foreground shadow-lg",
        below ? "translate-y-4" : "-translate-y-[calc(100%+12px)]")}>
      {pin && (
        <div className="space-y-0.5">
          {/* eslint-disable-next-line @next/next/no-img-element -- served by slice B's photo route */}
          {pin.photo && <img src={photoUrl(pin.photo)} alt="" className="mb-2 h-28 w-56 rounded-md object-cover" />}
          <p className="text-sm font-semibold text-foreground">{pin.location}</p>
          <p>{pin.brand}</p>
          {(pin.size || pin.vendor) && <p className="text-muted-foreground">{[pin.size, pin.vendor].filter(Boolean).join(" · ")}</p>}
          <p className="text-muted-foreground tabular-nums">{pin.period}</p>
          {pin.costText && <p className="font-medium tabular-nums">{`BDT ${pin.costText}`}</p>}
        </div>
      )}
      {division && (
        <div className="space-y-0.5">
          <p className="text-sm font-semibold text-foreground">{`${division.name} Division`}</p>
          <p>{`${plural(division.sites, "billboard site")} · ${division.live} live`}</p>
          <p className="tabular-nums">{`Contract cost: ${formatMn(division.contractMn)}`}</p>
          <p className="tabular-nums">{`${fyLabel}: ${formatMn(division.fyMn)}`}</p>
          {division.topBrands.length > 0 && (
            <ul className="mt-1.5 space-y-0.5 border-t border-border pt-1.5">
              {division.topBrands.map((b) => (
                <li key={b.brand} className="flex justify-between gap-4"><span className="truncate">{b.brand}</span><span className="tabular-nums text-muted-foreground">{b.sites}</span></li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
