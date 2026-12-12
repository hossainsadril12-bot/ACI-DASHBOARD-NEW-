import { describe, expect, it } from "vitest";
import { cellRoles, headerLabels, labelTable, watchPhoneTable, type PhoneKeys } from "./table-phone";

// The test env has no DOM, so the tables are plain objects with the parts of the DOM the helpers read and write
// (rows, cells, colSpan, rowSpan, textContent, attributes), cast to the element types.

class Node {
  attrs = new Map<string, string>();
  getAttribute(name: string) {
    return this.attrs.get(name) ?? null;
  }
  setAttribute(name: string, value: string) {
    this.attrs.set(name, String(value));
  }
  removeAttribute(name: string) {
    this.attrs.delete(name);
  }
  hasAttribute(name: string) {
    return this.attrs.has(name);
  }
}
class Cell extends Node {
  constructor(public textContent: string, public colSpan = 1, public rowSpan = 1) {
    super();
  }
}
class Row extends Node {
  constructor(public cells: Cell[]) {
    super();
  }
}
class Section extends Node {
  constructor(public rows: Row[], slot?: string) {
    super();
    if (slot) this.setAttribute("data-slot", slot);
  }
}
class FakeTable extends Node {
  constructor(public tHead: Section | null, public tBodies: Section[], public tFoot: Section | null = null) {
    super();
  }
}

type CellSpec = string | { t: string; colSpan?: number; rowSpan?: number };
const cell = (s: CellSpec) => (typeof s === "string" ? new Cell(s) : new Cell(s.t, s.colSpan, s.rowSpan));
const row = (...cells: CellSpec[]) => new Row(cells.map(cell));
/** A row as `TableRow` renders it: the cells, then the hidden Show all cell. */
const tableRow = (...cells: CellSpec[]) => {
  const r = row(...cells);
  const more = new Cell("");
  more.setAttribute("data-slot", "phone-more");
  r.cells.push(more);
  return r;
};
const head = (...rows: Row[]) => new Section(rows) as unknown as HTMLTableSectionElement;
const asRow = (r: Row) => r as unknown as HTMLTableRowElement;
const asTable = (t: FakeTable) => t as unknown as HTMLTableElement;

const EIGHT = ["Vendor", "Brand", "Month", "PO", "Billed", "Unbilled", "Status", "Note"];

describe("headerLabels", () => {
  it("a one-row header becomes one label per column", () => {
    expect(headerLabels(head(row(...EIGHT)))).toEqual(EIGHT);
  });
  it("a colSpan header fills every column it spans", () => {
    expect(headerLabels(head(row("Brand", { t: "Oct'26", colSpan: 2 }, "Total")))).toEqual(["Brand", "Oct'26", "Oct'26", "Total"]);
  });
  it("a two-row header prefixes the group label: Group · Leaf", () => {
    const labels = headerLabels(
      head(
        row({ t: "Brand", rowSpan: 2 }, { t: "Oct'26", colSpan: 2 }, { t: "Nov'26", colSpan: 2 }),
        row("Spend", "GRP", "Spend", "GRP"),
      ),
    );
    expect(labels).toEqual(["Brand", "Oct'26 · Spend", "Oct'26 · GRP", "Nov'26 · Spend", "Nov'26 · GRP"]);
  });
  it("a two-row header with an empty group cell keeps the leaf alone; empty header text is an empty label", () => {
    expect(headerLabels(head(row("", { t: "Oct'26", colSpan: 2 }), row("", "Spend", "GRP")))).toEqual(["", "Oct'26 · Spend", "Oct'26 · GRP"]);
  });
  it("collapses runs of white space and ignores the header row's Show all cell", () => {
    expect(headerLabels(head(tableRow("  Net\n  Bill ", "Status")))).toEqual(["Net Bill", "Status"]);
  });
  it("no thead gives no labels", () => {
    expect(headerLabels(null)).toEqual([]);
  });
});

describe("cellRoles", () => {
  it("default keys on an 8-column row: title, then key x5, then more x2", () => {
    expect(cellRoles(asRow(row(...EIGHT)), [1, 2, 3, 4, 5])).toEqual(["title", "key", "key", "key", "key", "key", "more", "more"]);
  });
  it('keys "all" gives no more', () => {
    expect(cellRoles(asRow(row(...EIGHT)), "all")).toEqual(["title", ...Array(7).fill("key")]);
  });
  it("keys [2, 4] picks those columns", () => {
    expect(cellRoles(asRow(row(...EIGHT)), [2, 4])).toEqual(["title", "more", "key", "more", "key", "more", "more", "more"]);
  });
  it("respects colSpan: a cell is key when any column it spans is a key", () => {
    expect(cellRoles(asRow(row("Total", { t: "x", colSpan: 3 }, "y", "z")), [3, 4])).toEqual(["title", "key", "key", "more"]);
  });
  it("leaves the Show all cell out", () => {
    expect(cellRoles(asRow(tableRow("a", "b", "c")), [1])).toEqual(["title", "key", "more"]);
  });
});

