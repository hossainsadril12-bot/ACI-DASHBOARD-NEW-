import { DIVISIONS, type DivisionName } from "./divisions";

// A flat projection, good enough for a country this small: x = lng × cos(23.7°), y = −lat, scaled to 1000 px wide.
// Both server and client import it; it is pure and computed once.

const K = Math.cos((23.7 * Math.PI) / 180);
const allPoints = DIVISIONS.flatMap((d) => d.polygons.flat(2) as unknown as number[][]);
const minLng = Math.min(...allPoints.map((p) => p[0]));
const maxLng = Math.max(...allPoints.map((p) => p[0]));
const minLat = Math.min(...allPoints.map((p) => p[1]));
const maxLat = Math.max(...allPoints.map((p) => p[1]));
const SCALE = 1000 / ((maxLng - minLng) * K);
const PAD = 20;

export function project(lng: number, lat: number): [number, number] {
  return [PAD + (lng - minLng) * K * SCALE, PAD + (maxLat - lat) * SCALE];
}

export function unproject(x: number, y: number): [number, number] {
  return [(x - PAD) / (K * SCALE) + minLng, maxLat - (y - PAD) / SCALE];
}

export const MAP_VIEWBOX = { x: 0, y: 0, w: 1000 + 2 * PAD, h: (maxLat - minLat) * SCALE + 2 * PAD };

const f = (n: number) => n.toFixed(1);
export const DIVISION_PATHS: readonly { name: DivisionName; d: string; label: [number, number] }[] = DIVISIONS.map((dv) => ({
  name: dv.name,
  d: dv.polygons.map((poly) => poly.map((ring) => ring.map(([lng, lat], i) => {
    const [x, y] = project(lng, lat);
    return `${i ? "L" : "M"}${f(x)} ${f(y)}`;
  }).join("") + "Z").join("")).join(""),
  label: project(dv.capital[0], dv.capital[1]),
}));
