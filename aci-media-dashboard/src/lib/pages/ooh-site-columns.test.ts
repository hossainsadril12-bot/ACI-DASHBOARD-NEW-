import { describe, expect, it } from "vitest";
import {
  OOH_COLUMN_IDS, OOH_COLUMNS_KEY, OOH_DEFAULT_HIDDEN, OOH_HIDE_RULES, oohScopeClass, parseOohHidden, readOohColumns, toggleOohColumn, writeOohColumns,
} from "./ooh-site-columns";

describe("OOH sites columns", () => {
  it("nothing stored, junk or unknown ids give the default", () => {
    for (const raw of [null, "", "{", "5", '{"a":1}', '["sl","nope"]', "[1,2]"]) expect(parseOohHidden(raw)).toEqual([...OOH_DEFAULT_HIDDEN]);
  });
  it("a stored list is kept in menu order without repeats; an empty list shows every column", () => {
    expect(parseOohHidden('["fy","sl","fy"]')).toEqual(["sl", "fy"]);
    expect(parseOohHidden("[]")).toEqual([]);
  });
  it("toggle hides and shows one column", () => {
    expect(toggleOohColumn(["sl"], "vendor", false)).toEqual(["sl", "vendor"]);
    expect(toggleOohColumn(["sl", "vendor"], "sl", true)).toEqual(["vendor"]);
  });
  it("storage never throws", () => {
    const bad = { getItem: () => { throw new Error("x"); }, setItem: () => { throw new Error("x"); } };
    expect(readOohColumns(bad)).toBeNull();
    expect(writeOohColumns(bad, ["sl"])).toBe(false);
    expect(readOohColumns(null)).toBeNull();
    const map = new Map<string, string>();
    const ok = { getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => void map.set(k, v) };
    expect(writeOohColumns(ok, ["sl", "fy"])).toBe(true);
    expect(readOohColumns(ok)).toBe('["sl","fy"]');
    expect(map.has(OOH_COLUMNS_KEY)).toBe(true);
  });
  it("one scope class per hidden column, and a hide rule for every column at its table position", () => {
    expect(oohScopeClass(["sl", "fy"])).toBe("oc-hide-sl oc-hide-fy");
    expect(oohScopeClass([])).toBe("");
    // Table positions (1-based): SL 1, Photo 2, Location 3 (never hidden), Division 4 ... Map pin 14.
    const pos: Record<string, number> = { sl: 1, photo: 2, division: 4, brand: 5, size: 6, vendor: 7, business: 8, status: 9, period: 10, cost: 11, perMonth: 12, fy: 13, pin: 14 };
    for (const id of OOH_COLUMN_IDS) expect(OOH_HIDE_RULES).toContain(`[&.oc-hide-${id}_tr>:nth-child(${pos[id]})]:hidden`);
    expect(OOH_HIDE_RULES).not.toContain("nth-child(3)");
  });
});
