import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Store } from "@/store/client";
import { createTestStore } from "@/store/test-store";

const h = vi.hoisted(() => ({
  store: undefined as unknown as Store,
  jar: new Map<string, string>(),
  revalidated: [] as { path: string; type?: string }[],
}));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: (n: string) => (h.jar.has(n) ? { name: n, value: h.jar.get(n)! } : undefined) }) }));
vi.mock("next/cache", () => ({ revalidatePath: (path: string, type?: string) => { h.revalidated.push({ path, type }); } }));
vi.mock("@/store/client", async (o) => ({ ...(await o<typeof import("@/store/client")>()), getStore: async () => h.store }));

const a = await import("./actions");
const { NOT_ADMIN_MESSAGE } = await import("@/auth/admin");
const { SESSION_COOKIE, createSession } = await import("@/auth/session");
const { signInAsStaff } = await import("@/auth/test-people");
const { SECTION_KEYS } = await import("@/auth/sections");
const { applyCatalogChanges, createBrand, createBusiness, getCatalog } = await import("@/store/catalog");

const form = (fields: Record<string, string>) => {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) fd.set(k, v);
  return fd;
};
const idle = { error: null };

async function signInAdmin() {
  h.jar.set(SESSION_COOKIE, (await createSession(h.store)).token);
}

/** What the page shows, without the lookup functions. */
async function snapshot() {
  const { businesses, brands, atl, competitors } = await getCatalog(h.store);
  return { businesses, brands, atl, competitors };
}

let brandId: number;

beforeEach(async () => {
  h.store = await createTestStore();
  h.jar.clear();
  h.revalidated = [];
  await createBusiness(h.store, "Toiletries");
  await createBusiness(h.store, "Hygiene");
  brandId = (await createBrand(h.store, "toiletries", "Savlon")).id;
  await h.store.transaction((tx) => applyCatalogChanges(tx, [{ op: "addAtl", name: "Savlon Soap", businessSlug: "toiletries", ownBrands: ["Savlon"] }]));
});

describe("Businesses & Brands actions, called by a viewer", () => {
  const calls = (): [string, () => Promise<{ error: string | null }>][] => [
    ["createBusinessAction", () => a.createBusinessAction(idle, form({ name: "Seeds" }))],
    ["renameBusinessAction", () => a.renameBusinessAction(idle, form({ slug: "toiletries", name: "Toiletry" }))],
    ["setBusinessHiddenAction", () => a.setBusinessHiddenAction(idle, form({ slug: "toiletries", hidden: "true" }))],
    ["createBrandAction", () => a.createBrandAction(idle, form({ businessSlug: "toiletries", name: "Neem" }))],
    ["renameBrandAction", () => a.renameBrandAction(idle, form({ id: String(brandId), name: "Savlon Plus" }))],
    ["setBrandHiddenAction", () => a.setBrandHiddenAction(idle, form({ id: String(brandId), hidden: "true" }))],
    ["setAtlCategoryAction", () => a.setAtlCategoryAction(idle, form({ slug: "savlon-soap", businessSlug: "hygiene", ownBrands: "Neem" }))],
    ["setAtlHiddenAction", () => a.setAtlHiddenAction(idle, form({ slug: "savlon-soap", hidden: "true" }))],
  ];

  it.each(calls().map(([name]) => name))("%s is refused and changes nothing", async (name) => {
    const before = await snapshot();
    const res = await calls().find(([n]) => n === name)![1]();
    expect(res.error).toBe(NOT_ADMIN_MESSAGE);
    expect(await snapshot()).toEqual(before);
    expect(h.revalidated).toEqual([]);
  });
});

