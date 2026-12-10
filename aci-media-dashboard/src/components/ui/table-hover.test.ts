import { describe, expect, it } from "vitest";
import { glidesOnRow, ignoresPointer, rowBoxIn, type RowFacts } from "./table-hover";

const body: RowFacts = { inBody: true, emptyBody: false, hidden: false, totalRow: false };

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
