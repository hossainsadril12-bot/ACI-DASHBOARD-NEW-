import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { SetupRow } from "./atl-batch";
import { AtlCategoriesTable, TickedBar, addOwn, canConfirm, putUnder, removeOwn, toConfirm, tooManyOwn } from "./atl-categories-table";
import { NEW_BUSINESS } from "./logic";

const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
const BIZ = [{ slug: "toiletries", name: "Toiletries" }, { slug: "food", name: "Food" }];
const none = { value: "", newName: "" };
const LUX: SetupRow = { index: 0, name: "Lux Soap", business: { value: "toiletries", newName: "" }, ownBrands: ["Lux"], fileBrands: ["Lux", "Lifebuoy", "Dettol"], competitors: 2 };
const TEA: SetupRow = { index: 3, name: "Tea", business: none, ownBrands: [], fileBrands: ["Ispahani", "Seylon"], competitors: 2 };
const render = (rows: SetupRow[], over: { busy?: boolean; refused?: { index: number; name: string; reason: string }[] } = {}) =>
  renderToStaticMarkup(<AtlCategoriesTable rows={rows} businesses={BIZ} busy={over.busy ?? false} refused={over.refused} onBack={() => {}} onConfirm={() => {}} />);
const button = (html: string, label: string) => (html.match(/<button[^>]*>[\s\S]*?<\/button>/g) ?? []).find((b) => text(b) === label) ?? "";
const row = (html: string, name: string) => (html.match(/<li[^>]*data-testid="category-row"[^>]*>[\s\S]*?<\/li>/g) ?? []).find((r) => r.includes(`>${name}<`)) ?? "";

describe("categories table rules", () => {
  it("Confirm needs a business and at least one own brand on every row", () => {
    expect(canConfirm([LUX])).toBe(true);
    expect(canConfirm([LUX, TEA])).toBe(false);
    expect(canConfirm([LUX, { ...TEA, business: { value: "food", newName: "" } }])).toBe(false); // no own brand yet
    expect(canConfirm([LUX, { ...TEA, business: { value: "food", newName: "" }, ownBrands: ["Ispahani"] }])).toBe(true);
    expect(canConfirm([{ ...LUX, business: { value: NEW_BUSINESS, newName: " " } }])).toBe(false);
    expect(canConfirm([{ ...LUX, business: { value: NEW_BUSINESS, newName: "Soaps" } }])).toBe(true);
    expect(canConfirm([])).toBe(false);
  });

  it("Put them under sets the business of the ticked rows only", () => {
    const rows = [LUX, TEA, { ...TEA, index: 5, name: "Rice" }];
    const out = putUnder(rows, [3, 5], { value: "food", newName: "" });
    expect(out.map((r) => r.business.value)).toEqual(["toiletries", "food", "food"]);
    const typed = putUnder(rows, [0], { value: NEW_BUSINESS, newName: "Soaps" });
    expect(typed[0].business).toEqual({ value: NEW_BUSINESS, newName: "Soaps" });
    expect(typed[1]).toBe(rows[1]);
  });

  it("adding and removing an own brand keeps the file's order and the competitor count", () => {
    const added = addOwn(LUX, "Dettol");
    expect(added.ownBrands).toEqual(["Lux", "Dettol"]);
    expect(added.competitors).toBe(1);
    expect(addOwn(added, "Dettol")).toBe(added);
    const removed = removeOwn(added, "Lux");
    expect(removed.ownBrands).toEqual(["Dettol"]);
    expect(removed.competitors).toBe(2);
  });

  it("Confirm hands back each row's index, business and own brands", () => {
    expect(toConfirm([LUX])).toEqual([{ index: 0, business: LUX.business, ownBrands: ["Lux"] }]);
  });
});

