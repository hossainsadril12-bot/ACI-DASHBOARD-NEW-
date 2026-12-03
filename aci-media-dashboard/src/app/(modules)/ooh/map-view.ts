import { round6 } from "@/lib/ooh/edits";
import { MAP_VIEWBOX, unproject } from "@/lib/ooh/map-geometry";

// Zoom and pan maths for the OOH map, in viewBox units. A map point p shows at k·p + (x, y).

export type MapView = { k: number; x: number; y: number };
export const MIN_K = 1;
export const MAX_K = 40;
const clamp = (k: number, max = MAX_K) => Math.min(max, Math.max(MIN_K, k));

export function zoomAt(v: MapView, factor: number, px: number, py: number): MapView {
  const k = clamp(v.k * factor);
  const mx = (px - v.x) / v.k, my = (py - v.y) / v.k; // the map point under the pointer stays under it
  return { k, x: px - mx * k, y: py - my * k };
}

export function panBy(v: MapView, dx: number, dy: number): MapView {
  return { ...v, x: v.x + dx, y: v.y + dy };
}

/** Centres a box in the view, filling about 80 % of it, never past maxK. */
export function fitBox(box: { x0: number; y0: number; x1: number; y1: number }, maxK: number): MapView {
  const bw = Math.max(1, box.x1 - box.x0), bh = Math.max(1, box.y1 - box.y0);
  const k = clamp(0.8 * Math.min(MAP_VIEWBOX.w / bw, MAP_VIEWBOX.h / bh), maxK);
  const cx = (box.x0 + box.x1) / 2, cy = (box.y0 + box.y1) / 2;
  return { k, x: MAP_VIEWBOX.w / 2 - k * cx, y: MAP_VIEWBOX.h / 2 - k * cy };
}

/** Pans just enough to bring a map point inside the box (viewBox units), keeping a margin; the same object if it is already in. */
export function panIntoView(v: MapView, [px, py]: [number, number], box: { x0: number; y0: number; x1: number; y1: number }, margin: number): MapView {
  const into = (s: number, lo: number, hi: number) => (s < lo + margin ? lo + margin - s : s > hi - margin ? hi - margin - s : 0);
  const dx = into(v.k * px + v.x, box.x0, box.x1), dy = into(v.k * py + v.y, box.y0, box.y1);
  return dx || dy ? panBy(v, dx, dy) : v;
}

export function isClick(dx: number, dy: number): boolean {
  return Math.hypot(dx, dy) < 4;
}

/** An affine matrix's six numbers, as a DOMMatrix has them: x' = a·x + c·y + e, y' = b·x + d·y + f. */
export type Affine = { a: number; b: number; c: number; d: number; e: number; f: number };

/** A client point on the map to its lat/lng (6 decimals): `toViewBox` is the SVG's inverse screen matrix, `v` the zoom. */
export function screenToLngLat(cx: number, cy: number, toViewBox: Affine, v: MapView): { lat: number; lng: number } {
  const m = toViewBox;
  const u = m.a * cx + m.c * cy + m.e, w = m.b * cx + m.d * cy + m.f;
  const [lng, lat] = unproject((u - v.x) / v.k, (w - v.y) / v.k);
  return { lat: round6(lat), lng: round6(lng) };
}
