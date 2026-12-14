import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { prerender } from "react-dom/static";
import type { Catalog } from "@/store/catalog";
import { phoneKeysAt } from "@/lib/test-support/phone-keys";
import BusinessPage from "./[slug]/page";
import BusinessesPage from "./page";

vi.mock("@/components/ui/table", async (orig) => (await import("@/lib/test-support/phone-keys")).phoneKeysModule(await orig()));
vi.mock("next/server", () => ({ connection: async () => {} }));
vi.mock("next/navigation", () => ({ notFound: () => { throw new Error("not found"); }, useRouter: () => ({ refresh: () => {} }) }));
vi.mock("next/link", () => ({
  default: ({ href, prefetch, children, ...p }: { href: string; prefetch?: boolean; children?: ReactNode }) =>
    <a href={href} data-prefetch={String(prefetch)} {...p}>{children}</a>,
}));
const admin = vi.hoisted(() => ({ on: true }));
vi.mock("@/auth/admin", () => ({ isAdmin: async () => admin.on }));
vi.mock("@/store/client", () => ({ getStore: async () => ({}) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("./actions", () => Object.fromEntries([
  "createBusinessAction", "renameBusinessAction", "setBusinessHiddenAction", "createBrandAction", "renameBrandAction", "setBrandHiddenAction",
  "setAtlCategoryAction", "setAtlHiddenAction",
  "renameCompetitorAction", "setCompetitorHiddenAction", "deleteCompetitorAction", "restoreCompetitorAction",
].map((name) => [name, vi.fn()])));

const CATALOG = {
  businesses: [{ slug: "salt", name: "Salt", hidden: false, names: ["Salt"] }],
  brands: [{ id: 1, name: "ACI Pure Salt", businessSlug: "salt", hidden: false, names: ["ACI Pure Salt", "Pure Salt"] }],
  atl: [
    { slug: "salt-cat", name: "Salt category", businessSlug: "salt", ownBrands: ["ACI Pure Salt"], hidden: false },
    { slug: "other-cat", name: "Other category", businessSlug: "other", ownBrands: ["Other"], hidden: false },
  ],
  competitors: [
    { id: 7, atlSlug: "salt-cat", name: "Fresh Salt", hidden: false, skippedAt: null, names: ["Fresh Salt"] },
    { id: 8, atlSlug: "salt-cat", name: "Junk Row", hidden: false, skippedAt: new Date("2026-12-10T06:00:00Z"), names: ["Junk Row"] },
    { id: 9, atlSlug: "other-cat", name: "Elsewhere Skipped", hidden: false, skippedAt: new Date("2026-12-10T06:00:00Z"), names: ["Elsewhere Skipped"] },
  ],
} as unknown as Catalog;
vi.mock("@/store/catalog", () => ({ getCatalog: async () => CATALOG }));

// The two pages are async server components that read the catalog, so they render with `prerender`, which waits for
// their Suspense boundaries; static markup would only give the skeleton.
async function html(el: React.ReactElement): Promise<string> {
  const { prelude } = await prerender(el);
  return new Response(prelude).text();
}
const classesOf = (tag: string) => tag.match(/class="([^"]*)"/)![1].split(" ");

describe("Businesses & Brands phone keys", () => {
  it("the list shows brands, ATL categories and the admin's actions under the business; its link is 44 px on a phone", async () => {
    const h = await html(<BusinessesPage />);
    expect(phoneKeysAt(h, "businesses-table")).toBe("1,2,3");
    const link = h.match(/<a href="\/businesses\/salt"[^>]*>/)![0];
    expect(classesOf(link)).toEqual(expect.arrayContaining(["max-sm:min-h-11", "max-sm:inline-flex", "max-sm:items-center"]));
  });
  it("a business shows also matches and actions for brands, our brands and actions for ATL categories; its back link is 44 px on a phone", async () => {
    const h = await html(<BusinessPage params={Promise.resolve({ slug: "salt" })} />);
    expect(phoneKeysAt(h, "brands-table")).toBe("1,2");
    expect(phoneKeysAt(h, "atl-table")).toBe("1,2,3");
    expect(phoneKeysAt(h, "skipped-table")).toBe("1,2,3");
    const back = h.match(/<a href="\/businesses"[^>]*>/)![0];
    expect(classesOf(back)).toEqual(expect.arrayContaining(["max-sm:min-h-11", "inline-flex", "items-center"]));
  });
  it("the actions start at the left and wrap in a half-width card field, instead of spilling out to the left", async () => {
    const pages = [await html(<BusinessesPage />), await html(<BusinessPage params={Promise.resolve({ slug: "salt" })} />)];
    const actions = pages.flatMap((h) => [...h.matchAll(/<div class="([^"]*\bjustify-end\b[^"]*)"/g)].map((m) => m[1].split(" ")));
    expect(actions, "one per row: a business, a brand, an ATL category").toHaveLength(3);
    for (const cls of actions) expect(cls).toEqual(expect.arrayContaining(["max-sm:justify-start", "max-sm:flex-wrap"]));
  });
});

describe("a business's TV categories and skipped names", () => {
  const page = () => html(<BusinessPage params={Promise.resolve({ slug: "salt" })} />);

  it("calls the card TV categories, counts only competitors not skipped, and lists only this business's skipped names", async () => {
    const h = await page();
    expect(h).toContain(">TV categories<");
    expect(h).not.toContain(">ATL categories<");
    expect(h).toMatch(/Salt category<\/button>/);
    expect(h).toContain("Skipped names (1)");
    expect(h).toContain("Junk Row");
    expect(h).toContain("10 Dec 2026");
    expect(h).not.toContain("Elsewhere Skipped");
    expect(h).not.toContain("Other category");
  });

  it("gives the admin Restore", async () => {
    expect(await page()).toMatch(/<button[^>]*aria-label="Restore Junk Row"/);
  });

  it("shows a viewer the lists with no Restore and no row actions", async () => {
    admin.on = false;
    try {
      const h = await page();
      expect(h).toContain("Skipped names (1)");
      expect(h).toContain("Junk Row");
      expect(h).not.toContain("Restore");
      expect(h).not.toContain(">Change<");
      expect(phoneKeysAt(h, "atl-table")).toBe("1,2");
      expect(phoneKeysAt(h, "skipped-table")).toBe("1,2");
    } finally {
      admin.on = true;
    }
  });
});
