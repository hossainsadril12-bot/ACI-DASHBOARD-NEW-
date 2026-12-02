import { describe, expect, it } from "vitest";
import { MAP_VIEWBOX } from "@/lib/ooh/map-geometry";
import { fitBox, isClick, MAX_K, MIN_K, panBy, zoomAt } from "./map-view";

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
});
