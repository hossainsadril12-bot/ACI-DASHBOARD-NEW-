import outlines from "./division-outlines.json";

// Bangladesh's 8 divisions: his built-in outlines (BBS / OCHA via geoBoundaries, CC BY 4.0), his colours, his capitals.
// A site's division comes only from its pin; nothing is guessed from words.

export type DivisionName = "Dhaka" | "Chattogram" | "Rajshahi" | "Khulna" | "Barishal" | "Sylhet" | "Rangpur" | "Mymensingh";
export type Division = { name: DivisionName; color: string; capital: [number, number]; polygons: number[][][][] };

const COLOR: Record<DivisionName, string> = {
  Dhaka: "#e08a1e", Chattogram: "#3c9447", Rajshahi: "#1f74bb", Khulna: "#c13b7b",
  Barishal: "#2c3f8c", Sylhet: "#cf3f3a", Rangpur: "#7a4fa0", Mymensingh: "#118a83",
};
const CAPITAL: Record<DivisionName, [number, number]> = {
  Dhaka: [90.4125, 23.8103], Chattogram: [91.7832, 22.3569], Rajshahi: [88.6042, 24.3745], Khulna: [89.5403, 22.8456],
  Barishal: [90.3535, 22.701], Sylhet: [91.8687, 24.8949], Rangpur: [89.2752, 25.7439], Mymensingh: [90.4203, 24.7471],
};

export const DIVISIONS: readonly Division[] = (outlines as { n: DivisionName; p: number[][][][] }[]).map((o) => ({
  name: o.n, color: COLOR[o.n], capital: CAPITAL[o.n], polygons: o.p,
}));

export function inBangladeshBox(lat: number, lng: number): boolean {
  return lat >= 20.5 && lat <= 26.7 && lng >= 88 && lng <= 92.8;
}

/** Even-odd ray cast over every ring of every polygon, so holes count. */
function inside(polygons: number[][][][], lng: number, lat: number): boolean {
  let hit = false;
  for (const poly of polygons) for (const ring of poly) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i];
      const [xj, yj] = ring[j];
      if (yi > lat !== yj > lat && lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) hit = !hit;
    }
  }
  return hit;
}

/** Squared distance from a point to a segment, with longitude scaled by cos(lat) so degrees are about equal. */
function segDist2(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax, dy = by - ay;
  const t = dx || dy ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy))) : 0;
  const ex = px - (ax + t * dx), ey = py - (ay + t * dy);
  return ex * ex + ey * ey;
}

function distance2(polygons: number[][][][], lng: number, lat: number): number {
  const k = Math.cos((lat * Math.PI) / 180);
  let best = Infinity;
  for (const poly of polygons) for (const ring of poly) for (let i = 1; i < ring.length; i++) {
    best = Math.min(best, segDist2(lng * k, lat, ring[i - 1][0] * k, ring[i - 1][1], ring[i][0] * k, ring[i][1]));
  }
  return best;
}

export function divisionOf(lat: number | null, lng: number | null): DivisionName | null {
  if (lat === null || lng === null || !inBangladeshBox(lat, lng)) return null;
  const hit = DIVISIONS.find((d) => inside(d.polygons, lng, lat));
  if (hit) return hit.name;
  let best: Division | null = null;
  let bestD = Infinity;
  for (const d of DIVISIONS) {
    const dd = distance2(d.polygons, lng, lat);
    if (dd < bestD) { bestD = dd; best = d; }
  }
  return best?.name ?? null;
}
