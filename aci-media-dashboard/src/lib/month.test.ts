import { describe, expect, it } from "vitest";
import { dayLabel, weekdayDayLabel } from "./month";

describe("dayLabel", () => {
  it("is day, short month, year, in Dhaka", () => {
    expect(dayLabel(new Date("2026-11-11T06:00:00Z"))).toBe("11 Nov 2026");
    expect(dayLabel(new Date("2026-11-10T19:30:00Z"))).toBe("11 Nov 2026");
  });
  it("never says Sept", () => {
    expect(dayLabel(new Date("2026-09-03T06:00:00Z"))).toBe("3 Sep 2026");
  });
  it("uses the fixed month names for every month", () => {
    const names = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    names.forEach((n, i) => expect(dayLabel(new Date(Date.UTC(2026, i, 15, 6)))).toBe(`15 ${n} 2026`));
  });
});

describe("weekdayDayLabel", () => {
  it("builds 'Tue, 24 Nov 2026' in Dhaka time", () => {
    expect(weekdayDayLabel(new Date("2026-11-24T06:00:00Z"))).toBe("Tue, 24 Nov 2026");
    expect(weekdayDayLabel(new Date("2026-11-23T19:30:00Z"))).toBe("Tue, 24 Nov 2026");
  });
  it("says Sep, not Sept, in September", () => {
    expect(weekdayDayLabel(new Date("2026-09-03T06:00:00Z"))).toBe("Thu, 3 Sep 2026");
  });
});
