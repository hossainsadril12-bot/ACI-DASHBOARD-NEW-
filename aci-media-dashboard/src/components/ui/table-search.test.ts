import { describe, expect, it } from "vitest";
import {
  SEARCH_MIN_ROWS, columnCount, countRows, filterRows, keepRule, liveMessage, noMatchText, normalise, rowMatches, rowText, searchTable, showsSearch, type SearchRow,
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
  it("leaves out the phone Show all cell's words, so a search for show or all never matches every row", () => {
    // A `TableRow` ends with the phone Show all cell, its label real text ("Show all", or "Show less" when open).
    const withMore = (text: string, more: string): SearchRow => ({
      hidden: false,
      textContent: text + more,
      dataset: {},
      querySelectorAll: (sel: string) => (sel.includes('[data-slot="phone-more"]') ? [{ textContent: more }] : []),
    });
    expect(rowText(withMore("Savlon1200", "Show all"))).toBe("Savlon1200");
    expect(rowText(withMore("Lux", "Show less"))).toBe("Lux");
    expect(filterRows([withMore("Savlon", "Show all")], "show")).toEqual({ shown: 0, total: 1 });
    // A row's own "Show all" text stays searchable.
    expect(rowText(withMore("Show all 150 lines", "Show all"))).toBe("Show all 150 lines");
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
  it("leaves out the phone Show all cell every TableRow carries (hidden at 640 px and up)", () => {
    const more = { colSpan: 1, dataset: { slot: "phone-more" } };
    expect(columnCount([{ cells: [{ colSpan: 1 }, { colSpan: 2 }, more] }])).toBe(3);
    expect(columnCount([{ cells: [{ colSpan: 1 }, { colSpan: 2 }, { colSpan: 1, dataset: { slot: "table-cell" } }] }]), "positive control").toBe(4);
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

/** A row the keep rule can test: `contains` is true for itself and for the one "cell" it holds. */
function liveRow(text: string): SearchRow & { contains(other: unknown): boolean; cell: object } {
  const cell = {};
  const r = { ...row(text), cell, contains: (other: unknown) => other === r || other === cell };
  return r;
}

describe("filterRows keep rule", () => {
  it("shows a kept row even when it does not match, and counts it as shown", () => {
    const r = [row("Savlon"), row("Lux"), row("Mortein")];
    expect(filterRows(r, "lux", (x) => x === r[2])).toEqual({ shown: 2, total: 3 });
    expect(r.map((x) => x.hidden)).toEqual([true, false, false]);
  });
});

describe("keepRule", () => {
  it("keeps the row that holds the focus", () => {
    const [a, b] = [liveRow("Savlon"), liveRow("Lux")];
    const keep = keepRule(new Set([a, b]), a.cell);
    expect(keep(a)).toBe(true);
    expect(keep(b)).toBe(false);
  });
  it("keeps a row that was not there when the query was typed", () => {
    const [a, b] = [liveRow("Savlon"), liveRow("")];
    const keep = keepRule(new Set([a]), null);
    expect(keep(a)).toBe(false);
    expect(keep(b)).toBe(true);
  });
});

/** A fake table: its body rows, a focus pointer and a hand-fired observer, so the wiring runs without a DOM. */
function fakeTable(texts: string[]) {
  const t = {
    rows: texts.map(liveRow),
    focused: null as unknown,
    fire: () => {},
    stopped: false,
    found: { count: 0, shown: 0, total: 0 },
  };
  const env = {
    focused: () => t.focused,
    observe: (apply: () => void) => {
      t.fire = apply;
      return () => { t.stopped = true; };
    },
    report: (found: { count: number; shown: number; total: number }) => { t.found = found; },
  };
  return { t, start: (query: string) => searchTable(() => t.rows, query, env) };
}

describe("searchTable", () => {
  it("filters at once and reports the count", () => {
    const { t, start } = fakeTable(["Savlon", "Lux", "Mortein"]);
    start("lux");
    expect(t.rows.map((x) => x.hidden)).toEqual([true, false, true]);
    expect(t.found).toEqual({ count: 3, shown: 1, total: 3 });
  });
  it("never hides a row added after the query was typed (+ Add a blank row)", () => {
    const { t, start } = fakeTable(["Savlon", "Lux", "Mortein"]);
    start("lux");
    t.rows.push(liveRow(""));
    t.fire();
    expect(t.rows[3].hidden).toBe(false);
    expect(t.found).toEqual({ count: 4, shown: 2, total: 4 });
  });
  it("never hides the row being edited when its text stops matching", () => {
    const { t, start } = fakeTable(["Savlon", "Lux", "Mortein"]);
    start("lux");
    t.focused = t.rows[1].cell;
    t.rows[1] = Object.assign(t.rows[1], { textContent: "Luz" });
    t.fire();
    expect(t.rows[1].hidden).toBe(false);
  });
  it("hides an edited row again once focus has left it", () => {
    const { t, start } = fakeTable(["Savlon", "Lux", "Mortein"]);
    start("lux");
    t.rows[1] = Object.assign(t.rows[1], { textContent: "Luz" });
    t.fire();
    expect(t.rows[1].hidden).toBe(true);
  });
  it("unhides every row it hid and stops watching when it is cleaned up", () => {
    const { t, start } = fakeTable(["Savlon", "Lux", "Mortein", "Total"]);
    t.rows[3] = Object.assign(t.rows[3], { dataset: { totalRow: "" } });
    const stop = start("lux");
    expect(t.rows.filter((x) => x.hidden)).toHaveLength(3);
    stop();
    expect(t.rows.some((x) => x.hidden)).toBe(false);
    expect(t.stopped).toBe(true);
  });
  it("shows every row on an empty query, as when the toolbar goes away", () => {
    const { t, start } = fakeTable(["Savlon", "Lux"]);
    start("lux")();
    t.rows[0].hidden = true;
    start("");
    expect(t.rows.some((x) => x.hidden)).toBe(false);
  });
});
