import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { NewCompetitors } from "./new-competitors";

const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
const ROWS = [
  { index: 0, category: "Savlon Soap", ownBrands: ["Savlon Soap"], names: ["Lux", "Lifebuoy", "Dettol", "Dove", "Pears"] },
  { index: 1, category: "Septex", ownBrands: ["Septex"], names: ["Hexisol"] },
];
const render = (offered: number, adding: number, rows = ROWS, odd = 0) =>
  renderToStaticMarkup(<NewCompetitors rows={rows} offered={offered} odd={odd} adding={adding} disabled={false} onAddAll={vi.fn()} onUndo={vi.fn()} />);

// The "New competitors, by TV category" section at the top of Check before publishing.
describe("NewCompetitors", () => {
  it("shows one row per TV category: its name, our brand, the first 3 names, +N more, and one Add all button", () => {
    const html = render(6, 0);
    expect(text(html)).toBe("New competitors, by TV category Add all 6 Savlon Soap Our brand: Savlon Soap Lux Lifebuoy Dettol +2 more Septex Our brand: Septex Hexisol");
    expect(html.match(/data-slot="button"/g)).toHaveLength(2); // Add all and one +N more
    expect(html.match(/bg-success[^>]*><span class="sr-only">Our brand: <\/span>Savlon Soap</g)).toHaveLength(1); // our brand is the green pill, the category name is not
    expect(html.match(/bg-success/g)).toHaveLength(2);
    expect(html).not.toMatch(/—/);
  });
  it("our brand's pill says so to a screen reader, and its title is the full name", () => {
    const long = "ACI Pure Mixed Spice - Biriyani Masala";
    const html = render(1, 0, [{ index: 0, category: "Spices", ownBrands: [long], names: ["Radhuni"] }]);
    expect(html).toContain(`title="${long}"`);
    expect(html).toContain('<span class="sr-only">Our brand: </span>');
    expect(html).not.toContain('title="Our brand"');
  });
  it("+N more names its count and its TV category", () => {
    expect(render(6, 0)).toMatch(/aria-label="Show 2 more for Savlon Soap"[^>]*>\+2 more</);
  });
  it("after Add all, says how many Publish will add (announced as a status), with Undo", () => {
    expect(text(render(0, 6))).toContain("6 competitors will be added when you publish. Undo");
    expect(text(render(0, 6))).not.toContain("Add all");
    expect(render(0, 6)).toMatch(/<p role="status"[^>]*>6 competitors will be added when you publish\.<\/p>/);
  });
  it("shows nothing when no file has new competitors", () => {
    expect(render(0, 0, [])).toBe("");
  });
  it("an odd name gets an orange badge with its reason, and the line says it was left out", () => {
    const html = render(1, 0, [{ index: 0, category: "Soap", ownBrands: [], names: ["Lux", "Sav1on"] }], 1);
    expect(text(html)).toContain("Add all 1");
    expect(text(html)).toContain("1 name looks odd and was left out of Add all.");
    expect(html).toMatch(/title="Looks odd: a number inside a word"/);
    expect(html).toContain('<span class="sr-only">, Looks odd: a number inside a word</span>');
    expect(html.match(/bg-warning/g)).toHaveLength(1);
  });
});
