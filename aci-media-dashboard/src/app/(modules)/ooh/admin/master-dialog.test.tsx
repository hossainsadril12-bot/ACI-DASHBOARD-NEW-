import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { MasterPreview } from "@/server/ooh-sites";
import { renderSpied } from "@/lib/test-support/form-select-spy";
import { FIX_LINE } from "@/lib/ingest/issues";
import { MasterDropZone, MasterPreviewView, masterSummary, updateLabel, updatedMessage, visibleWarnings } from "./master-dialog";

vi.mock("@/components/ui/form-select", async () => (await import("@/lib/test-support/form-select-spy")).spyModule());
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

// The Upload master sheet preview: what publishing would change, the reader's warnings (8 at most, then a count), and the
// brands not on the Brands list. A fixed preview object, as the preview route returns it.

const WARNINGS = Array.from({ length: 10 }, (_, i) => `Row ${i + 2}: no start date.`);
const PREVIEW: MasterPreview = {
  fileName: "ACI_CB_Media_Billboard_Master_Sheet.xlsx", rows: 12, updated: 5, added: 7, kept: 3, warnings: WARNINGS,
  unknownBrands: ["Mojo", "Fit Biscuits"], baseVersionId: 4,
};
const BUSINESSES = [{ slug: "salt", name: "Salt" }, { slug: "snacks", name: "Snacks & Beverages" }];
const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&#x27;/g, "'").replace(/\s+/g, " ").trim();
const render = (picks: { name: string; businessSlug: string }[] = []) =>
  renderToStaticMarkup(<MasterPreviewView preview={PREVIEW} businesses={BUSINESSES} picks={picks} onPicks={() => {}} disabled={false} />);

describe("master sheet preview", () => {
  it("says what the sheet changes, in the exact words", () => {
    expect(masterSummary(PREVIEW)).toBe("12 billboard rows read. 5 update existing sites, 7 are new. 3 sites already in the dashboard are not in this sheet and will be kept.");
    expect(text(render())).toContain(masterSummary(PREVIEW));
  });

  it("says one row and one kept site in the singular", () => {
    expect(masterSummary({ rows: 1, updated: 1, added: 0, kept: 1 })).toBe("1 billboard row read. 1 updates an existing site, 0 are new. 1 site already in the dashboard is not in this sheet and will be kept.");
  });

  it("leaves out the kept sentence when no site is kept", () => {
    expect(masterSummary({ rows: 40, updated: 0, added: 40, kept: 0 })).toBe("40 billboard rows read. 0 update existing sites, 40 are new.");
  });

  it("names each Add it by its visible words and the brand", () => {
    const html = render();
    expect(html).toMatch(/<button[^>]*aria-label="Add it: Mojo to the Brands list"[^>]*>Add it<\/button>/);
    expect(html).toMatch(/<button[^>]*aria-label="Add it: Fit Biscuits to the Brands list"[^>]*>Add it<\/button>/);
  });

  it("the drop zone shows a focus ring, in both themes, when its hidden file input has focus", () => {
    const zone = renderToStaticMarkup(<MasterDropZone file={null} busy={false} onChoose={() => {}} />);
    const cls = zone.match(/<label[^>]*class="([^"]*)"/)![1].split(/\s+/);
    expect(cls).toEqual(expect.arrayContaining(["focus-within:ring-3", "focus-within:ring-ring/50", "focus-within:border-primary"]));
    expect(cls.some((c) => c.startsWith("dark:focus-within:"))).toBe(true);
    expect(zone).toMatch(/<input[^>]*type="file"[^>]*aria-label="Choose the master sheet"/);
  });

  it("lists the first 8 warnings, then how many more", () => {
    const html = render();
    for (const w of WARNINGS.slice(0, 8)) expect(text(html)).toContain(w);
    expect(text(html)).not.toContain(WARNINGS[8]);
    expect(text(html)).toContain("…and 2 more");
  });

  it("keeps the fix line in view when the list is cut, and Show all gives the rest", () => {
    const all = [...WARNINGS, "Row 20, Cost: 'x' is not a number, left empty.", FIX_LINE.ooh];
    expect(visibleWarnings(all, false)).toEqual({ shown: [...WARNINGS.slice(0, 8), FIX_LINE.ooh], more: 3 });
    expect(visibleWarnings(all, true)).toEqual({ shown: all, more: 0 });
    expect(visibleWarnings(WARNINGS.slice(0, 3), false)).toEqual({ shown: WARNINGS.slice(0, 3), more: 0 });
    const html = renderToStaticMarkup(<MasterPreviewView preview={{ ...PREVIEW, warnings: all }} businesses={BUSINESSES} picks={[]} onPicks={() => {}} disabled={false} />);
    expect(text(html)).toContain(FIX_LINE.ooh);
    expect(text(html)).toContain("…and 3 more");
    expect(html).toMatch(/<button[^>]*>Show all 12<\/button>/);
  });

  it("lists the brands not on the list, each with Add it", () => {
    const t = text(render());
    expect(t).toContain("Not on your list");
    expect(t).toMatch(/Mojo.*Add it.*Fit Biscuits.*Add it/);
  });

  it("with no businesses yet, Add it is off and the list says where to add one", () => {
    const html = renderToStaticMarkup(<MasterPreviewView preview={PREVIEW} businesses={[]} picks={[]} onPicks={() => {}} disabled={false} />);
    expect(text(html)).toContain("No businesses yet. Add one on Businesses & Brands to use Add it.");
    expect(html).toMatch(/<a[^>]*href="\/businesses"/);
    expect(html.match(/<button[^>]*disabled=""[^>]*>Add it<\/button>/g)).toHaveLength(2);
    expect(text(render())).not.toContain("No businesses yet");
  });

  it("a brand being added shows its business select with the pick", () => {
    const r = renderSpied(() => render([{ name: "Mojo", businessSlug: "snacks" }]));
    expect(r.props("Business for Mojo").value).toBe("snacks");
    expect(r.options("Business for Mojo")).toContainEqual(["snacks", "Snacks & Beverages"]);
  });

  it("names the button and the success line by the rows read", () => {
    expect(updateLabel(12)).toBe("Update 12 sites");
    expect(updatedMessage(12)).toBe("12 billboard sites updated from the master sheet.");
    expect(updateLabel(1)).toBe("Update 1 site");
  });
});
