import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { NewCompetitors } from "./new-competitors";

const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
const ROWS = [
  { index: 0, category: "Savlon Soap", ownBrands: ["Savlon Soap"], names: ["Lux", "Lifebuoy", "Dettol", "Dove", "Pears"] },
  { index: 1, category: "Septex", ownBrands: ["Septex"], names: ["Hexisol"] },
];
const render = (offered: number, adding: number, rows = ROWS) =>
  renderToStaticMarkup(<NewCompetitors rows={rows} offered={offered} adding={adding} disabled={false} onAddAll={vi.fn()} onUndo={vi.fn()} />);

// The "New competitors, by TV category" section at the top of Check before publishing.
describe("NewCompetitors", () => {
  it("shows one row per TV category: its name, our brand, the first 3 names, +N more, and one Add all button", () => {
    const html = render(6, 0);
    expect(text(html)).toBe("New competitors, by TV category Add all 6 Savlon Soap Savlon Soap Lux Lifebuoy Dettol +2 more Septex Septex Hexisol");
    expect(html.match(/data-slot="button"/g)).toHaveLength(2); // Add all and one +N more
    expect(html.match(/bg-success[^>]*>Savlon Soap</g)).toHaveLength(1); // our brand is the green pill, the category name is not
    expect(html.match(/bg-success/g)).toHaveLength(2);
    expect(html).not.toMatch(/—/);
  });
  it("after Add all, says how many Publish will add, with Undo", () => {
    expect(text(render(0, 6))).toContain("6 competitors will be added when you publish. Undo");
    expect(text(render(0, 6))).not.toContain("Add all");
  });
  it("shows nothing when no file has new competitors", () => {
    expect(render(0, 0, [])).toBe("");
  });
});
