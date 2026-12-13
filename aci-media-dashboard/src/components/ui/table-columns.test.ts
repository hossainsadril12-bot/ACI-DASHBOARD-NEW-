import { describe, expect, it } from "vitest";
import {
  BIG_TABLE_COLUMNS, cellPlan, columnsKey, headerLabels, hiddenIndexes, defaultHidden, isBigTable, lockedColumns, monthsHiddenByDefault, parseHiddenLabels, place, toggleColumn,
} from "./table-columns";

// Owner, 13 Dec: every big table (9+ named columns) gets a Columns menu; the reader picks the columns they see.

const c = (colSpan = 1, rowSpan = 1) => ({ colSpan, rowSpan });
const h = (text: string, colSpan = 1, rowSpan = 1) => ({ text, colSpan, rowSpan });

describe("big tables", () => {
  it("are 9 named columns or more (Home's brand table and the ATL tables count)", () => {
    expect(BIG_TABLE_COLUMNS).toBe(9);
    expect(isBigTable(8)).toBe(false);
    expect(isBigTable(9)).toBe(true);
  });
});

describe("place", () => {
  it("gives each cell its first column, past cells spanning down from rows above", () => {
    // | A (2 rows) | B (2 cols) |
    // |            | B1 | B2    |
    expect(place([[c(1, 2), c(2)], [c(), c()]])).toEqual([[0, 1], [1, 2]]);
  });
  it("handles a span in the middle", () => {
    expect(place([[c(), c(1, 2), c()], [c(), c()]])).toEqual([[0, 1, 2], [0, 2]]);
  });
});

describe("headerLabels", () => {
  it("names each column by its own heading", () => {
    expect(headerLabels([[h("Brand"), h("Jul'26"), h("Total")]])).toEqual(["Brand", "Jul'26", "Total"]);
  });
  it("joins a group heading and its sub heading, and keeps a heading that spans both rows", () => {
    expect(headerLabels([[h("Brand", 1, 2), h("TV", 2)], [h("Spend"), h("GRP")]])).toEqual(["Brand", "TV · Spend", "TV · GRP"]);
  });
  it("gives no name to the phone cards' Show all column, and does not count it as a column", () => {
    const labels = headerLabels([[h("Brand"), h("Show all", 1, 1)].map((x, i) => (i === 1 ? { ...x, skip: true } : x))]);
    expect(labels).toEqual(["Brand", null]);
    expect(isBigTable([...Array.from({ length: 8 }, (_, i) => `C${i}`), null])).toBe(false);
  });
  it("names an empty heading by its position", () => {
    expect(headerLabels([[h("Brand"), h(" ")]])).toEqual(["Brand", "Column 2"]);
  });
});

describe("cellPlan", () => {
  it("hides the cells of hidden columns and shrinks a span over them", () => {
    const rows = [[c(1, 2), c(2)], [c(), c()]];
    expect(cellPlan(rows, new Set([2]))).toEqual([
      [{ hide: false, span: 1 }, { hide: false, span: 1 }],
      [{ hide: false, span: 1 }, { hide: true, span: 0 }],
    ]);
  });
  it("hides a span when every column under it is hidden", () => {
    expect(cellPlan([[c(), c(2)]], new Set([1, 2]))).toEqual([[{ hide: false, span: 1 }, { hide: true, span: 0 }]]);
  });
  it("changes nothing with no hidden columns", () => {
    expect(cellPlan([[c(), c(3)]], new Set())).toEqual([[{ hide: false, span: 1 }, { hide: false, span: 3 }]]);
  });
});

describe("hidden columns", () => {
  const labels = ["Brand", "Jul'26", "Aug'26", "Total"];
  it("are kept by heading, so a column keeps its tick when others come and go", () => {
    expect(hiddenIndexes(labels, ["Aug'26", "Sep'26"])).toEqual(new Set([2]));
  });
  it("never hide the first column (the row name)", () => {
    expect(hiddenIndexes(labels, ["Brand", "Total"])).toEqual(new Set([3]));
    expect(toggleColumn(labels, [], "Brand", false)).toEqual([]);
  });
  it("never hide the row name when it is not the first column (Channel's SL, the calendar's Business before Brand)", () => {
    const channel = ["SL", "Channel", "Jul'26", "Total"];
    const locked = lockedColumns(1);
    expect(hiddenIndexes(channel, ["Channel", "Total"], locked)).toEqual(new Set([3]));
    expect(toggleColumn(channel, [], "Channel", false, locked)).toEqual([]);
    expect(toggleColumn(channel, [], "SL", false, locked)).toEqual([]);
  });
  it("tick and untick", () => {
    expect(toggleColumn(labels, [], "Total", false)).toEqual(["Total"]);
    expect(toggleColumn(labels, ["Total", "Jul'26"], "Total", true)).toEqual(["Jul'26"]);
  });
  it("read only a list of headings from storage; no choice (or an unreadable one) is null, the table's default", () => {
    expect(parseHiddenLabels('["Total"]')).toEqual(["Total"]);
    expect(parseHiddenLabels("[]")).toEqual([]);
    expect(parseHiddenLabels("nonsense")).toBeNull();
    expect(parseHiddenLabels('{"a":1}')).toBeNull();
    expect(parseHiddenLabels('["Total", 3]')).toEqual(["Total"]);
    expect(parseHiddenLabels(null)).toBeNull();
  });
});

// Owner, 13 Dec: a table starts with its common, important columns; the reader adds the rest.
describe("a table's starting columns", () => {
  it("start hidden only where the table has them, never a locked column", () => {
    const labels = ["SL", "Channel", "Jul'26", "Total", null];
    expect(defaultHidden(labels, ["Jul'26", "Missing", "SL", "Channel"], lockedColumns(1))).toEqual(["Jul'26"]);
  });
  it("on a month table: the last 3 reported months show, the older and the unreported ones start hidden", () => {
    const months = ["Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    expect(monthsHiddenByDefault(months, 4)).toEqual(["Jul", "Nov", "Dec"]);
    expect(monthsHiddenByDefault(months, 2)).toEqual(["Sep", "Oct", "Nov", "Dec"]);
    expect(monthsHiddenByDefault(months, 0)).toEqual(months);
    expect(monthsHiddenByDefault(months, [true, false, true, true, true, false])).toEqual(["Jul", "Aug", "Dec"]);
  });
  it("are stored per page and per table", () => {
    expect(columnsKey("/fy-spend", 0)).toBe("aci.table-columns:/fy-spend#0");
  });
});
