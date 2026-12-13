import { describe, expect, it } from "vitest";
import { SPRING_LAYOUT } from "./animated-sidebar-utils/ease";
import { glidesOnRow, ignoresPointer, rowBoxIn, rowFacts, rowGlideAnimate, rowGlideTransition, type RowFacts } from "./table-hover";

const body: RowFacts = { inBody: true, emptyBody: false, hidden: false, totalRow: false, noGlide: false };

describe("which rows the table highlight glides to", () => {
  it("a shown body row gets it (positive control)", () => {
    expect(glidesOnRow(body)).toBe(true);
  });
  it("a row hidden by the table search never gets it", () => {
    expect(glidesOnRow({ ...body, hidden: true })).toBe(false);
  });
  it("the \"No rows match\" row never gets it", () => {
    expect(glidesOnRow({ ...body, emptyBody: true })).toBe(false);
  });
  it("a total row keeps its own solid look", () => {
    expect(glidesOnRow({ ...body, totalRow: true })).toBe(false);
  });
  it("a header or footer row is not a body row", () => {
    expect(glidesOnRow({ ...body, inBody: false })).toBe(false);
  });
  it("a row opted out (data-no-glide: a row that cannot be clicked, like 2.3's Not on map) never gets it", () => {
    expect(glidesOnRow({ ...body, noGlide: true })).toBe(false);
  });
});

describe("the facts read from a row", () => {
  type Fake = { tagName?: string; parentElement: Fake | null; hidden?: boolean; dataset?: Record<string, string>; attrs?: string[] };
  const as = (f: Fake) => ({ hidden: false, ...f, hasAttribute: (n: string) => (f.attrs ?? []).includes(n) }) as unknown as HTMLTableRowElement;
  const table = { tagName: "TABLE", parentElement: null } as Fake;
  const tbody: Fake = { tagName: "TBODY", parentElement: table, dataset: {} };
  const facts = (row: Fake) => rowFacts(as(row), table as unknown as HTMLTableElement);

  it("a plain body row: every fact false but inBody (positive control: it glides)", () => {
    const f = facts({ parentElement: tbody });
    expect(f).toEqual({ inBody: true, emptyBody: false, hidden: false, totalRow: false, noGlide: false });
    expect(glidesOnRow(f)).toBe(true);
  });
  it("reads data-total-row and data-no-glide from the row", () => {
    expect(facts({ parentElement: tbody, attrs: ["data-total-row"] }).totalRow).toBe(true);
    const still = facts({ parentElement: tbody, attrs: ["data-no-glide"] });
    expect(still.noGlide).toBe(true);
    expect(glidesOnRow(still)).toBe(false);
  });
  it("reads the search's hidden rows, its No rows match body, and rows outside the table's own tbody", () => {
    expect(facts({ parentElement: tbody, hidden: true }).hidden).toBe(true);
    expect(facts({ parentElement: { tagName: "TBODY", parentElement: table, dataset: { slot: "table-search-empty" } } }).emptyBody).toBe(true);
    expect(facts({ parentElement: { tagName: "TFOOT", parentElement: table, dataset: {} } }).inBody).toBe(false);
    expect(facts({ parentElement: { tagName: "TBODY", parentElement: { tagName: "TABLE", parentElement: null }, dataset: {} } }).inBody).toBe(false);
  });
});

describe("where the highlight sits in the scroll box", () => {
  const box = { top: 100, left: 50, width: 400, height: 300 };
  it("is the row's place relative to the box, with the row's full width", () => {
    const row = { top: 140, left: 50, width: 400, height: 41 };
    expect(rowBoxIn(row, box, { top: 0, left: 0 }, { top: 0, left: 0 })).toEqual({ top: 40, left: 0, height: 41, width: 400 });
  });
  it("adds the scroll offsets, so it scrolls with the rows, and drops the box's border", () => {
    const row = { top: 140, left: -69, width: 900, height: 41 }; // box at 50, border 1, scrolled 120: 51 - 120
    expect(rowBoxIn(row, box, { top: 200, left: 120 }, { top: 1, left: 1 })).toEqual({ top: 239, left: 0, height: 41, width: 900 });
  });
});

describe("pointers", () => {
  it("a touch does not light rows up (hover is for a mouse or pen)", () => {
    expect(ignoresPointer("touch")).toBe(true);
    expect(ignoresPointer("mouse")).toBe(false);
    expect(ignoresPointer("pen")).toBe(false);
  });
});

describe("row highlight motion", () => {
  it("moves by transform: x and y, never top or left", () => {
    expect(rowGlideAnimate({ top: 40, left: 0, height: 36 })).toEqual({ opacity: 1, x: 0, y: 40, height: 36 });
  });
  it("fades out when no row is highlighted", () => {
    expect(rowGlideAnimate(null)).toEqual({ opacity: 0 });
  });
  it("glides between rows on the layout spring (mass 0.8), height with it", () => {
    const t = rowGlideTransition(false, false);
    expect(t.x).toEqual(SPRING_LAYOUT);
    expect(t.y).toEqual(SPRING_LAYOUT);
    expect(t.height).toEqual(SPRING_LAYOUT);
    expect(t.opacity).toEqual({ duration: 0.15, ease: "easeOut" });
  });
  it("is placed at once when it appears, and fades in", () => {
    const t = rowGlideTransition(false, true);
    expect(t.x).toEqual({ duration: 0 });
    expect(t.y).toEqual({ duration: 0 });
    expect(t.height).toEqual({ duration: 0 });
    expect(t.opacity).toEqual({ duration: 0.15, ease: "easeOut" });
  });
  it("is instant with reduced motion", () => {
    for (const appear of [true, false]) {
      expect(rowGlideTransition(true, appear)).toEqual({ x: { duration: 0 }, y: { duration: 0 }, height: { duration: 0 }, opacity: { duration: 0 } });
    }
  });
});
