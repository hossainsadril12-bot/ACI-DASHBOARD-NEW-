import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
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

describe("one FY-start rule", () => {
  it("a 'YYYY-MM' month reads the same as its first day", () => {
    for (const m of ["2026-06", "2026-07", "2026-12", "2027-01"]) expect(fyStartOfDate(m)).toBe(fyStartOfDate(`${m}-01`));
  });

  // Every module takes the FY start from fyStartOfDate, so Jul..Jun is written down once.
  it("no other source file works out the FY start by its own 'month >= 7' rule", () => {
    const src = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
    const own: string[] = [];
    const walk = (dir: string) => {
      for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        const p = path.join(dir, e.name);
        if (e.isDirectory()) walk(p);
        else if (/\.tsx?$/.test(e.name) && !/\.test\.tsx?$/.test(e.name) && p !== path.join(src, "lib", "fy.ts")
          && />=\s*7\s*\?/.test(fs.readFileSync(p, "utf8"))) own.push(path.relative(src, p).split(path.sep).join("/"));
      }
    };
    walk(src);
    expect(own).toEqual([]);
  });
});