describe("AtlCategoriesTable", () => {
  it("shows the title, the line, the foot, Back and Confirm N categories", () => {
    const html = render([LUX, TEA]);
    const t = text(html);
    expect(t).toContain("TV categories");
    expect(t).toContain("Check the guesses. Change any business or brand by clicking it.");
    expect(t).toContain("Businesses you type here are added to Businesses & Brands.");
    expect(button(html, "Back")).not.toBe("");
    expect(button(html, "Confirm 2 categories")).not.toBe("");
    expect(html).not.toMatch(/[—–]/);
  });

  it("a row without a business says Pick a business in red and Confirm is disabled", () => {
    const html = render([LUX, TEA]);
    expect(text(row(html, "Tea"))).toContain("Pick a business");
    expect(row(html, "Tea")).toMatch(/aria-label="Business for Tea"[^>]*data-placeholder:text-danger-foreground[^>]*><span[^>]*>Pick a business</);
    expect(row(html, "Lux Soap")).not.toContain("Pick a business");
    expect(button(html, "Confirm 2 categories")).toMatch(/disabled=""/);
    expect(button(render([LUX]), "Confirm 1 category")).not.toMatch(/disabled=""/);
  });

  it("each row: a tick box and a business select labelled with the category, own brand chips, + add and the competitor count", () => {
    const html = render([LUX]);
    const r = row(html, "Lux Soap");
    expect(r).toMatch(/type="checkbox"[^>]*aria-label="Tick Lux Soap"|aria-label="Tick Lux Soap"[^>]*type="checkbox"/);
    expect(r).toContain('aria-label="Business for Lux Soap"');
    expect(r).toContain('aria-label="Remove Lux from Lux Soap"');
    expect(r).toContain('aria-label="Add one of our brands to Lux Soap"');
    expect(text(r)).toContain("+ 2 competitors");
    expect(text(row(render([{ ...LUX, competitors: 1 }]), "Lux Soap"))).toContain("+ 1 competitor");
  });

  it("rows stack as cards on a phone and line up as a table from 768px", () => {
    const html = render([LUX]);
    expect(row(html, "Lux Soap")).toMatch(/class="[^"]*flex-col[^"]*md:grid/);
  });
});

describe("ticked bar", () => {
  it("says how many are ticked, Put them under with a select, and New business", () => {
    const html = renderToStaticMarkup(<TickedBar count={2} businesses={BIZ} onPut={() => {}} />);
    const t = text(html);
    expect(t).toContain("2 ticked");
    expect(t).toContain("Put them under");
    expect(html).toContain('aria-label="Put the ticked categories under"');
    expect(button(html, "New business")).not.toBe("");
  });
});

describe("categories table review fixes", () => {
  const many = Array.from({ length: 51 }, (_, i) => `B${i}`);
  it("our brands past 50 say so under Confirm, which stays disabled", () => {
    expect(tooManyOwn([LUX])).toBe(false);
    expect(tooManyOwn([LUX, { ...LUX, index: 1, ownBrands: many, fileBrands: many }])).toBe(true);
    const html = render([{ ...LUX, ownBrands: many, fileBrands: many }]);
    expect(text(html)).toContain("Our brands can be at most 50.");
    expect(button(html, "Confirm 1 category")).toMatch(/disabled=""/);
    expect(text(render([LUX]))).not.toContain("at most 50");
  });

  it("Confirm is disabled while the files are read", () => {
    expect(button(render([LUX], { busy: true }), "Confirm 1 category")).toMatch(/disabled=""/);
  });

  it("an own brand's remove button is 44px on a phone", () => {
    expect(row(render([LUX]), "Lux Soap")).toMatch(/aria-label="Remove Lux from Lux Soap"[^>]*class="[^"]*max-md:size-11/);
  });

  it("a row the server did not take shows the reason", () => {
    const html = render([LUX, TEA], { refused: [{ index: 0, name: "Lux Soap", reason: "This category was not taken. Check its business." }] });
    expect(text(row(html, "Lux Soap"))).toContain("This category was not taken. Check its business.");
    expect(text(row(html, "Tea"))).not.toContain("not taken");
  });
});
