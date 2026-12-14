import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { AtlLine, SetupCounts } from "./atl-batch";
import { AtlSetup, publishOpen, setupLine, setupPills } from "./atl-setup";

const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
const COUNTS: SetupCounts = { categories: 3, newBusinesses: 1, needBusiness: 1, brands: 12, ours: 3, competitors: 9 };
const CATS = [{ name: "Lux Soap", guessed: true }, { name: "Tea", guessed: false }, { name: "Rice", guessed: true }];
const noop = () => {};
type Over = Partial<{ firstUpload: boolean; categoriesDone: boolean; brandsDone: boolean; readyCount: number; busy: boolean; publishing: boolean;
  others: AtlLine[]; refused: { index: number; name: string; reason: string }[] }>;
const render = (over: Over = {}) =>
  renderToStaticMarkup(<AtlSetup counts={COUNTS} firstUpload={over.firstUpload ?? false} categories={CATS}
    categoriesDone={over.categoriesDone ?? false} brandsDone={over.brandsDone ?? false} readyCount={over.readyCount ?? 4}
    busy={over.busy ?? false} publishing={over.publishing ?? false} others={over.others ?? []} refused={over.refused}
    onCategories={noop} onBrands={noop} onPublish={noop} onCancel={noop} onSort={noop} onRemove={noop} />);
const other = (index: number, category: string, status: AtlLine["status"], over: Partial<AtlLine> = {}): AtlLine =>
  ({ index, category, status, rows: 10, month: null, newNames: 0, reason: null, note: null, ...over });
/** The markup of the button whose text is exactly `label`. */
const button = (html: string, label: string) => (html.match(/<button[^>]*>[\s\S]*?<\/button>/g) ?? []).find((b) => text(b) === label) ?? "";

describe("setup line and pills", () => {
  it("the first upload says the list is empty; later uploads count the new categories", () => {
    expect(setupLine(true, 13)).toBe("This is your first ATL upload, so nothing is on your list yet. Set it up once. Next month this is skipped.");
    expect(setupLine(false, 2)).toBe("2 new TV categories. Set them up once.");
    expect(setupLine(false, 1)).toBe("1 new TV category. Set it up once.");
  });

  it("pills: only the counts above zero, with singular forms", () => {
    expect(setupPills(COUNTS).map((p) => p.text)).toEqual(["3 new TV categories", "1 new business", "1 needs a business", "12 new brands"]);
    expect(setupPills({ ...COUNTS, categories: 1, newBusinesses: 0, needBusiness: 2, brands: 0 }).map((p) => p.text))
      .toEqual(["1 new TV category", "2 need a business"]);
  });

  it("Publish opens only when both steps are done and a file is ready", () => {
    expect(publishOpen(false, false, 3)).toBe(false);
    expect(publishOpen(true, false, 3)).toBe(false);
    expect(publishOpen(false, true, 3)).toBe(false);
    expect(publishOpen(true, true, 0)).toBe(false);
    expect(publishOpen(true, true, 3)).toBe(true);
  });
});

describe("AtlSetup", () => {
  it("shows the line, the pills, the three steps, the foot and Cancel", () => {
    const html = render();
    const t = text(html);
    expect(t).toContain("3 new TV categories. Set them up once.");
    expect(t).toContain("1 needs a business");
    expect(t).toContain("TV categories and their business");
    expect(t).toContain("Check categories");
    expect(t).toContain("Our brands come from the categories. The rest are competitors. Add them all in one click.");
    expect(t).toContain("Check brands");
    expect(t).toContain("Opens when the two above are done.");
    expect(t).toContain("Nothing goes live until you press Publish.");
    expect(button(html, "Cancel")).not.toBe("");
    expect(html).not.toMatch(/[—–]/);
  });

  it("the first upload line", () => {
    expect(text(render({ firstUpload: true }))).toContain("This is your first ATL upload, so nothing is on your list yet.");
  });

  it("step 1 chips are green when the business was guessed and red when it needs one", () => {
    const html = render();
    const chip = (name: string) => (html.match(/<li[^>]*data-testid="setup-category"[^>]*>[\s\S]*?<\/li>/g) ?? []).find((c) => c.includes(`>${name}<`)) ?? "";
    expect(chip("Lux Soap")).toContain("bg-success");
    expect(chip("Tea")).toContain("bg-danger");
    expect(text(chip("Tea"))).toContain("needs a business");
  });

  it("Publish is disabled until both steps are done, then says Publish N", () => {
    expect(button(render(), "Publish 4")).toMatch(/disabled=""/);
    expect(button(render({ categoriesDone: true }), "Publish 4")).toMatch(/disabled=""/);
    const open = render({ categoriesDone: true, brandsDone: true });
    expect(button(open, "Publish 4")).not.toMatch(/disabled=""/);
    expect(text(open)).not.toContain("Opens when the two above are done.");
  });

  it("Check brands waits for the categories; busy disables every step button", () => {
    expect(button(render(), "Check brands")).toMatch(/disabled=""/);
    expect(button(render({ categoriesDone: true }), "Check brands")).not.toMatch(/disabled=""/);
    const busy = render({ categoriesDone: true, brandsDone: true, busy: true });
    expect(button(busy, "Check categories")).toMatch(/disabled=""/);
    expect(button(busy, "Check brands")).toMatch(/disabled=""/);
    expect(button(busy, "Publish 4")).toMatch(/disabled=""/);
  });

  it("a done step says so in words, not only colour; publishing shows Publishing…", () => {
    expect(text(render({ categoriesDone: true }))).toContain("Done");
    expect(text(render({ categoriesDone: true, brandsDone: true, busy: true, publishing: true }))).toContain("Publishing…");
  });

  it("other files that are not ready show under Other files with Sort it or Remove, above the foot", () => {
    const html = render({ others: [other(1, "Diaper", "needs", { newNames: 2 }), other(2, "Rice", "blocked", { reason: "Bad sheet." })] });
    const t = text(html);
    expect(t).toContain("Other files");
    expect(t).toContain("Diaper Needs you");
    expect(t).toContain("2 new brands to check");
    expect(button(html, "Sort it")).toContain('aria-label="Sort it, Diaper"');
    expect(t).toContain("Rice Can't publish");
    expect(t).toContain("Bad sheet.");
    expect(button(html, "Remove")).toContain('aria-label="Remove Rice"');
    expect(t.indexOf("Other files")).toBeLessThan(t.indexOf("Nothing goes live until you press Publish."));
    expect(t.indexOf("Other files")).toBeGreaterThan(t.indexOf("Opens when the two above are done."));
  });

  it("no Other files heading when every other file is ready", () => {
    expect(text(render())).not.toContain("Other files");
  });

  it("a category the server did not take says why in step 1, and its chip is red", () => {
    const html = render({ refused: [{ index: 0, name: "Lux Soap", reason: "This category was not taken. Check its business." }] });
    expect(text(html)).toContain("Lux Soap: This category was not taken. Check its business.");
    const chip = (html.match(/<li[^>]*data-testid="setup-category"[^>]*>[\s\S]*?<\/li>/g) ?? []).find((c) => c.includes(">Lux Soap<")) ?? "";
    expect(chip).toContain("bg-danger");
  });
});
