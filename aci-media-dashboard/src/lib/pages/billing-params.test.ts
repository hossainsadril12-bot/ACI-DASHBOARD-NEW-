import { describe, expect, it } from "vitest";
import { matchesSearch, parseFlag, parseFy, parseSearch, plural, query, resolveFy } from "./billing-params";

// The address helpers 5.1 to 5.4 share.

describe("billing address parameters", () => {
  it("fy is 'all' or a 4-digit start year, strings only", () => {
    expect(parseFy({ fy: "all" })).toBe("all");
    expect(parseFy({ fy: "2026" })).toBe(2026);
    for (const fy of ["26", "2026-27", "abcd", "", undefined]) expect(parseFy({ fy }), String(fy)).toBeNull();
    expect(parseFy({ fy: ["2026", "2025"] })).toBeNull();
  });
  it("q is trimmed text of at most 100 characters", () => {
    expect(parseSearch({ q: "  Savlon " })).toBe("Savlon");
    expect(parseSearch({ q: "x".repeat(100) })).toHaveLength(100);
    for (const q of ["x".repeat(101), "   ", undefined]) expect(parseSearch({ q })).toBeNull();
    expect(parseSearch({ q: ["a", "b"] })).toBeNull();
  });
  it("a switch is on only for '1'", () => {
    expect(parseFlag({ all: "1" }, "all")).toBe(true);
    for (const all of ["true", "0", "", undefined]) expect(parseFlag({ all }, "all")).toBe(false);
  });
  it("searches as plain, case-insensitive text, never a pattern", () => {
    expect(matchesSearch(null, ["x"])).toBe(true);
    expect(matchesSearch("savlon", ["Savlon Soap"])).toBe(true);
    expect(matchesSearch(".*", ["Savlon Soap"])).toBe(false);
    expect(matchesSearch("(", ["a (b)"])).toBe(true);
  });
  it("encodes each value in a query", () => {
    expect(query([["fy", "all"], ["vendor", "A & B"]])).toBe("fy=all&vendor=A%20%26%20B");
  });
  it("keeps an asked FY in the data or 'all', else the newest", () => {
    expect(resolveFy("all", [2026])).toBe("all");
    expect(resolveFy(2025, [2026, 2025])).toBe(2025);
    expect(resolveFy(2020, [2026, 2025])).toBe(2026);
    expect(resolveFy(null, [])).toBe("all");
  });
  it("counts with the right noun", () => {
    expect([plural(1, "line", "lines"), plural(2, "line", "lines"), plural(0, "line", "lines")]).toEqual(["1 line", "2 lines", "0 lines"]);
  });
});