describe("Businesses & Brands actions, called by the admin", () => {
  beforeEach(signInAdmin);

  it("creates, renames, hides and shows a business", async () => {
    expect(await a.createBusinessAction(idle, form({ name: "  Seeds  " }))).toEqual({ error: null, ok: true });
    expect(await a.renameBusinessAction(idle, form({ slug: "seeds", name: "ACI Seeds" }))).toEqual({ error: null, ok: true });
    expect(await a.setBusinessHiddenAction(idle, form({ slug: "seeds", hidden: "true" }))).toEqual({ error: null, ok: true });
    let seeds = (await snapshot()).businesses.find((b) => b.slug === "seeds");
    expect(seeds).toMatchObject({ name: "ACI Seeds", hidden: true, names: ["ACI Seeds", "Seeds"] });
    await a.setBusinessHiddenAction(idle, form({ slug: "seeds", hidden: "false" }));
    seeds = (await snapshot()).businesses.find((b) => b.slug === "seeds");
    expect(seeds?.hidden).toBe(false);
  });

  it("refreshes the list and every business page under the (modules) route group, once per change", async () => {
    await a.createBusinessAction(idle, form({ name: "Seeds" }));
    await a.setBrandHiddenAction(idle, form({ id: String(brandId), hidden: "true" }));
    expect(h.revalidated).toEqual([
      { path: "/(modules)/businesses", type: "layout" },
      { path: "/(modules)/businesses", type: "layout" },
    ]);
  });

  it("does not refresh anything when the change is refused", async () => {
    await a.createBusinessAction(idle, form({ name: "toiletries" }));
    expect(h.revalidated).toEqual([]);
  });

  it("creates, renames, hides and shows a brand", async () => {
    expect(await a.createBrandAction(idle, form({ businessSlug: "hygiene", name: "Neem" }))).toEqual({ error: null, ok: true });
    const neem = (await snapshot()).brands.find((b) => b.name === "Neem")!;
    expect(neem.businessSlug).toBe("hygiene");
    expect(await a.renameBrandAction(idle, form({ id: String(neem.id), name: "Neem Soap" }))).toEqual({ error: null, ok: true });
    expect(await a.setBrandHiddenAction(idle, form({ id: String(neem.id), hidden: "true" }))).toEqual({ error: null, ok: true });
    expect((await snapshot()).brands.find((b) => b.id === neem.id)).toMatchObject({ name: "Neem Soap", hidden: true, names: ["Neem Soap", "Neem"] });
    expect(await a.setBrandHiddenAction(idle, form({ id: String(neem.id), hidden: "false" }))).toEqual({ error: null, ok: true });
    expect((await snapshot()).brands.find((b) => b.id === neem.id)?.hidden).toBe(false);
  });

  it("moves an ATL category and sets our brands from one name per line, then hides and shows it", async () => {
    const res = await a.setAtlCategoryAction(idle, form({ slug: "savlon-soap", businessSlug: "hygiene", ownBrands: "Savlon\r\n\n  Neem  \n" }));
    expect(res).toEqual({ error: null, ok: true });
    expect(await a.setAtlHiddenAction(idle, form({ slug: "savlon-soap", hidden: "true" }))).toEqual({ error: null, ok: true });
    expect((await snapshot()).atl[0]).toMatchObject({ slug: "savlon-soap", businessSlug: "hygiene", ownBrands: ["Savlon", "Neem"], hidden: true });
    expect(await a.setAtlHiddenAction(idle, form({ slug: "savlon-soap", hidden: "false" }))).toEqual({ error: null, ok: true });
    expect((await snapshot()).atl[0]?.hidden).toBe(false);
  });

  it("changes our brands on a category whose business is hidden, without moving it", async () => {
    await a.setBusinessHiddenAction(idle, form({ slug: "toiletries", hidden: "true" }));
    const res = await a.setAtlCategoryAction(idle, form({ slug: "savlon-soap", businessSlug: "toiletries", ownBrands: "Savlon\nSavlon Beauty" }));
    expect(res).toEqual({ error: null, ok: true });
    expect((await snapshot()).atl[0]).toMatchObject({ businessSlug: "toiletries", ownBrands: ["Savlon", "Savlon Beauty"] });
  });

  it("returns the store's message for a duplicate name and changes nothing", async () => {
    const before = await snapshot();
    expect(await a.createBusinessAction(idle, form({ name: "toiletries" }))).toEqual({ error: '"toiletries" is already used by business "Toiletries".' });
    expect(await a.createBrandAction(idle, form({ businessSlug: "hygiene", name: "SAVLON" }))).toEqual({ error: '"SAVLON" is already used by brand "Savlon".' });
    expect(await snapshot()).toEqual(before);
  });

  it("refuses slugs and ids that don't exist, and empty input, with plain messages", async () => {
    expect((await a.renameBusinessAction(idle, form({ slug: "nope", name: "X" }))).error).toBe("That business doesn't exist.");
    expect((await a.setBusinessHiddenAction(idle, form({ hidden: "true" }))).error).toBe("That business doesn't exist.");
    expect((await a.createBrandAction(idle, form({ businessSlug: "nope", name: "X" }))).error).toBe("That business doesn't exist.");
    expect((await a.renameBrandAction(idle, form({ id: "abc", name: "X" }))).error).toBe("That brand doesn't exist.");
    expect((await a.setBrandHiddenAction(idle, form({ id: "999", hidden: "true" }))).error).toBe("That brand doesn't exist.");
    expect((await a.setAtlCategoryAction(idle, form({ slug: "nope", businessSlug: "hygiene", ownBrands: "A" }))).error).toBe("That ATL category doesn't exist.");
    expect((await a.setAtlCategoryAction(idle, form({ slug: "savlon-soap", businessSlug: "hygiene", ownBrands: "\n \n" }))).error).toBe("Pick 1 to 50 of our brands.");
    expect((await a.setAtlHiddenAction(idle, form({ slug: "nope", hidden: "true" }))).error).toBe("That ATL category doesn't exist.");
    expect((await a.createBusinessAction(idle, form({}))).error).toBe("Names must be 1 to 120 characters.");
  });
});

