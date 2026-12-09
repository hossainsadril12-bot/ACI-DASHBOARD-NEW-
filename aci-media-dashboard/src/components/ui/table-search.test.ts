import { describe, expect, it } from "vitest";
import {
  SEARCH_MIN_ROWS, columnCount, countRows, filterRows, liveMessage, noMatchText, normalise, rowMatches, rowText, showsSearch, type SearchRow,
} from "./table-search";

/** A plain stand-in for a `<tr>`: its text, the values of its fields, and whether it is a total row. */
function row(text: string, opts: { fields?: string[]; total?: boolean } = {}): SearchRow & { fields: string[] } {
  const fields = opts.fields ?? [];
  return {
    hidden: false,
    textContent: text,
    fields,
    dataset: opts.total ? { totalRow: "" } : {},
    querySelectorAll: () => fields.map((value) => ({ value })),
  };
}

describe("normalise", () => {
  it("lower-cases, strips accents and collapses spaces", () => {
    expect(normalise("  Café   AU  Lait ")).toBe("cafe au lait");
  });
  it("keeps Bengali text whole", () => {
    expect(normalise("সাভলন")).toBe("সাভলন".normalize("NFD"));
  });
});

describe("rowMatches", () => {
  it("needs every word, in any order", () => {
    expect(rowMatches("Savlon Soap · Oct'26", "savlon oct")).toBe(true);
    expect(rowMatches("Savlon Soap · Oct'26", "oct savlon")).toBe(true);
    expect(rowMatches("Savlon Soap · Oct'26", "savlon lux")).toBe(false);
  });
  it("ignores accents", () => {
    expect(rowMatches("Café", "cafe")).toBe(true);
    expect(rowMatches("Cafe", "café")).toBe(true);
  });
  it("is false when a word is missing", () => {
    expect(rowMatches("Savlon", "lux")).toBe(false);
  });
  it("matches everything on an empty or blank query", () => {
    expect(rowMatches("Savlon", "")).toBe(true);
    expect(rowMatches("Savlon", "   ")).toBe(true);
  });
});

describe("showsSearch", () => {
  it("shows only above 8 rows", () => {
    expect(SEARCH_MIN_ROWS).toBe(8);
    expect(showsSearch(9, true)).toBe(true);
    expect(showsSearch(8, true)).toBe(false);
  });
  it("never shows when turned off or the count is unknown", () => {
    expect(showsSearch(20, false)).toBe(false);
    expect(showsSearch(null, true)).toBe(false);
  });
});

describe("rowText", () => {
  it("joins the row text with the values of its fields", () => {
    expect(rowText(row("Savlon", { fields: ["1200", "Lux"] }))).toBe("Savlon 1200 Lux");
  });
  it("treats a missing text as empty", () => {
    expect(rowText({ ...row(""), textContent: null })).toBe("");
  });
});

describe("filterRows", () => {
  const rows = () => [row("Savlon Soap"), row("Lux Beauty"), row("Mortein", { fields: ["Lux pack"] }), row("Total", { total: true })];

  it("hides the rows that do not match and counts the rest", () => {
    const r = rows();
    expect(filterRows(r, "lux")).toEqual({ shown: 2, total: 3 });
    expect(r.map((x) => x.hidden)).toEqual([true, false, false, true]);
  });
  it("finds a row by the value typed in one of its fields", () => {
    const r = rows();
    filterRows(r, "pack");
    expect(r.map((x) => x.hidden)).toEqual([true, true, false, true]);
  });
  it("hides every data row when nothing matches", () => {
    const r = rows();
    expect(filterRows(r, "zzz")).toEqual({ shown: 0, total: 3 });
    expect(r.every((x) => x.hidden)).toBe(true);
  });
  it("brings every row back, totals too, when the query is cleared", () => {
    const r = rows();
    filterRows(r, "lux");
    expect(filterRows(r, "")).toEqual({ shown: 3, total: 3 });
    expect(r.some((x) => x.hidden)).toBe(false);
  });
  it("never matches a total row, even on its own text", () => {
    const r = rows();
    expect(filterRows(r, "total")).toEqual({ shown: 0, total: 3 });
    expect(r[3].hidden).toBe(true);
  });
  it("leaves a row alone when its state is already right", () => {
    const writes: boolean[] = [];
    const base = row("Lux");
    const spy = Object.defineProperty({ ...base }, "hidden", { get: () => false, set: (v: boolean) => writes.push(v) });
    filterRows([spy], "lux");
    expect(writes).toEqual([]);
  });
});

describe("countRows", () => {
  it("leaves total rows out", () => {
    expect(countRows([row("a"), row("b"), row("Total", { total: true })])).toBe(2);
  });
});

describe("columnCount", () => {
  it("is the widest row, counting spans", () => {
    expect(columnCount([{ cells: [{ colSpan: 1 }, { colSpan: 3 }] }, { cells: [{ colSpan: 1 }, { colSpan: 1 }] }])).toBe(4);
  });
  it("is at least 1", () => {
    expect(columnCount([])).toBe(1);
  });
});

describe("texts", () => {
  it("reports the count only while filtering", () => {
    expect(liveMessage(3, 12, "lux")).toBe("Showing 3 of 12 rows");
    expect(liveMessage(12, 12, "")).toBe("");
    expect(liveMessage(1, 12, "lux")).toBe("Showing 1 of 12 rows");
  });
  it("quotes the query in the no-match line", () => {
    expect(noMatchText("  lux ")).toBe("No rows match “lux”.");
  });
});
