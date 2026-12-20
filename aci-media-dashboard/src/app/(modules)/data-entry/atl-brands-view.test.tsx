import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { AtlBrandsView, BrandRow, splitRows, type BrandsRow } from "./atl-brands-view";

const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
const noop = () => {};
const LUX: BrandsRow = { category: "Lux Soap", ours: ["Lux"], names: ["Lifebuoy", "Dettol", "Savlon", "Sandalina", "Keya", "Meril", "Tibet"] };
const row = (n: number): BrandsRow => ({ category: `Cat ${n}`, ours: [`Own ${n}`], names: [`Rival ${n}`] });
const render = (over: Partial<{ odd: number; rows: BrandsRow[]; added: boolean; busy: boolean }> = {}) =>
  renderToStaticMarkup(<AtlBrandsView rows={over.rows ?? [LUX]} total={8} odd={over.odd ?? 0} ours={1} added={over.added ?? false} busy={over.busy ?? false}
    readyCount={3} onAddAll={noop} onUndo={noop} onBack={noop} />);
const button = (html: string, label: string) => (html.match(/<button[^>]*>[\s\S]*?<\/button>/g) ?? []).find((b) => text(b) === label) ?? "";

describe("brands view rows", () => {
  it("shows the first 6 TV categories, then the rest behind Show", () => {
    const rows = [1, 2, 3, 4, 5, 6, 7, 8].map(row);
    const { shown, hidden } = splitRows(rows, false);
    expect(shown.map((r) => r.category)).toEqual(["Cat 1", "Cat 2", "Cat 3", "Cat 4", "Cat 5", "Cat 6"]);
    expect(hidden.map((r) => r.category)).toEqual(["Cat 7", "Cat 8"]);
    expect(splitRows(rows, true)).toEqual({ shown: rows, hidden: [] });
    expect(splitRows(rows.slice(0, 6), false).hidden).toEqual([]);
  });
});

describe("AtlBrandsView", () => {
  it("shows the title, the line, the Add all box, the look-through line, Back and the Then line", () => {
    const html = render();
    const t = text(html);
    expect(t).toContain("8 new brands");
    expect(t).toContain("1 is ours. 7 are competitors, each shown under the TV category it was found in.");
    const many = text(renderToStaticMarkup(<AtlBrandsView rows={[LUX]} total={4} odd={0} ours={3} added={false} busy={false} readyCount={1} onAddAll={noop} onUndo={noop} onBack={noop} />));
    expect(many).toContain("3 are ours. 1 is a competitor, each shown under the TV category it was found in.");
    expect(t).toContain("Add all 8 to your list");
    expect(t).toContain("You can rename, hide or delete any brand later in Businesses & Brands.");
    expect(button(html, "Add all 8")).not.toBe("");
    expect(t).toContain("Or look through them first, category by category.");
    expect(button(html, "Back")).not.toBe("");
    expect(t).toContain("Then: 3 ready, Publish 3.");
    expect(html).not.toMatch(/[—–]/);
  });

  it("after Add all: Added. and Undo, no Add all button", () => {
    const html = render({ added: true });
    expect(text(html)).toContain("Added.");
    expect(button(html, "Undo")).not.toBe("");
    expect(button(html, "Add all 8")).toBe("");
  });

  it("busy disables Add all and Undo", () => {
    expect(button(render({ busy: true }), "Add all 8")).toMatch(/disabled=""/);
    expect(button(render({ busy: true, added: true }), "Undo")).toMatch(/disabled=""/);
  });

  it("a row: category, our brands in green, the first 3 competitors and +4 more", () => {
    const html = renderToStaticMarkup(<ul><BrandRow row={LUX} /></ul>);
    const t = text(html);
    expect(t).toContain("Lux Soap");
    expect(html).toMatch(/bg-success[^>]*>.*Lux</);
    expect(t).toContain("Lifebuoy");
    expect(t).toContain("Savlon");
    expect(t).not.toContain("Sandalina");
    expect(button(html, "+4 more")).toContain('aria-label="Show 4 more for Lux Soap"');
  });

  it("an expanded row shows every name and no +N more", () => {
    const html = renderToStaticMarkup(<ul><BrandRow row={LUX} startExpanded /></ul>);
    expect(text(html)).toContain("Tibet");
    expect(text(html)).not.toContain("more");
  });

  it("more than 6 TV categories: N more TV categories with their names and Show", () => {
    const html = render({ rows: [1, 2, 3, 4, 5, 6, 7, 8].map(row) });
    const t = text(html);
    expect(t).toContain("Cat 6");
    expect(t).not.toContain("Own 7");
    expect(t).toContain("2 more TV categories Cat 7, Cat 8");
    expect(button(html, "Show")).toContain('aria-label="Show 2 more TV categories"');
  });
  it("Add all leaves odd brands out: the count is total minus odd, with the left-out line", () => {
    const html = render({ odd: 1 });
    expect(button(html, "Add all 7")).not.toBe("");
    expect(text(html)).toContain("Add all 7 to your list");
    expect(text(html)).toContain("1 name looks odd and was left out of Add all.");
  });
  it("an odd name has an Add button that names it; a taken odd name has none and is no longer orange", () => {
    const r: BrandsRow = { category: "Soap", ours: [], names: ["Sav1on", "Dett@l"], taken: ["Dett@l"] };
    const html = renderToStaticMarkup(<BrandRow row={r} onAdd={noop} />);
    expect(button(html, "Add")).toContain('aria-label="Add Sav1on"');
    expect(html).not.toContain('aria-label="Add Dett@l"');
    expect(renderToStaticMarkup(<BrandRow row={r} />)).not.toContain("aria-label=\"Add ");
  });
  it("the left-out line counts the names Add all skips, not the Add all number", () => {
    const html = renderToStaticMarkup(<AtlBrandsView rows={[LUX]} total={8} odd={1} leftOut={3} ours={1} added={false} busy={false} readyCount={3}
      onAddAll={noop} onUndo={noop} onBack={noop} />);
    expect(text(html)).toContain("Add all 7 to your list");
    expect(text(html)).toContain("3 names look odd and were left out of Add all.");
  });
  it("an odd brand's badge is orange with its reason", () => {
    const html = renderToStaticMarkup(<BrandRow row={{ category: "Soap", ours: [], names: ["Sav1on"] }} />);
    expect(html).toContain('title="Looks odd: a number inside a word"');
    expect(html).toContain("bg-warning");
  });
});
