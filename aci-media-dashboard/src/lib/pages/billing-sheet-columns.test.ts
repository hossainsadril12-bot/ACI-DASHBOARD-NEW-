import { describe, expect, it } from "vitest";
import {
  SHEET_COLUMNS_KEY, SHEET_COLUMN_COUNT, columnClass, labelClass, parseSheetHidden, readSheetColumns, scopeClass, toggleSheetColumn, writeSheetColumns,
} from "./billing-sheet-columns";

// The 5.3 Columns menu: which of the 22 sheet columns are hidden, remembered in this browser.

const store = (v: string | null) => ({ getItem: (k: string) => (k === SHEET_COLUMNS_KEY ? v : null) });

describe("5.3 Columns: stored value", () => {
  it("is kept under aci-billing-sheet-columns, as the hidden column numbers", () => {
    expect(SHEET_COLUMNS_KEY).toBe("aci-billing-sheet-columns");
    expect(SHEET_COLUMN_COUNT).toBe(22);
    expect(parseSheetHidden("[3,1]")).toEqual([1, 3]);
  });
  it("defaults to every column shown: nothing stored, bad JSON, not a list, an unknown column", () => {
    for (const raw of [null, "", "{", '"3"', "{}", "[1.5]", "[22]", "[-1]", '["3"]', "[3,null]"]) expect(parseSheetHidden(raw), String(raw)).toEqual([]);
  });
  it("never hides every column: a stored list of all 22 gives the default", () => {
    const all = JSON.stringify(Array.from({ length: 22 }, (_, i) => i));
    expect(parseSheetHidden(all)).toEqual([]);
    // Positive control: 21 hidden is kept.
    expect(parseSheetHidden(JSON.stringify(Array.from({ length: 21 }, (_, i) => i)))).toHaveLength(21);
  });
  it("drops repeats", () => {
    expect(parseSheetHidden("[4,4,2]")).toEqual([2, 4]);
  });
  it("reads and writes without ever throwing", () => {
    expect(readSheetColumns(store("[2]"))).toBe("[2]");
    expect(readSheetColumns(null)).toBeNull();
    expect(readSheetColumns({ getItem: () => { throw new Error("denied"); } })).toBeNull();
    const kept: Record<string, string> = {};
    expect(writeSheetColumns({ setItem: (k, v) => { kept[k] = v; } }, [5, 1])).toBe(true);
    expect(kept).toEqual({ "aci-billing-sheet-columns": "[5,1]" });
    expect(writeSheetColumns(null, [1])).toBe(false);
    expect(writeSheetColumns({ setItem: () => { throw new Error("full"); } }, [1])).toBe(false);
  });
});

describe("5.3 Columns: ticking", () => {
  it("hides and shows one column, in column order", () => {
    expect(toggleSheetColumn([], 7, false)).toEqual([7]);
    expect(toggleSheetColumn([7], 2, false)).toEqual([2, 7]);
    expect(toggleSheetColumn([2, 7], 7, true)).toEqual([2]);
  });
  it("keeps at least one column on", () => {
    const allBut5 = Array.from({ length: 22 }, (_, i) => i).filter((i) => i !== 5);
    expect(toggleSheetColumn(allBut5, 5, false)).toEqual(allBut5);
    // Positive control: with two on, one can go.
    const allBut5and6 = allBut5.filter((i) => i !== 6);
    expect(toggleSheetColumn(allBut5and6, 5, false)).toHaveLength(21);
  });
});

describe("5.3 Columns: CSS classes", () => {
  it("each column has its own class that hides it under the scope's bs-hide-N class", () => {
    expect(columnClass(0)).toBe("[.bs-hide-0_&]:hidden");
    expect(columnClass(21)).toBe("[.bs-hide-21_&]:hidden");
    expect(new Set(Array.from({ length: 22 }, (_, i) => columnClass(i))).size).toBe(22);
  });
  it("the totals label shows in the first shown text column", () => {
    expect(labelClass(0)).toBe("hidden [.bs-label-0_&]:inline");
    expect(scopeClass([])).toBe("bs-label-0");
    expect(scopeClass([0, 3])).toBe("bs-hide-0 bs-hide-3 bs-label-1");
    // Number columns (7, 8, 10 to 16) never hold the label; Bill qty (18) and the other text columns can.
    expect(scopeClass([0, 1, 2, 3, 4, 5, 6, 9, 17])).toBe("bs-hide-0 bs-hide-1 bs-hide-2 bs-hide-3 bs-hide-4 bs-hide-5 bs-hide-6 bs-hide-9 bs-hide-17 bs-label-18");
    expect(scopeClass([0, 1, 2, 3, 4, 5, 6, 9, 17, 18, 19, 20, 21])).toBe("bs-hide-0 bs-hide-1 bs-hide-2 bs-hide-3 bs-hide-4 bs-hide-5 bs-hide-6 bs-hide-9 bs-hide-17 bs-hide-18 bs-hide-19 bs-hide-20 bs-hide-21");
  });
});