describe("TV category competitor actions", () => {
  // Toiletries: Savlon Soap (Lux, Dettol) and Neem Soap (Meril). Hygiene: Hexisol (Lux).
  beforeEach(async () => {
    await h.store.transaction((tx) =>
      applyCatalogChanges(tx, [
        { op: "addAtl", name: "Neem Soap", businessSlug: "toiletries", ownBrands: ["Neem"] },
        { op: "addAtl", name: "Hexisol", businessSlug: "hygiene", ownBrands: ["Hexisol"] },
        { op: "addCompetitors", atlName: "Savlon Soap", names: ["Lux", "Dettol"] },
        { op: "addCompetitors", atlName: "Neem Soap", names: ["Meril"] },
        { op: "addCompetitors", atlName: "Hexisol", names: ["Lux"] },
      ]),
    );
  });

  const competitors = async () => (await getCatalog(h.store)).competitors;
  const idOf = async (atlSlug: string, name: string) => (await getCatalog(h.store)).competitorOf(atlSlug, name)!.id;
  /** The fields every competitor action takes: the competitor, its TV category, and the business on the page. */
  const lux = async (extra: Record<string, string> = {}) =>
    form({ id: String(await idOf("savlon-soap", "Lux")), atlSlug: "savlon-soap", businessSlug: "toiletries", ...extra });

  const calls = (): [string, (fd: FormData) => Promise<{ error: string | null }>, Record<string, string>][] => [
    ["renameCompetitorAction", (fd) => a.renameCompetitorAction(idle, fd), { name: "Lux Soap" }],
    ["setCompetitorHiddenAction", (fd) => a.setCompetitorHiddenAction(idle, fd), { hidden: "true" }],
    ["deleteCompetitorAction", (fd) => a.deleteCompetitorAction(idle, fd), {}],
    ["restoreCompetitorAction", (fd) => a.restoreCompetitorAction(idle, fd), {}],
  ];
  const callOf = (name: string) => calls().find(([n]) => n === name)!;

  describe("called by a viewer", () => {
    it.each(calls().map(([name]) => name))("%s is refused and changes nothing", async (name) => {
      const [, call, extra] = callOf(name);
      const before = await competitors();
      expect((await call(await lux(extra))).error).toBe(NOT_ADMIN_MESSAGE);
      expect(await competitors()).toEqual(before);
      expect(h.revalidated).toEqual([]);
    });
  });

  describe("called by a staff member (per-person access, not the admin)", () => {
    // An editor who sees every section and every business: still not the admin, so none of the four goes through.
    beforeEach(() => signInAsStaff(h.store, h.jar, { role: "editor", sections: [...SECTION_KEYS], businesses: null }));

    it.each(calls().map(([name]) => name))("%s is refused and changes nothing", async (name) => {
      const [, call, extra] = callOf(name);
      const before = await competitors();
      expect((await call(await lux(extra))).error).toBe(NOT_ADMIN_MESSAGE);
      expect(await competitors()).toEqual(before);
      expect(h.revalidated).toEqual([]);
    });
  });

  describe("called by the admin", () => {
    beforeEach(signInAdmin);

    // The right id written another way: Number() reads each as the id, so only a digits-only check refuses them.
    const ODD_FORMS: [string, (id: number) => string][] = [
      ["hex", (id) => `0x${id.toString(16)}`],
      ["exponent", (id) => `${id}e0`],
      ["padded", (id) => ` ${id} `],
      ["decimal point", (id) => `${id}.0`],
      ["plus sign", (id) => `+${id}`],
    ];
    it.each(calls().map(([name]) => name))("%s refuses the right id written as hex, exponent, padded, decimal or signed", async (name) => {
      const [, call, extra] = callOf(name);
      const id = await idOf("savlon-soap", "Lux");
      const before = await competitors();
      for (const [form_, write] of ODD_FORMS) {
        const res = await call(form({ id: write(id), atlSlug: "savlon-soap", businessSlug: "toiletries", ...extra }));
        expect(res.error, form_).toBe("That competitor doesn't exist.");
      }
      expect(await competitors()).toEqual(before);
      expect(h.revalidated).toEqual([]);
    });

    it.each(calls().map(([name]) => name))("%s goes through with the right category and business (positive control)", async (name) => {
      const [, call, extra] = callOf(name);
      expect((await call(await lux(extra))).error).toBeNull();
    });

    it.each(calls().map(([name]) => name))("%s refuses a competitor sent with another category of the same business", async (name) => {
      const [, call, extra] = callOf(name);
      const before = await competitors();
      const res = await call(await lux({ ...extra, atlSlug: "neem-soap" }));
      expect(res.error).toBe("That competitor doesn't exist.");
      expect(await competitors()).toEqual(before);
      expect(h.revalidated).toEqual([]);
    });

    it.each(calls().map(([name]) => name))("%s refuses a category sent with another business", async (name) => {
      const [, call, extra] = callOf(name);
      const before = await competitors();
      const res = await call(await lux({ ...extra, businessSlug: "hygiene" }));
      expect(res.error).toBe("That competitor doesn't exist.");
      expect(await competitors()).toEqual(before);
    });

    it.each(calls().map(([name]) => name))("%s refuses another business's competitor sent under this business's category", async (name) => {
      const [, call, extra] = callOf(name);
      const before = await competitors();
      const res = await call(form({ id: String(await idOf("hexisol", "Lux")), atlSlug: "savlon-soap", businessSlug: "toiletries", ...extra }));
      expect(res.error).toBe("That competitor doesn't exist.");
      expect(await competitors()).toEqual(before);
    });

    it.each(["", "abc", "0", "-1", "1.5", "99999"])("refuses the competitor id %j", async (id) => {
      const res = await a.setCompetitorHiddenAction(idle, form({ id, atlSlug: "savlon-soap", businessSlug: "toiletries", hidden: "true" }));
      expect(res.error).toBe("That competitor doesn't exist.");
    });

    it("renames, and says so", async () => {
      expect(await a.renameCompetitorAction(idle, await lux({ name: "  Lux  Soap " }))).toEqual({ error: null, ok: true, message: "Renamed." });
      expect((await competitors()).find((c) => c.name === "Lux Soap")).toMatchObject({ atlSlug: "savlon-soap", names: ["Lux Soap", "Lux"] });
    });

    it("merges into the competitor whose name it takes, and names it", async () => {
      expect(await a.renameCompetitorAction(idle, await lux({ name: "DETTOL" }))).toEqual({ error: null, ok: true, message: "Merged into Dettol." });
      const savlon = (await competitors()).filter((c) => c.atlSlug === "savlon-soap");
      expect(savlon).toEqual([expect.objectContaining({ name: "Dettol", names: ["Dettol", "Lux"] })]);
    });

    it("returns the store's refusal for one of our brands", async () => {
      expect(await a.renameCompetitorAction(idle, await lux({ name: "savlon" }))).toEqual({ error: "That is one of our brands." });
    });

    it("hides and shows", async () => {
      expect(await a.setCompetitorHiddenAction(idle, await lux({ hidden: "true" }))).toEqual({ error: null, ok: true });
      expect((await competitors()).find((c) => c.name === "Lux" && c.atlSlug === "savlon-soap")?.hidden).toBe(true);
      await a.setCompetitorHiddenAction(idle, await lux({ hidden: "false" }));
      expect((await competitors()).find((c) => c.name === "Lux" && c.atlSlug === "savlon-soap")?.hidden).toBe(false);
    });

    it("deletes (skips) and restores straight away, naming the competitor", async () => {
      expect(await a.deleteCompetitorAction(idle, await lux())).toEqual({ error: null, ok: true, message: '"Lux" deleted.' });
      expect((await competitors()).find((c) => c.name === "Lux" && c.atlSlug === "savlon-soap")?.skippedAt).toBeInstanceOf(Date);
      expect(await a.restoreCompetitorAction(idle, await lux())).toEqual({ error: null, ok: true, message: '"Lux" restored.' });
      expect((await competitors()).find((c) => c.name === "Lux" && c.atlSlug === "savlon-soap")?.skippedAt).toBeNull();
    });

    it("refreshes the businesses pages, the ATL page and Home", async () => {
      await a.setCompetitorHiddenAction(idle, await lux({ hidden: "true" }));
      expect(h.revalidated).toEqual([
        { path: "/(modules)/businesses", type: "layout" },
        { path: "/atl", type: undefined },
        { path: "/", type: undefined },
      ]);
    });
  });
});
