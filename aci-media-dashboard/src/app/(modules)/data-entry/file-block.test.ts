import { describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { FilePreview } from "@/server/ingest";
import { FileBlock, SkeletonBlock, type FileBlockProps } from "./file-block";
import { emptyDraft } from "./logic";
import { renderSpied } from "@/lib/test-support/form-select-spy";

vi.mock("@/components/ui/form-select", async () => (await import("@/lib/test-support/form-select-spy")).spyModule());

const preview = (over: Partial<FilePreview> = {}): FilePreview => ({
  index: 0, fileName: "digital.xlsx", sizeBytes: 10, sha256: "x",
  detection: { status: "sure", type: "digital" }, type: "digital",
  label: "Digital, Salt", summary: "3 platforms", datasetKey: "digital:salt",
  rowCount: 12, warnings: [], errors: [], canPublish: true, blockReason: null, status: "ready", latestMonth: null, atlListNames: [],
  business: { slug: "salt", name: "Salt" }, businessSource: "admin", needsBusiness: false,
  newBusinesses: [], newCategory: null, newBrands: [], knownBusinesses: [], knownBrands: [], newCompetitors: [], atlCategory: null, pendingChanges: [], ...over,
});
const render = (over: Partial<FileBlockProps> = {}) => renderToStaticMarkup(createElement(FileBlock, {
  name: "digital.xlsx", cardType: "digital", fixedBusiness: false, preview: preview(), draft: emptyDraft(),
  businesses: [{ slug: "salt", name: "Salt" }], disabled: false,
  onDraft: () => {}, onTyping: () => {}, onCommit: () => {}, onRemove: null, ...over,
}));

describe("FileBlock", () => {
  it("asks for the business on the Digital card for another business", () => {
    expect(render()).toContain('aria-label="Business for digital.xlsx"');
  });
  it("offers only pickBusinesses for the file's business when given", () => {
    const r = renderSpied(() => render({
      businesses: [{ slug: "salt", name: "Salt" }, { slug: "hygiene", name: "Hygiene" }], pickBusinesses: [{ slug: "salt", name: "Salt" }],
      preview: preview({ business: null, needsBusiness: true, canPublish: false }),
    }));
    const values = r.options("Business for digital.xlsx").map(([v]) => v);
    expect(values).toContain("salt");
    expect(values).not.toContain("hygiene");
  });
  it("still shows the business the server took from the brands, even one left out of pickBusinesses", () => {
    const r = renderSpied(() => render({
      businesses: [{ slug: "salt", name: "Salt" }, { slug: "hygiene", name: "Hygiene" }], pickBusinesses: [{ slug: "hygiene", name: "Hygiene" }],
      preview: preview({ businessSource: "brands" }),
    }));
    expect(r.options("Business for digital.xlsx")).toContainEqual(["salt", "Salt"]);
    expect(r.props("Business for digital.xlsx").value).toBe("salt");
  });
  it("never asks for the business on a business's own Digital card", () => {
    expect(render({ fixedBusiness: true })).not.toContain("Business for digital.xlsx");
  });
  it("asks for the business on a business's own card when the server reports needsBusiness", () => {
    const html = render({ fixedBusiness: true, preview: preview({ business: null, needsBusiness: true, canPublish: false, blockReason: "Pick the business." }) });
    expect(html).toContain('aria-label="Business for digital.xlsx"');
  });
  it("has no file type select: the card decides the type", () => {
    expect(render()).not.toContain("File type for");
    expect(render({ cardType: "atl", name: "atl.xlsx" })).not.toContain("Pick the file type");
  });
  it("shows what was read and the warnings to check", () => {
    const html = render({ cardType: "atl", name: "atl.xlsx", preview: preview({ type: "atl", label: "ATL, Lux Soap", summary: "4 months", warnings: ["Sheet GRP has no total."] }) });
    expect(html).toContain("What was read");
    expect(html).toContain("ATL, Lux Soap");
    expect(html).toContain("4 months");
    expect(html).toContain("Please check");
    expect(html).toContain("Sheet GRP has no total.");
  });
  it("shows a wrong-card error in red, with nothing read", () => {
    const msg = "This looks like an Activity Calendar file, not Channel Cost. Close this and use the Monthly activity calendar card.";
    const html = render({ cardType: "channel", name: "cal.xlsx", preview: preview({ type: null, label: null, summary: null, canPublish: false, blockReason: msg, errors: [msg] }) });
    expect(html).toContain(msg);
    expect(html).toContain("text-red-700");
    expect(html).not.toContain("What was read");
  });
  it("offers Remove only when the card takes several files", () => {
    expect(render({ onRemove: () => {} })).toContain('aria-label="Remove digital.xlsx"');
    expect(render()).not.toContain("Remove digital.xlsx");
  });
  it("marks the businesses on the list in green and the new ones in orange", () => {
    const html = render({
      cardType: "calendar", name: "cal.xlsx",
      preview: preview({ type: "calendar", canPublish: false, newBusinesses: [{ name: "CB Core", suggestion: null }], knownBusinesses: [{ name: "ACI Salt", listName: "Salt" }] }),
      draft: { ...emptyDraft(), bizNames: ["CB Core"] },
    });
    expect(html).toContain("Businesses in this file");
    expect(html).not.toContain("New businesses in this file");
    expect(html).toContain("1 on your list · 1 new");
    expect(html).toContain("On your list");
    expect(html).toContain("= Salt");
    expect(html).toContain(">New<");
    // Each row and tag carries its light tint and its dark tint on the same element; the tags keep AA text in dark.
    const classesOf = (tag: string) => [...html.matchAll(new RegExp(`<${tag}[^>]*class="([^"]*)"`, "g"))].map((m) => m[1].split(/\s+/));
    const badge = (label: string) => html.match(new RegExp(`<span[^>]*class="([^"]*)"[^>]*>${label}</span>`))![1].split(/\s+/);
    const rowsWith = (light: string) => classesOf("li").filter((c) => c.includes(light));
    expect(rowsWith("bg-emerald-50").length).toBeGreaterThan(0);
    for (const c of rowsWith("bg-emerald-50")) expect(c).toContain("dark:bg-emerald-950/40");
    expect(rowsWith("bg-orange-50").length).toBeGreaterThan(0);
    for (const c of rowsWith("bg-orange-50")) expect(c).toContain("dark:bg-orange-950/40");
    expect(badge("On your list")).toEqual(expect.arrayContaining(["bg-emerald-100", "dark:bg-emerald-950/60", "dark:text-emerald-200"]));
    expect(badge("New")).toEqual(expect.arrayContaining(["bg-orange-100", "dark:bg-orange-950/60", "dark:text-orange-200"]));
    expect(html).toContain(">Add as new</button>"); // one new name: the button names it singly
    expect(html).not.toContain("Add all as new");
  });
  it("adds a green line for the brands on the list next to the orange one", () => {
    const html = render({ preview: preview({
      warnings: ["1 brand not on your list."], newBrands: [{ name: "Neem", business: "Salt", suggestion: null }], knownBrands: [{ name: "Lux", listName: "Lux" }],
    }) });
    expect(html).toContain("1 brand already on your list.");
    expect(html).toContain("text-emerald-700");
    expect(html).toContain("dark:text-emerald-400");
  });
  it("keeps the preview-row test id", () => {
    expect(render()).toContain('data-testid="preview-row"');
  });
});

describe("SkeletonBlock", () => {
  it("says which file is being read", () => {
    expect(renderToStaticMarkup(createElement(SkeletonBlock, { name: "lux.xlsx" }))).toContain("Reading lux.xlsx…");
  });
});
