import { describe, expect, it } from "vitest";
import { MAP_VIEWBOX, project } from "@/lib/ooh/map-geometry";
import { fitBox, isClick, MAX_K, MIN_K, panBy, panIntoView, screenToLngLat, zoomAt } from "./map-view";

describe("map view", () => {
  it("zooms around the pointer and keeps that point fixed", () => {
    const v = zoomAt({ k: 1, x: 0, y: 0 }, 2, 100, 50);
    // A point p on the map shows at k·p + t. Before: p = (100, 50). After: 2·100 + x = 100, so x = −100.
    expect(v).toEqual({ k: 2, x: -100, y: -50 });
  });
  it("clamps the zoom to 1..40", () => {
    expect(zoomAt({ k: 1, x: 0, y: 0 }, 0.5, 0, 0).k).toBe(MIN_K);
    expect(zoomAt({ k: 30, x: 0, y: 0 }, 2, 0, 0).k).toBe(MAX_K);
  });
  it("pans", () => {
    expect(panBy({ k: 2, x: 10, y: 10 }, 5, -5)).toEqual({ k: 2, x: 15, y: 5 });
  });
  it("tells a click from a drag", () => {
    expect(isClick(2, 3)).toBe(true);
    expect(isClick(4, 0)).toBe(false);
  });
  it("fits a box no further than the cap", () => {
    expect(fitBox({ x0: 0, y0: 0, x1: 10, y1: 10 }, 4).k).toBe(4);
  });
  it("puts the box centre at the view centre", () => {
    const v = fitBox({ x0: 100, y0: 100, x1: 300, y1: 200 }, 4);
    expect(v.k * 200 + v.x).toBeCloseTo(MAP_VIEWBOX.w / 2, 9);
    expect(v.k * 150 + v.y).toBeCloseTo(MAP_VIEWBOX.h / 2, 9);
  });
  describe("panIntoView", () => {
    const box = { x0: 0, y0: 0, x1: 100, y1: 100 };
    it("leaves a visible point alone (same object)", () => {
      const v = { k: 2, x: 0, y: 0 };
      expect(panIntoView(v, [30, 30], box, 10)).toBe(v);
    });
    it("pans a point off the right and bottom edge back inside, keeping the margin", () => {
      // p = (80, 90) at k 2 shows at (160, 180); needs to show at (90, 90).
      expect(panIntoView({ k: 2, x: 0, y: 0 }, [80, 90], box, 10)).toEqual({ k: 2, x: -70, y: -90 });
    });
    it("pans a point off the left and top edge back inside", () => {
      // p = (10, 5) at k 2, offset (-50, -30) shows at (-30, -20); needs to show at (10, 10).
      expect(panIntoView({ k: 2, x: -50, y: -30 }, [10, 5], box, 10)).toEqual({ k: 2, x: -10, y: 0 });
    });
  });
  describe("screenToLngLat", () => {
    const ID = { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 };
    it("unzoomed, with the screen matching the viewBox, gives back the projected point", () => {
      // Trishal (24.582600, 90.394800): project it, then read it back.
      const [x, y] = project(90.3948, 24.5826);
      expect(screenToLngLat(x, y, ID, { k: 1, x: 0, y: 0 })).toEqual({ lat: 24.5826, lng: 90.3948 });
    });
    it("undoes the screen matrix (letterbox scale and offset) and the zoom", () => {
      // Gulshan (23.790000, 90.410000) at k 4, offset (−1200, −900): it shows at 4·p + t in viewBox units. The inverse
      // screen matrix here maps client px to viewBox units as u = 2·cx − 10, w = 2·cy − 20, so the client point is
      // cx = (u + 10) / 2, cy = (w + 20) / 2.
      const [px, py] = project(90.41, 23.79);
      const v = { k: 4, x: -1200, y: -900 };
      const u = 4 * px - 1200, w = 4 * py - 900;
      expect(screenToLngLat((u + 10) / 2, (w + 20) / 2, { a: 2, b: 0, c: 0, d: 2, e: -10, f: -20 }, v)).toEqual({ lat: 23.79, lng: 90.41 });
    });
    it("uses every term of the matrix (a ≠ d, b and c not 0), so a swapped formula fails", () => {
      // Sylhet (24.894900, 91.868700) at k 3, offset (−900, −700). u, w are viewBox units; the matrix maps client px to
      // them as u = a·cx + c·cy + e, w = b·cx + d·cy + f. Solving that 2×2 by hand (Cramer) gives the client point.
      const [px, py] = project(91.8687, 24.8949);
      const u = 3 * px - 900, w = 3 * py - 700;
      const m = { a: 2, b: 0.5, c: -0.25, d: 3, e: -10, f: -20 };
      const det = m.a * m.d - m.b * m.c; // 6.125
      const cx = (m.d * (u - m.e) - m.c * (w - m.f)) / det;
      const cy = (m.a * (w - m.f) - m.b * (u - m.e)) / det;
      expect(screenToLngLat(cx, cy, m, { k: 3, x: -900, y: -700 })).toEqual({ lat: 24.8949, lng: 91.8687 });
    });
    it("rounds to 6 decimals", () => {
      const [x, y] = project(90.12345678, 23.87654321);
      expect(screenToLngLat(x, y, ID, { k: 1, x: 0, y: 0 })).toEqual({ lat: 23.876543, lng: 90.123457 });
    });
  });
});
