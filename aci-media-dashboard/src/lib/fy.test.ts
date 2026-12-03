import { describe, expect, it } from "vitest";
import { currentFyStart, fyStartOfDate } from "./fy";

// FY runs July to June: a date in Jul..Dec is in the FY that starts that year, Jan..Jun in the one that started the year before.
describe("fyStartOfDate", () => {
  it.each([
    ["2026-06-30", 2025],
    ["2026-07-01", 2026],
    ["2026-12-31", 2026],
    ["2027-01-01", 2026],
    ["2027-06-30", 2026],
    ["2028-02-29", 2027], // leap day, Jan..Jun side
    ["2028-07-01", 2028],
  ])("%s is in the FY starting %i", (date, fy) => {
    expect(fyStartOfDate(date)).toBe(fy);
  });
});

describe("currentFyStart", () => {
  it("uses the Dhaka date: 18:00 UTC on 30 Jun is already 1 Jul in Dhaka", () => {
    expect(currentFyStart(new Date("2026-06-30T17:59:00Z"))).toBe(2025);
    expect(currentFyStart(new Date("2026-06-30T18:00:00Z"))).toBe(2026);
  });
});
