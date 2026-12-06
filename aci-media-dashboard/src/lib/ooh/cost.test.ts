import { describe, expect, it } from "vitest";
import { canSpread, fyCost, fyStartsOf, isLive, monthCost, perMonth, siteDays, siteStatus } from "./cost";

// His SL 1 (answer key sites.json): 2026-05-04 → 2027-05-03, BDT 326,094. Days worked out by hand:
// May'26 28 (4..31), Jun 30 → FY 2025-26 = 58 days; Jul..Apr'27 = 31+31+30+31+30+31+31+28+31+30 = 304, May'27 3 → FY 2026-27 = 307 days.
const SL1 = { start: "2026-05-04", end: "2027-05-03", cost: 326094 };

describe("cost by day", () => {
  it("counts both end days", () => {
    expect(siteDays(SL1)).toBe(365);
    expect(siteDays({ start: "2026-12-01", end: "2026-12-01", cost: 10 })).toBe(1);
  });
  it("gives each month and FY only its own days", () => {
    expect(monthCost(SL1, "2026-05")).toBeCloseTo((326094 / 365) * 28, 6);
    expect(monthCost(SL1, "2026-07")).toBeCloseTo((326094 / 365) * 31, 6);
    expect(monthCost(SL1, "2027-05")).toBeCloseTo((326094 / 365) * 3, 6);
    expect(monthCost(SL1, "2027-06")).toBe(0);
    expect(fyCost(SL1, 2025)).toBeCloseTo((326094 / 365) * 58, 6);
    expect(fyCost(SL1, 2026)).toBeCloseTo((326094 / 365) * 307, 6);
    expect(fyCost(SL1, 2025) + fyCost(SL1, 2026)).toBeCloseTo(326094, 6);
  });
  it("spreads nothing without cost, without valid dates, or with end before start", () => {
    for (const s of [
      { start: "2026-07-01", end: "2026-07-31", cost: null },
      { start: "", end: "2026-07-31", cost: 100 },
      { start: "2026-07-31", end: "2026-07-01", cost: 100 },
      { start: "2026-02-30", end: "2026-07-01", cost: 100 },
    ]) {
      expect(canSpread(s)).toBe(false);
      expect(siteDays(s)).toBeNull();
      expect(fyCost(s, 2026)).toBe(0);
      expect(perMonth(s)).toBeNull();
    }
  });
  it("per month is cost ÷ days × 365 ÷ 12", () => {
    expect(perMonth(SL1)).toBeCloseTo((326094 / 365) * 365 / 12, 6);
  });
  it("live covers today, both ends included", () => {
    expect(isLive(SL1, "2026-05-04")).toBe(true);
    expect(isLive(SL1, "2027-05-03")).toBe(true);
    expect(isLive(SL1, "2027-05-04")).toBe(false);
    expect(isLive({ start: "", end: "2027-01-01" }, "2026-12-01")).toBe(false);
  });
  it("lists the FYs a period touches", () => {
    expect(fyStartsOf(SL1)).toEqual([2025, 2026]);
    expect(fyStartsOf({ start: "2025-01-01", end: "2026-12-31" })).toEqual([2024, 2025, 2026]);
    expect(fyStartsOf({ start: "", end: "" })).toEqual([]);
  });
});

describe("leap day and non-positive cost", () => {
  // 2028-02-28 to 2028-03-02 is 28, 29 Feb and 1, 2 Mar = 4 days; 400,000 / 4 = 100,000 a day.
  const LEAP = { start: "2028-02-28", end: "2028-03-02", cost: 400000 };
  it("counts 29 Feb 2028 as a day", () => {
    expect(siteDays(LEAP)).toBe(4);
    expect(monthCost(LEAP, "2028-02")).toBeCloseTo(200000, 6);
    expect(monthCost(LEAP, "2028-03")).toBeCloseTo(200000, 6);
    expect(fyCost(LEAP, 2027)).toBeCloseTo(400000, 6);
    expect(fyStartsOf(LEAP)).toEqual([2027]);
  });
  it("a contract spanning 30 Jun and 1 Jul belongs to both FYs", () => {
    expect(fyStartsOf({ start: "2028-06-30", end: "2028-07-01" })).toEqual([2027, 2028]);
  });
  it("zero or negative cost is not spread", () => {
    for (const cost of [0, -500]) {
      const s = { start: "2026-12-01", end: "2026-12-31", cost };
      expect([canSpread(s), siteDays(s), perMonth(s), monthCost(s, "2026-12"), fyCost(s, 2026)]).toEqual([false, null, null, 0, 0]);
    }
  });
});

describe("siteStatus", () => {
  const p = (start: string, end: string) => ({ start, end });
  it("live from the start day to the end day", () => {
    expect(siteStatus(p("2026-05-04", "2027-05-03"), "2026-12-02")).toBe("live");
    expect(siteStatus(p("2026-12-02", "2027-05-03"), "2026-12-02")).toBe("live");
    expect(siteStatus(p("2026-05-04", "2026-12-02"), "2026-12-02")).toBe("live");
  });
  it("upcoming before the start, ended after the end", () => {
    expect(siteStatus(p("2026-12-03", "2027-05-03"), "2026-12-02")).toBe("upcoming");
    expect(siteStatus(p("2026-01-01", "2026-12-01"), "2026-12-02")).toBe("ended");
  });
  it("no dates when a date is missing or the end is before the start", () => {
    expect(siteStatus(p("", "2027-05-03"), "2026-12-02")).toBe("nodates");
    expect(siteStatus(p("2026-05-04", ""), "2026-12-02")).toBe("nodates");
    expect(siteStatus(p("2027-05-03", "2026-05-04"), "2026-12-02")).toBe("nodates");
  });
});
