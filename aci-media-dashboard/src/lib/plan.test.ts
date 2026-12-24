import { describe, expect, it } from "vitest";
import { fySpendByBrand, planStatus } from "./plan";

const NOW = new Date("2026-12-22T06:00:00Z");
const months = (...first: number[]) => [...first, ...Array(12 - first.length).fill(0)] as number[];
const savlon = (med: string, m: number[]) => ({ biz: "Toiletries", b: "Savlon Soap", med, m, py: 0 });
const active = (data = [savlon("TV", months(1.25, 0, 2))]) => ({ label: "FY spend, FY 2026-27", summary: { fyStart: 2026 }, data });
const idOf = (name: string) => (name === "Savlon Soap" ? 7 : name === "Pure Salt" ? 8 : null);

describe("fySpendByBrand", () => {
  it("turns BDT Mn into whole taka", () => {
    expect(fySpendByBrand(active(), "2026-07", idOf, NOW)).toEqual(new Map([[7, 1_250_000]]));
  });

  it("knows nothing without FY data", () => {
    expect(fySpendByBrand(null, "2026-07", idOf, NOW)).toBeNull();
  });

  it("knows nothing about a month outside the file's FY", () => {
    expect(fySpendByBrand(active(), "2026-06", idOf, NOW)).toBeNull();
    expect(fySpendByBrand(active(), "2027-07", idOf, NOW)).toBeNull();
  });

  it("knows nothing about a month after the last reported one", () => {
    expect(fySpendByBrand(active(), "2026-10", idOf, NOW)).toBeNull();
  });

  it("reads a zero month before a reported one as 0", () => {
    expect(fySpendByBrand(active(), "2026-08", idOf, NOW)).toEqual(new Map([[7, 0]]));
  });

  it("adds up a brand's media, without float dust", () => {
    const data = [savlon("TV", months(0.1)), savlon("Digital", months(0.2))];
    expect(fySpendByBrand(active(data), "2026-07", idOf, NOW)).toEqual(new Map([[7, 300_000]]));
  });

  it("leaves out a brand name that is not on the list", () => {
    const data = [savlon("TV", months(1)), { ...savlon("TV", months(5)), b: "Mystery" }];
    expect(fySpendByBrand(active(data), "2026-07", idOf, NOW)).toEqual(new Map([[7, 1_000_000]]));
  });
});

describe("planStatus", () => {
  it("never calls unknown spend on track", () => {
    expect(planStatus(null, 100)).toEqual({ pct: null, level: "no-spend" });
  });

  it("says no budget when there is none", () => {
    expect(planStatus(null, null)).toEqual({ pct: null, level: "no-budget" });
    expect(planStatus(50, null)).toEqual({ pct: null, level: "no-budget" });
  });

  it.each([[89, "ok"], [90, "orange"], [100, "red"]] as const)("%i of 100 is %s", (actual, level) => {
    expect(planStatus(actual, 100)).toEqual({ pct: actual, level });
  });
});
