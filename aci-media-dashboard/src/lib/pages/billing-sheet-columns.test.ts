import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  SHEET_COLUMNS_KEY, SHEET_COLUMN_COUNT, SHEET_HIDE_RULES, labelClass, labelColumn, parseSheetHidden, readSheetColumns, scopeClass, titleTotals, toggleSheetColumn,
  writeSheetColumns,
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
  it("the scope's rules hide column N's heading and cells by position while the scope carries bs-hide-N", () => {
    const rules = SHEET_HIDE_RULES.split(" ");
    expect(rules).toHaveLength(22);
    rules.forEach((r, i) => expect(r, String(i)).toBe(`[&.bs-hide-${i}_tr>:nth-child(${i + 1})]:hidden`));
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

describe("5.3 Columns: the totals card's title on a phone", () => {
  it("the label column is the first text column still shown, or none", () => {
    expect(labelColumn([])).toBe(0);
    expect(labelColumn([0, 3])).toBe(1);
    expect(labelColumn([0, 1, 2, 3, 4, 5, 6, 9, 17])).toBe(18);
    expect(labelColumn([0, 1, 2, 3, 4, 5, 6, 9, 17, 18, 19, 20, 21])).toBeNull();
  });
  it("points the totals row's own title at it, so hiding SL never leaves the totals card without its title", () => {
    const attrs = new Map<string, string>();
    const row = { getAttribute: (k: string) => attrs.get(k) ?? null, setAttribute: (k: string, v: string) => attrs.set(k, v), removeAttribute: (k: string) => attrs.delete(k) };
    const asked: string[] = [];
    const scope = { querySelector: (sel: string) => (asked.push(sel), row) };
    titleTotals(scope, [0]);
    expect(asked).toEqual(["tr[data-total-row]"]);
    expect(attrs.get("data-phone-row-title")).toBe("1");
    // SL shown again: the label column is the table's own title (0), so the row's own title goes.
    titleTotals(scope, []);
    expect(attrs.has("data-phone-row-title")).toBe(false);
    // Every text column hidden: no label anywhere, the table's own title again.
    titleTotals(scope, [0, 1, 2, 3, 4, 5, 6, 9, 17, 18, 19, 20, 21]);
    expect(attrs.has("data-phone-row-title")).toBe(false);
    // No scope or no totals row (an empty sheet): nothing to do.
    expect(() => titleTotals(null, [0])).not.toThrow();
    expect(() => titleTotals({ querySelector: () => null }, [0])).not.toThrow();
  });
  it("writes only a changed title, so an unchanged one never sets off a relabel of the whole table", () => {
    const attrs = new Map<string, string>();
    const writes: string[] = [];
    const row = {
      getAttribute: (k: string) => attrs.get(k) ?? null,
      setAttribute: (k: string, v: string) => (writes.push(`set ${v}`), attrs.set(k, v)),
      removeAttribute: (k: string) => (writes.push("remove"), attrs.delete(k)),
    };
    const scope = { querySelector: () => row };
    // Nothing hidden, the sheet's first paint: the label column is the table's own title (0), so nothing is written.
    titleTotals(scope, []);
    expect(writes, "no title 0 on a fresh sheet").toEqual([]);
    titleTotals(scope, [0]);
    expect(writes, "positive control: a change is written").toEqual(["set 1"]);
    titleTotals(scope, [0]);
    expect(writes, "an unchanged 1 is not written again").toEqual(["set 1"]);
    titleTotals(scope, []);
    titleTotals(scope, []);
    expect(writes, "back to the default: removed once").toEqual(["set 1", "remove"]);
    const none = [0, 1, 2, 3, 4, 5, 6, 9, 17, 18, 19, 20, 21];
    titleTotals(scope, none);
    expect(writes, "no label column, already absent: nothing").toEqual(["set 1", "remove"]);
    // A stale 0 left on the row is removed, once.
    attrs.set("data-phone-row-title", "0");
    titleTotals(scope, []);
    titleTotals(scope, []);
    expect(writes, "a stale 0 is removed once").toEqual(["set 1", "remove", "remove"]);
  });
  it("the Columns scope runs it before paint whenever the hidden columns change", () => {
    const src = fs.readFileSync(path.resolve("src/app/(modules)/billing/sheet/sheet-columns.tsx"), "utf8");
    expect(src).toMatch(/useLayoutEffect\(\(\) => \{\s*titleTotals\(ref\.current, hidden\)/);
    expect(src).toMatch(/\}, \[hidden\]\)/);
    expect(src).toMatch(/<div ref=\{ref\} data-testid="bs-scope"/);
  });
});

describe("5.3 Columns: browser bundle", () => {
  // The Columns menu is a client island; its helpers must not pull the billing builders into the browser.
  const src = (f: string) => fs.readFileSync(path.resolve("src", f), "utf8");
  const imports = (f: string) => [...src(f).matchAll(/^import[^;]*?from\s+"([^"]+)"/gm)].map((m) => m[1]);
  it("the menu's helpers import only the sheet's shape, which imports nothing", () => {
    expect(imports("lib/pages/billing-sheet-columns.ts")).toEqual(["./billing-sheet-shape"]);
    expect(src("lib/pages/billing-sheet-shape.ts")).not.toMatch(/^\s*(import|export [^;]* from)\b/m);
  });
  it("the menu itself imports nothing from billing.ts", () => {
    const mine = imports("app/(modules)/billing/sheet/sheet-columns.tsx");
    expect(mine, "positive control: it does use the helpers").toContain("@/lib/pages/billing-sheet-columns");
    expect(mine.filter((m) => /pages\/billing$/.test(m))).toEqual([]);
  });
});