describe("labelTable", () => {
  const build = () => {
    const body = new Section([tableRow(...EIGHT.map((h) => `${h} value`)), tableRow("Short", "b")]);
    const empty = new Section([row("No rows match")], "table-search-empty");
    const foot = new Section([tableRow("Total", "", "", "1", "2", "3", "", "")]);
    return { t: new FakeTable(new Section([tableRow(...EIGHT)]), [body, empty], foot), body, empty, foot };
  };

  it("writes data-label and data-phone-role on each body cell, and data-phone-more on rows with more cells", () => {
    const { t, body } = build();
    labelTable(asTable(t), [1, 2, 3, 4, 5]);
    const [first, short] = body.rows;
    expect(first.cells.slice(0, 8).map((c) => c.getAttribute("data-label"))).toEqual(EIGHT);
    expect(first.cells.slice(0, 8).map((c) => c.getAttribute("data-phone-role"))).toEqual(["title", "key", "key", "key", "key", "key", "more", "more"]);
    expect(first.getAttribute("data-phone-more")).toBe("true");
    // a row with no more cells gets no data-phone-more
    expect(short.getAttribute("data-phone-more")).toBeNull();
    expect(short.cells[1].getAttribute("data-phone-role")).toBe("key");
  });

  it("never marks the Show all cell", () => {
    const { t, body } = build();
    labelTable(asTable(t), [1, 2, 3, 4, 5]);
    const more = body.rows[0].cells[8];
    expect(more.getAttribute("data-label")).toBeNull();
    expect(more.getAttribute("data-phone-role")).toBeNull();
  });

  it("skips the No rows match body", () => {
    const { t, empty } = build();
    labelTable(asTable(t), [1, 2, 3, 4, 5]);
    expect(empty.rows[0].cells[0].attrs.size).toBe(0);
    expect(empty.rows[0].attrs.size).toBe(0);
  });

  it("labels the tfoot total row as the last card, with the same fields", () => {
    const { t, foot } = build();
    labelTable(asTable(t), [1, 2, 3, 4, 5]);
    const total = foot.rows[0];
    expect(total.cells[0].getAttribute("data-phone-role")).toBe("title");
    expect(total.cells[5].getAttribute("data-label")).toBe("Unbilled");
    expect(total.getAttribute("data-phone-more")).toBe("true");
  });

  it("an empty header leaves the cell without a label", () => {
    const t = new FakeTable(new Section([row("Brand", "")]), [new Section([row("Lux", "edit")])]);
    labelTable(asTable(t), "all");
    expect(t.tBodies[0].rows[0].cells[1].hasAttribute("data-label")).toBe(false);
  });

  it("is idempotent, and a new keys choice re-marks the row", () => {
    const { t, body } = build();
    labelTable(asTable(t), [1, 2, 3, 4, 5]);
    const once = body.rows.map((r) => [new Map(r.attrs), r.cells.map((c) => new Map(c.attrs))]);
    labelTable(asTable(t), [1, 2, 3, 4, 5]);
    expect(body.rows.map((r) => [r.attrs, r.cells.map((c) => c.attrs)])).toEqual(once);
    labelTable(asTable(t), "all");
    expect(body.rows[0].getAttribute("data-phone-more")).toBeNull();
    expect(body.rows[0].cells[7].getAttribute("data-phone-role")).toBe("key");
  });
});

describe("watchPhoneTable", () => {
  const media = (matches: boolean) => {
    const listeners = new Set<() => void>();
    return {
      matches,
      addEventListener: (_: "change", fn: () => void) => listeners.add(fn),
      removeEventListener: (_: "change", fn: () => void) => listeners.delete(fn),
      flip(next: boolean) {
        this.matches = next;
        for (const fn of listeners) fn();
      },
      listeners,
    };
  };
  const observer = () => {
    const watching = new Set<() => void>();
    return {
      observe: (apply: () => void) => {
        watching.add(apply);
        return () => watching.delete(apply);
      },
      fire: () => [...watching].forEach((fn) => fn()),
      watching,
    };
  };
  const simple = () => new FakeTable(new Section([row("Brand", "Spend")]), [new Section([tableRow("Lux", "10")])]);
  const keys: PhoneKeys = [1, 2, 3, 4, 5];

  it("on a phone: marks the table, labels the rows, and relabels rows added later", () => {
    const t = simple();
    const m = media(true);
    const o = observer();
    watchPhoneTable(asTable(t), keys, { media: m, observe: o.observe });
    expect(t.hasAttribute("data-phone-table")).toBe(true);
    expect(t.tBodies[0].rows[0].cells[1].getAttribute("data-label")).toBe("Spend");
    t.tBodies[0].rows.push(tableRow("Dove", "20"));
    o.fire();
    expect(t.tBodies[0].rows[1].cells[1].getAttribute("data-label")).toBe("Spend");
  });

  it("at desktop: writes nothing and watches no rows (positive control: the same table on a phone is marked)", () => {
    const t = simple();
    const o = observer();
    watchPhoneTable(asTable(t), keys, { media: media(false), observe: o.observe });
    expect(t.hasAttribute("data-phone-table")).toBe(false);
    expect(t.tBodies[0].rows[0].cells[1].attrs.size).toBe(0);
    expect(o.watching.size).toBe(0);
    const control = simple();
    watchPhoneTable(asTable(control), keys, { media: media(true), observe: observer().observe });
    expect(control.tBodies[0].rows[0].cells[1].attrs.size).toBeGreaterThan(0);
  });

  it("follows the media query both ways, and the cleanup stops watching", () => {
    const t = simple();
    const m = media(false);
    const o = observer();
    const stop = watchPhoneTable(asTable(t), keys, { media: m, observe: o.observe });
    m.flip(true);
    expect(t.hasAttribute("data-phone-table")).toBe(true);
    expect(o.watching.size).toBe(1);
    m.flip(false);
    expect(t.hasAttribute("data-phone-table")).toBe(false);
    expect(o.watching.size).toBe(0);
    m.flip(true);
    stop();
    expect(o.watching.size).toBe(0);
    expect(m.listeners.size).toBe(0);
  });

  it("with no matchMedia (server, old browser): does nothing", () => {
    const t = simple();
    const stop = watchPhoneTable(asTable(t), keys, { media: null, observe: observer().observe });
    expect(t.hasAttribute("data-phone-table")).toBe(false);
    stop();
  });
});
