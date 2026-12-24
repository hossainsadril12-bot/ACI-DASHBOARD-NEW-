import { describe, expect, it } from "vitest";
import { ROW_TITLE, cellRoles, changesRows, headerLabels, headerSrOnly, labelTable, watchPhoneTable, type PhoneKeys } from "./table-phone";

// The test env has no DOM, so the tables are plain objects with the parts of the DOM the helpers read and write
// (rows, cells, colSpan, rowSpan, textContent, attributes), cast to the element types.

/** How a part of a cell is kept off screen: Tailwind's `sr-only` or `hidden` class, or the `hidden` attribute. */
type Unseen = ".sr-only" | ".hidden" | "[hidden]";
/** A descendant kept off screen, its text part of the cell's textContent like in the DOM. `in` is the index of an
 *  off-screen part it sits inside (nested), within the same cell. */
type Part = { t: string; by: Unseen; in?: number };

class Node {
  attrs = new Map<string, string>();
  /** Screen-reader-only text inside it (`.sr-only` descendants), part of its textContent like in the DOM. */
  srOnly: string[] = [];
  /** Other off-screen parts inside it (the selector they match, and the part they sit inside). */
  unseen: Part[] = [];
  /** It holds a control or picture (an input, button, link, icon). */
  control = false;
  /** The descendants matching a selector list, each with the parent chain `closest` reads (inside this node). */
  querySelectorAll(selector: string) {
    const wants = selector.split(",").map((s) => s.trim());
    const parts: Part[] = [...this.srOnly.map((t) => ({ t, by: ".sr-only" as const })), ...this.unseen];
    const el = (p: Part): { textContent: string; parentElement: { closest(sel: string): unknown } } => ({
      textContent: p.t,
      parentElement: {
        closest: (sel: string) => {
          for (let q = p.in === undefined ? undefined : parts[p.in]; q; q = q.in === undefined ? undefined : parts[q.in])
            if (sel.split(",").map((x) => x.trim()).includes(q.by)) return el(q);
          return null;
        },
      },
    });
    return parts.filter((p) => wants.includes(p.by)).map(el);
  }
  contains() {
    return true;
  }
  querySelector(selector: string) {
    return selector.includes("input") && this.control ? {} : null;
  }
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

type CellSpec = string | { t: string; colSpan?: number; rowSpan?: number; sr?: string[]; unseen?: Part[]; control?: boolean };
const cell = (s: CellSpec) => {
  if (typeof s === "string") return new Cell(s);
  const c = new Cell(s.t, s.colSpan, s.rowSpan);
  c.srOnly = s.sr ?? [];
  c.unseen = s.unseen ?? [];
  c.control = s.control ?? false;
  return c;
};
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

describe("headerSrOnly", () => {
  it("marks a column whose header text is all screen-reader only (an sr-only Actions); visible or empty headers are not", () => {
    const thead = head(row("Brand", { t: "Actions", sr: ["Actions"] }, { t: "Net Bill (BDT)", sr: ["(BDT)"] }, ""));
    expect(headerLabels(thead)).toEqual(["Brand", "Actions", "Net Bill (BDT)", ""]);
    expect(headerSrOnly(thead)).toEqual([false, true, false, false]);
  });
  it("a two-row header is screen-reader only only when every part is", () => {
    const thead = head(row({ t: "Edit", sr: ["Edit"], colSpan: 2 }, { t: "Oct'26", colSpan: 1 }), row({ t: "Row", sr: ["Row"] }, "Spend", { t: "Go", sr: ["Go"] }));
    expect(headerSrOnly(thead)).toEqual([true, false, false]);
  });
  it("no thead gives nothing", () => {
    expect(headerSrOnly(null)).toEqual([]);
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
  it("a title column picks the card title; the first column is then a field like the rest", () => {
    // SL, Vendor, Location, PO: Vendor is the title, SL is a more field, the keys as asked.
    expect(cellRoles(asRow(row("1", "Lux Ltd", "Gulshan", "10")), [2, 3], 1)).toEqual(["more", "title", "key", "key"]);
    expect(cellRoles(asRow(row("1", "Lux Ltd", "Gulshan", "10")), "all", 1)).toEqual(["key", "title", "key", "key"]);
  });
  it("a title column inside a spanning cell makes that cell the title (a Total across SL and Vendor)", () => {
    expect(cellRoles(asRow(row({ t: "Total", colSpan: 2 }, "Gulshan", "10")), [3], 1)).toEqual(["title", "more", "key"]);
  });
  it("a title in the keys is still the title, and no title column given keeps the first column as the title", () => {
    expect(cellRoles(asRow(row("a", "b", "c")), [1, 2], 1)).toEqual(["more", "title", "key"]);
    expect(cellRoles(asRow(row("a", "b", "c")), [1, 2])).toEqual(["title", "key", "key"]);
    expect(cellRoles(asRow(row("a", "b", "c")), [1, 2], 0)).toEqual(["title", "key", "key"]);
  });
});

describe("labelTable", () => {
  const build = () => {
    const body = new Section([tableRow(...EIGHT.map((h) => `${h} value`)), tableRow("Short", "b")]);
    const empty = new Section([row("No rows match")], "table-search-empty");
    // Status has a value: a total whose more fields were all blank would have no Show all (tested below).
    const foot = new Section([tableRow("Total", "", "", "1", "2", "3", "Paid", "")]);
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

  it("a plain row with no Show all cell never hides a field: every cell is a key, and the row is not marked", () => {
    const t = new FakeTable(new Section([tableRow(...EIGHT)]), [new Section([row(...EIGHT.map((h) => `${h} value`))])]);
    labelTable(asTable(t), [1, 2]);
    const plain = t.tBodies[0].rows[0];
    expect(plain.cells.map((c) => c.getAttribute("data-phone-role"))).toEqual(["title", ...Array(7).fill("key")]);
    expect(plain.getAttribute("data-phone-more")).toBeNull();
    expect(plain.cells[7].getAttribute("data-label"), "still labelled").toBe("Note");
    // positive control: the same cells in a TableRow get the keys
    const t2 = new FakeTable(new Section([tableRow(...EIGHT)]), [new Section([tableRow(...EIGHT.map((h) => `${h} value`))])]);
    labelTable(asTable(t2), [1, 2]);
    expect(t2.tBodies[0].rows[0].cells[7].getAttribute("data-phone-role")).toBe("more");
  });

  it("an empty cell (no text, no control) shows no label; a cell with only a control, or a value, keeps its label", () => {
    const t = new FakeTable(new Section([row("Month", "Running unbilled", "Edit", "PO")]), [
      new Section([tableRow("Total", " ", { t: "", control: true }, "10"), tableRow("Oct'26", { t: "", sr: [] }, "", "0")]),
    ]);
    labelTable(asTable(t), "all");
    const [total, oct] = t.tBodies[0].rows;
    expect(total.cells[1].hasAttribute("data-label")).toBe(false);
    expect(total.cells[2].getAttribute("data-label")).toBe("Edit");
    expect(total.cells[3].getAttribute("data-label")).toBe("PO");
    expect(oct.cells[2].hasAttribute("data-label")).toBe(false);
    expect(oct.cells[3].getAttribute("data-label"), "0 is a value").toBe("PO");
    // filled in later: labelled again
    total.cells[1].textContent = "5";
    labelTable(asTable(t), "all");
    expect(total.cells[1].getAttribute("data-label")).toBe("Running unbilled");
  });

  it("a cell with no child elements is judged from its text alone, with no query (the sheet's 65,000 cells)", () => {
    const plain = (t: string) => {
      const c = new Cell(t);
      Object.assign(c, { childElementCount: 0, querySelector: () => { throw new Error("queried"); }, querySelectorAll: () => { throw new Error("queried"); } });
      return c;
    };
    const t = new FakeTable(new Section([row("Brand", "Spend", "Note")]), [new Section([new Row([plain("Lux"), plain("10"), plain(" ")])])]);
    labelTable(asTable(t), "all");
    expect(t.tBodies[0].rows[0].cells.map((c) => c.getAttribute("data-label"))).toEqual(["Brand", "Spend", null]);
  });

  it("a cell whose only text is screen-reader only counts as empty", () => {
    const t = new FakeTable(new Section([row("Brand", "Status")]), [new Section([tableRow("Lux", { t: "None", sr: ["None"] })])]);
    labelTable(asTable(t), "all");
    expect(t.tBodies[0].rows[0].cells[1].hasAttribute("data-label")).toBe(false);
  });

  it("a screen-reader-only header labels its cells for screen readers only (data-label-sr); a visible one does not", () => {
    const t = new FakeTable(new Section([row("Brand", { t: "Actions", sr: ["Actions"] })]), [new Section([tableRow("Lux", { t: "", control: true })])]);
    labelTable(asTable(t), "all");
    const [brand, actions] = t.tBodies[0].rows[0].cells;
    expect(actions.getAttribute("data-label")).toBe("Actions");
    expect(actions.hasAttribute("data-label-sr")).toBe(true);
    expect(brand.hasAttribute("data-label-sr")).toBe(false);
  });

  it("an empty header leaves the cell without a label", () => {
    const t = new FakeTable(new Section([row("Brand", "")]), [new Section([row("Lux", "edit")])]);
    labelTable(asTable(t), "all");
    expect(t.tBodies[0].rows[0].cells[1].hasAttribute("data-label")).toBe(false);
  });

  it("a title column puts the title on that column's cell in every row, the total row too", () => {
    const t = new FakeTable(new Section([row("SL", "Vendor", "Location", "PO")]), [
      new Section([tableRow("1", "Lux Ltd", "Gulshan", "10"), tableRow({ t: "Total", colSpan: 2 }, "", "10")]),
    ]);
    labelTable(asTable(t), [3], 1);
    const [lux, total] = t.tBodies[0].rows;
    expect(lux.cells.slice(0, 4).map((c) => c.getAttribute("data-phone-role"))).toEqual(["more", "title", "more", "key"]);
    expect(lux.cells[0].getAttribute("data-label"), "the first column is labelled now it is a field").toBe("SL");
    expect(total.cells[0].getAttribute("data-phone-role")).toBe("title");
    // positive control: with no title column the first column is the title, as before
    labelTable(asTable(t), [3]);
    expect(lux.cells.slice(0, 4).map((c) => c.getAttribute("data-phone-role"))).toEqual(["title", "more", "more", "key"]);
  });

  it("a row's own keys (data-phone-row-keys) replace the table's for that row only", () => {
    const t = new FakeTable(new Section([row("Brand", "Jul", "Aug", "Sep", "FYTD")]), [
      new Section([tableRow("Lux", "1", "", "3", "4"), tableRow("Dove", "1", "2", "3", "6")]),
    ]);
    t.tBodies[0].rows[0].setAttribute("data-phone-row-keys", "3,4");
    labelTable(asTable(t), [4]);
    const [lux, dove] = t.tBodies[0].rows;
    expect(lux.cells.slice(0, 5).map((c) => c.getAttribute("data-phone-role"))).toEqual(["title", "more", "more", "key", "key"]);
    expect(dove.cells.slice(0, 5).map((c) => c.getAttribute("data-phone-role")), "the table's keys").toEqual(["title", "more", "more", "more", "key"]);
    // an empty list: no key fields, only the title and Show all
    lux.setAttribute("data-phone-row-keys", "");
    labelTable(asTable(t), [4]);
    expect(lux.cells.slice(0, 5).map((c) => c.getAttribute("data-phone-role"))).toEqual(["title", "more", "more", "more", "more"]);
  });

  it("a row's own title (data-phone-row-title) replaces the table's for that row only: 5.3's totals card when SL is hidden", () => {
    // The totals label shows in the first text column still shown (here Vendor, SL being hidden by Columns): the
    // Columns scope points the totals row's title at it, so the card keeps its title.
    const LABEL = "Column totals (as in the sheet)";
    const t = new FakeTable(new Section([row("SL", "Vendor", "PO amount")]), [
      new Section([
        tableRow("1", "Lux Ltd", "10"),
        tableRow({ t: LABEL, unseen: [{ t: LABEL, by: ".hidden" }] }, { t: LABEL, unseen: [{ t: LABEL, by: ".hidden" }] }, "10"),
      ]),
    ]);
    const [lux, total] = t.tBodies[0].rows;
    expect(ROW_TITLE, "the name 5.3 Columns writes (billing-sheet-columns.ts)").toBe("data-phone-row-title");
    total.setAttribute(ROW_TITLE, "1");
    labelTable(asTable(t), [2]);
    expect(total.cells.slice(0, 3).map((c) => c.getAttribute("data-phone-role"))).toEqual(["more", "title", "key"]);
    expect(total.cells[1].hasAttribute("data-phone-blank"), "the title is never left out").toBe(false);
    expect(lux.cells.slice(0, 3).map((c) => c.getAttribute("data-phone-role")), "the table's title").toEqual(["title", "more", "key"]);
    // Not a number, or no attribute: the table's title again.
    total.setAttribute(ROW_TITLE, "");
    labelTable(asTable(t), [2]);
    expect(total.cells[0].getAttribute("data-phone-role")).toBe("title");
    total.setAttribute(ROW_TITLE, "1");
    labelTable(asTable(t), [2]);
    total.removeAttribute(ROW_TITLE);
    labelTable(asTable(t), [2]);
    expect(total.cells[0].getAttribute("data-phone-role")).toBe("title");
  });

  it("a blank field is marked data-phone-blank (the card hides it); a value, a 0 or a control is not, nor the title", () => {
    const t = new FakeTable(new Section([row("Brand", "Jul", "Aug", "Edit", "Note")]), [
      new Section([tableRow("", "0", " ", { t: "", control: true }, { t: "None", sr: ["None"] })]),
    ]);
    labelTable(asTable(t), "all");
    const cells = t.tBodies[0].rows[0].cells.slice(0, 5);
    expect(cells.map((c) => c.hasAttribute("data-phone-blank"))).toEqual([false, false, true, false, true]);
    // filled in later: shown again
    cells[2].textContent = "5";
    labelTable(asTable(t), "all");
    expect(cells[2].hasAttribute("data-phone-blank")).toBe(false);
  });

  it("text kept off screen by the hidden class or attribute is blank too: no label over it, left out of the card", () => {
    // 5.3's totals row: each text column holds the label in a `hidden [.bs-label-N_&]:inline` span; only the SL's shows.
    const LABEL = "Column totals (as in the sheet)";
    const t = new FakeTable(new Section([row("SL", "Vendor", "Brand", "Note", "PO amount")]), [
      new Section([tableRow(
        { t: LABEL, unseen: [{ t: LABEL, by: ".hidden" }] },
        { t: LABEL, unseen: [{ t: LABEL, by: ".hidden" }] },
        { t: "Draft", unseen: [{ t: "Draft", by: "[hidden]" }] },
        { t: "Paid Draft", unseen: [{ t: "Draft", by: ".hidden" }] },
        "3,650",
      )]),
    ]);
    labelTable(asTable(t), [1, 2, 4]);
    const cells = t.tBodies[0].rows[0].cells.slice(0, 5);
    expect(cells.map((c) => c.getAttribute("data-label"))).toEqual([null, null, null, "Note", "PO amount"]);
    expect(cells.map((c) => c.hasAttribute("data-phone-blank"))).toEqual([false, true, true, false, false]);
  });

  it("an off-screen part inside another counts once, so the text that shows still labels its field", () => {
    // "Paid" shows; "(BDT)" is hidden and holds an sr-only "taka": 4 + 5 + 4 characters, 4 on screen.
    const t = new FakeTable(new Section([row("Brand", "Status")]), [
      new Section([tableRow("Lux", { t: "Paid(BDT)taka", unseen: [{ t: "(BDT)taka", by: ".hidden" }, { t: "taka", by: ".sr-only", in: 0 }] })]),
    ]);
    labelTable(asTable(t), "all");
    const status = t.tBodies[0].rows[0].cells[1];
    expect(status.getAttribute("data-label")).toBe("Status");
    expect(status.hasAttribute("data-phone-blank")).toBe(false);
  });

  it("a row whose more fields are all blank gets no Show all (data-phone-more); one more value brings it back", () => {
    const t = new FakeTable(new Section([row("Brand", "Jul", "Aug", "Sep", "FYTD")]), [new Section([tableRow("Lux", "", "", "", "4")])]);
    labelTable(asTable(t), [4]);
    const lux = t.tBodies[0].rows[0];
    expect(lux.cells[1].getAttribute("data-phone-role"), "still a more field").toBe("more");
    expect(lux.hasAttribute("data-phone-more")).toBe(false);
    lux.cells[2].textContent = "2";
    labelTable(asTable(t), [4]);
    expect(lux.getAttribute("data-phone-more")).toBe("true");
  });

  it("a row whose more fields are all hidden by the Columns menu gets no Show all; one ticked back brings it back", () => {
    const t = new FakeTable(new Section([row("Brand", "Spend", "Content", "CTR")]), [new Section([tableRow("Lux", "4", "Reel", "1%")])]);
    const lux = t.tBodies[0].rows[0];
    labelTable(asTable(t), [1]);
    expect(lux.getAttribute("data-phone-more"), "positive control: both show").toBe("true");
    lux.cells[2].setAttribute("data-col-hidden", "");
    lux.cells[3].setAttribute("data-col-hidden", "");
    labelTable(asTable(t), [1]);
    expect(lux.hasAttribute("data-phone-more")).toBe(false);
    lux.cells[3].removeAttribute("data-col-hidden");
    labelTable(asTable(t), [1]);
    expect(lux.getAttribute("data-phone-more")).toBe("true");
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

  it("passes the title column on to the labels", () => {
    const t = new FakeTable(new Section([row("SL", "Vendor", "PO")]), [new Section([tableRow("1", "Lux Ltd", "10")])]);
    watchPhoneTable(asTable(t), [2], { media: media(true), observe: observer().observe }, 1);
    expect(t.tBodies[0].rows[0].cells.slice(0, 3).map((c) => c.getAttribute("data-phone-role"))).toEqual(["more", "title", "key"]);
  });

  it("with no matchMedia (server, old browser): does nothing", () => {
    const t = simple();
    const stop = watchPhoneTable(asTable(t), keys, { media: null, observe: observer().observe });
    expect(t.hasAttribute("data-phone-table")).toBe(false);
    stop();
  });
});

describe("changesRows", () => {
  // A node: an element answers closest(); a text node has none, so its parent element is asked.
  const el = (inMore: boolean) => ({ closest: (sel: string) => (sel === '[data-slot="phone-more"]' && inMore ? {} : null) });
  const text = (inMore: boolean) => ({ parentElement: el(inMore) });

  it("a Show all tap's own records (its words' text, its label's children) are not a row change", () => {
    expect(changesRows([{ target: text(true) }])).toBe(false);
    expect(changesRows([{ target: el(true) }, { target: text(true) }])).toBe(false);
  });
  it("any record outside a Show all cell is a row change: a cell's text, a row added, a row's own keys", () => {
    expect(changesRows([{ target: text(false) }])).toBe(true);
    expect(changesRows([{ target: el(true) }, { target: el(false) }])).toBe(true);
    // A row gaining its Show all cell (5.3's lines on a phone): the record's target is the row, outside the cell.
    expect(changesRows([{ target: el(false) }])).toBe(true);
  });
  it("a text node with no parent, or no records, counts as a change only when there is a record", () => {
    expect(changesRows([{ target: { parentElement: null } }])).toBe(true);
    expect(changesRows([])).toBe(false);
  });
});

// A big table's Columns menu shrinks a spanning cell over hidden columns and keeps its own span in data-col-span
// (table-columns-menu.tsx): roles still follow the full grid, so later cells keep their own column.
describe("a cell shrunk by the Columns menu", () => {
  it("still counts its own span", () => {
    const r = row({ t: "Total", colSpan: 2 }, "B", "C", "D", "E", "F");
    r.cells[0].colSpan = 1;
    r.cells[0].setAttribute("data-col-span", "2");
    expect(cellRoles(asRow(r), [2, 3])).toEqual(["title", "key", "key", "more", "more", "more"]);
  });
});
