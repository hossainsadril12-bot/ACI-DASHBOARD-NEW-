import { describe, expect, it } from "vitest";
import { DIVISION_PATHS, MAP_VIEWBOX, project, unproject } from "./map-geometry";

describe("map geometry", () => {
  it("round-trips a point", () => {
    const [x, y] = project(90.4125, 23.8103);
    const [lng, lat] = unproject(x, y);
    expect(lng).toBeCloseTo(90.4125, 9);
    expect(lat).toBeCloseTo(23.8103, 9);
  });
  it("north is up and east is right", () => {
    expect(project(90, 25)[1]).toBeLessThan(project(90, 22)[1]);
    expect(project(92, 23)[0]).toBeGreaterThan(project(89, 23)[0]);
  });
  it("draws 8 closed paths inside the view box", () => {
    expect(DIVISION_PATHS).toHaveLength(8);
    for (const p of DIVISION_PATHS) {
      expect(p.d).toMatch(/^M[\d.]+ [\d.]+(L[\d.]+ [\d.]+)+Z/);
      const nums = p.d.match(/[\d.]+/g)!.map(Number);
      for (let i = 0; i < nums.length; i += 2) {
        expect(nums[i]).toBeGreaterThanOrEqual(MAP_VIEWBOX.x);
        expect(nums[i]).toBeLessThanOrEqual(MAP_VIEWBOX.x + MAP_VIEWBOX.w);
        expect(nums[i + 1]).toBeGreaterThanOrEqual(MAP_VIEWBOX.y);
        expect(nums[i + 1]).toBeLessThanOrEqual(MAP_VIEWBOX.y + MAP_VIEWBOX.h);
      }
    }
  });
});
