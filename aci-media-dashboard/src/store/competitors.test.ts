import fs from "node:fs";
import path from "node:path";
import { sql } from "drizzle-orm";
import { describe, expect, it, vi } from "vitest";
import { ValidationError } from "@/server/errors";
import { createTestStore } from "./test-store";
import { applyCatalogChanges, createBusiness, getCatalog } from "./catalog";
import { renameCompetitor, restoreCompetitor, setCompetitorHidden, skipCompetitor } from "./competitors";
import { publishVersion } from "./datasets";
import type { Store } from "./client";

/** A store with business "Hygiene" and TV category "Savlon Soap" (slug savlon-soap, our brands Savlon / Savlon Fresh). */
async function storeWithCategory(): Promise<Store> {
  const store = await createTestStore();
  await createBusiness(store, "Hygiene");
  await store.transaction((tx) =>
    applyCatalogChanges(tx, [{ op: "addAtl", name: "Savlon Soap", businessSlug: "hygiene", ownBrands: ["Savlon", "Savlon Fresh"] }]),
  );
  return store;
}

async function add(store: Store, names: string[], atlName = "Savlon Soap") {
  await store.transaction((tx) => applyCatalogChanges(tx, [{ op: "addCompetitors", atlName, names }]));
}

async function idOf(store: Store, name: string): Promise<number> {
  const c = (await getCatalog(store)).competitorOf("savlon-soap", name);
  if (!c) throw new Error(`no competitor ${name}`);
  return c.id;
}

describe("addCompetitors", () => {
  it("adds new names once, skipping our brands and not-names", async () => {
    const store = await storeWithCategory();
    await add(store, ["Lux", " lux ", "Dettol", "SAVLON", "savlon  fresh", "", "  ", "Others", "TOTAL", "all", "Lifebuoy"]);
    await add(store, ["DETTOL", "Sandalina"], " savlon   SOAP ");
    const c = await getCatalog(store);
    expect(c.competitors.map((x) => x.name)).toEqual(["Dettol", "Lifebuoy", "Lux", "Sandalina"]);
    expect(c.competitors[0]).toEqual({ id: expect.any(Number), atlSlug: "savlon-soap", name: "Dettol", hidden: false, skippedAt: null, names: ["Dettol"] });
  });

  it("skips a name over 120 characters instead of failing the publish", async () => {
    const store = await storeWithCategory();
    await add(store, ["x".repeat(121), "Lux"]);
    expect((await getCatalog(store)).competitors.map((x) => x.name)).toEqual(["Lux"]);
  });

  it("refuses an unknown TV category", async () => {
    const store = await storeWithCategory();
    await expect(add(store, ["Lux"], "Nope")).rejects.toThrow("That ATL category doesn't exist.");
  });

  it("keeps competitors per category: the same name can sit under two categories", async () => {
    const store = await storeWithCategory();
    await store.transaction((tx) =>
      applyCatalogChanges(tx, [{ op: "addAtl", name: "Savlon Liquid", businessSlug: "hygiene", ownBrands: ["Savlon Liquid"] }]),
    );
    await add(store, ["Lux"]);
    await add(store, ["Lux"], "Savlon Liquid");
    const c = await getCatalog(store);
    expect(c.competitors.map((x) => x.atlSlug).sort()).toEqual(["savlon-liquid", "savlon-soap"]);
    expect(c.competitorOf("savlon-liquid", "LUX")?.atlSlug).toBe("savlon-liquid");
    expect(c.competitorOf("savlon-soap", "Dettol")).toBeNull();
  });

  it("the store refuses a spelling that points at another category's competitor", async () => {
    const store = await storeWithCategory();
    await store.transaction((tx) =>
      applyCatalogChanges(tx, [{ op: "addAtl", name: "Savlon Liquid", businessSlug: "hygiene", ownBrands: ["Savlon Liquid"] }]),
    );
    await add(store, ["Lux"]);
    const id = await idOf(store, "Lux");
    // Positive control: the same row under its own category is accepted.
    await store.run(sql`INSERT INTO atl_competitor_name (atl_slug, norm_name, name, competitor_id) VALUES ('savlon-soap', 'lx', 'Lx', ${id})`);
    await expect(
      store.run(sql`INSERT INTO atl_competitor_name (atl_slug, norm_name, name, competitor_id) VALUES ('savlon-liquid', 'lx', 'Lx', ${id})`),
    ).rejects.toThrow();
  });
});

describe("renameCompetitor", () => {
  it("renames; the old spelling still matches", async () => {
    const store = await storeWithCategory();
    await add(store, ["Detol"]);
    const id = await idOf(store, "Detol");
    expect(await renameCompetitor(store, id, "  Dettol ")).toEqual({ merged: false });
    const c = await getCatalog(store);
    expect(c.competitorOf("savlon-soap", "detol")).toMatchObject({ id, name: "Dettol", names: ["Dettol", "Detol"] });
    expect(c.competitorOf("savlon-soap", "DETTOL")?.id).toBe(id);
    // A later file with the old spelling adds nothing new.
    await add(store, ["DETOL"]);
    expect((await getCatalog(store)).competitors).toHaveLength(1);
  });

  it("renaming back to an old spelling keeps one row per spelling", async () => {
    const store = await storeWithCategory();
    await add(store, ["Detol"]);
    const id = await idOf(store, "Detol");
    await renameCompetitor(store, id, "Dettol");
    expect(await renameCompetitor(store, id, "DETOL")).toEqual({ merged: false });
    expect((await getCatalog(store)).competitorOf("savlon-soap", "detol")).toMatchObject({ name: "DETOL", names: ["DETOL", "Dettol"] });
  });

  it("merges into another competitor of the same category that has that name", async () => {
    const store = await storeWithCategory();
    await add(store, ["Lux", "Lux Soap", "Lx"]);
    const lx = await idOf(store, "Lx");
    const luxSoap = await idOf(store, "Lux Soap");
    const lux = await idOf(store, "Lux");
    await renameCompetitor(store, lx, "Luxx"); // Lx now has two spellings
    expect(await renameCompetitor(store, lx, "LUX")).toEqual({ merged: true });
    let c = await getCatalog(store);
    expect(c.competitors.map((x) => x.name)).toEqual(["Lux", "Lux Soap"]);
    expect(c.competitorOf("savlon-soap", "lx")).toMatchObject({ id: lux, name: "Lux", names: ["Lux", "Luxx", "Lx"] });
    // A spelling (not only the shown name) of another competitor also merges.
    expect(await renameCompetitor(store, luxSoap, "luxx")).toEqual({ merged: true });
    c = await getCatalog(store);
    expect(c.competitors).toHaveLength(1);
    expect(c.competitors[0].names).toEqual(["Lux", "Lux Soap", "Luxx", "Lx"]);
    await expect(renameCompetitor(store, lx, "Anything")).rejects.toThrow("That competitor doesn't exist.");
  });

  it("does not merge across categories", async () => {
    const store = await storeWithCategory();
    await store.transaction((tx) =>
      applyCatalogChanges(tx, [{ op: "addAtl", name: "Savlon Liquid", businessSlug: "hygiene", ownBrands: ["Savlon Liquid"] }]),
    );
    await add(store, ["Lux"], "Savlon Liquid");
    await add(store, ["Lx"]);
    expect(await renameCompetitor(store, await idOf(store, "Lx"), "Lux")).toEqual({ merged: false });
    expect((await getCatalog(store)).competitors).toHaveLength(2);
  });

  it("refuses not-names", async () => {
    const store = await storeWithCategory();
    await add(store, ["Lux"]);
    const id = await idOf(store, "Lux");
    for (const bad of ["Others", " TOTAL ", "all", "   "]) {
      await expect(renameCompetitor(store, id, bad)).rejects.toThrow("That name can't be used.");
    }
    expect(await renameCompetitor(store, id, "Lux Beauty")).toEqual({ merged: false }); // positive control
  });

  it("refuses a name that belongs to a deleted competitor of the same category", async () => {
    const store = await storeWithCategory();
    await add(store, ["Lux", "Lx"]);
    const lux = await idOf(store, "Lux");
    const lx = await idOf(store, "Lx");
    await skipCompetitor(store, lux);
    await expect(renameCompetitor(store, lx, "LUX")).rejects.toThrow("That name was deleted. Restore it first.");
    let c = await getCatalog(store);
    expect(c.competitors).toHaveLength(2);
    expect(c.competitorOf("savlon-soap", "lx")).toMatchObject({ id: lx, name: "Lx", names: ["Lx"] });
    // Once restored, the same rename merges.
    await restoreCompetitor(store, lux);
    expect(await renameCompetitor(store, lx, "LUX")).toEqual({ merged: true });
    c = await getCatalog(store);
    expect(c.competitors).toHaveLength(1);
  });

  it("still merges into a hidden competitor", async () => {
    const store = await storeWithCategory();
    await add(store, ["Lux", "Lx"]);
    const lux = await idOf(store, "Lux");
    await setCompetitorHidden(store, lux, true);
    expect(await renameCompetitor(store, await idOf(store, "Lx"), "lux")).toEqual({ merged: true });
    const c = await getCatalog(store);
    expect(c.competitors).toHaveLength(1);
    expect(c.competitors[0]).toMatchObject({ id: lux, hidden: true, names: ["Lux", "Lx"] });
  });

  it("refuses one of our brands, bad names and unknown ids", async () => {
    const store = await storeWithCategory();
    await add(store, ["Lux"]);
    const id = await idOf(store, "Lux");
    await expect(renameCompetitor(store, id, " savlon  FRESH ")).rejects.toThrow("That is one of our brands.");
    await expect(renameCompetitor(store, id, "   ")).rejects.toThrow(ValidationError);
    await expect(renameCompetitor(store, 9999, "X")).rejects.toThrow("That competitor doesn't exist.");
    expect((await getCatalog(store)).competitorOf("savlon-soap", "lux")?.name).toBe("Lux");
  });
});

describe("hide, skip and restore", () => {
  it("hides and shows", async () => {
    const store = await storeWithCategory();
    await add(store, ["Lux", "Dettol"]);
    const id = await idOf(store, "Lux");
    await setCompetitorHidden(store, id, true);
    let c = await getCatalog(store);
    expect(c.competitorOf("savlon-soap", "lux")?.hidden).toBe(true);
    expect(c.competitorOf("savlon-soap", "dettol")?.hidden).toBe(false); // positive control
    await setCompetitorHidden(store, id, false);
    c = await getCatalog(store);
    expect(c.competitorOf("savlon-soap", "lux")?.hidden).toBe(false);
  });

  it("skips (Delete) and restores; a skipped name is not added again", async () => {
    const store = await storeWithCategory();
    await add(store, ["Lux", "Dettol"]);
    const id = await idOf(store, "Lux");
    await skipCompetitor(store, id);
    let c = await getCatalog(store);
    expect(c.competitorOf("savlon-soap", "LUX")?.skippedAt).toBeInstanceOf(Date);
    expect(c.competitorOf("savlon-soap", "dettol")?.skippedAt).toBeNull();
    await add(store, ["lux"]);
    expect((await getCatalog(store)).competitors).toHaveLength(2);
    await restoreCompetitor(store, id);
    c = await getCatalog(store);
    expect(c.competitorOf("savlon-soap", "lux")?.skippedAt).toBeNull();
  });

  it("skipping an already-skipped competitor keeps the first skip time", async () => {
    const store = await storeWithCategory();
    await add(store, ["Lux"]);
    const id = await idOf(store, "Lux");
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      vi.setSystemTime(new Date("2026-01-01T00:00:00Z"));
      await skipCompetitor(store, id);
      vi.setSystemTime(new Date("2026-02-01T00:00:00Z"));
      await skipCompetitor(store, id);
    } finally {
      vi.useRealTimers();
    }
    expect((await getCatalog(store)).competitorOf("savlon-soap", "lux")?.skippedAt?.toISOString()).toBe("2026-01-01T00:00:00.000Z");
  });

  it("refuses unknown ids", async () => {
    const store = await storeWithCategory();
    const gone = "That competitor doesn't exist.";
    await expect(setCompetitorHidden(store, 9999, true)).rejects.toThrow(gone);
    await expect(skipCompetitor(store, 9999)).rejects.toThrow(gone);
    await expect(restoreCompetitor(store, 9999)).rejects.toThrow(gone);
  });
});

describe("migration seed", () => {
  /** The seed statements appended to the 0005 migration: the INSERTs into the competitor tables. */
  function seedStatements(): string[] {
    const dir = path.join(process.cwd(), "drizzle-store");
    const file = fs.readdirSync(dir).find((f) => f.startsWith("0005_") && f.endsWith(".sql"));
    if (!file) throw new Error("no 0005 migration");
    const text = fs.readFileSync(path.join(dir, file), "utf8");
    return text
      .split("--> statement-breakpoint")
      .map((s) => s.trim())
      .filter((s) => /INSERT OR IGNORE INTO\s+`?atl_competitor/i.test(s));
  }

  it("lists every competitor of each active ATL dataset, skipping our brands and not-names", async () => {
    const store = await storeWithCategory();
    const atl = (brands: unknown[]) => ({
      datasetKey: "atl:savlon-soap",
      kind: "atl",
      label: "Savlon Soap",
      source: "upload" as const,
      summary: {},
      data: { name: "Savlon Soap", own: ["SAVLON"], brands, months: {} },
    });
    await publishVersion(store, atl(["Old Only"])); // not the active version
    await publishVersion(store, atl([" SAVLON ", "savlon\tfresh", "Lux", "LUX", "Dettol  Cool", "", "Others", "total", "ALL", 7, "x".repeat(121)]));
    // A dataset whose category is not in the catalog adds nothing.
    await publishVersion(store, { ...atl(["Ghost"]), datasetKey: "atl:ghost" });
    // brands that is not a list, and data that is not JSON at all, add nothing and do not stop the seed.
    await store.transaction((tx) =>
      applyCatalogChanges(tx, [
        { op: "addAtl", name: "Savlon Liquid", businessSlug: "hygiene", ownBrands: ["Savlon Liquid"] },
        { op: "addAtl", name: "Savlon Bar", businessSlug: "hygiene", ownBrands: ["Savlon Bar"] },
      ]),
    );
    await publishVersion(store, { ...atl([]), datasetKey: "atl:savlon-liquid", data: { name: "Savlon Liquid", own: [], brands: "x", months: {} } });
    await store.run(
      sql`INSERT INTO dataset_version (dataset_key, kind, label, source, summary, data, created_at) VALUES ('atl:savlon-bar', 'atl', 'Savlon Bar', 'upload', '{}', '{"brands": ["Broken"', 0)`,
    );
    await store.run(sql`INSERT INTO dataset (key, kind, active_version_id, updated_at) SELECT 'atl:savlon-bar', 'atl', max(id), 0 FROM dataset_version`);
    const stmts = seedStatements();
    expect(stmts).toHaveLength(2);
    for (const s of stmts) await store.run(sql.raw(s));
    for (const s of stmts) await store.run(sql.raw(s)); // runs twice safely

    const c = await getCatalog(store);
    expect(c.competitors.map((x) => [x.atlSlug, x.name, x.names, x.hidden, x.skippedAt])).toEqual([
      ["savlon-soap", "Dettol Cool", ["Dettol Cool"], false, null],
      ["savlon-soap", "Lux", ["Lux"], false, null],
    ]);
    // Seeded rows use the same normalised name as the app.
    expect(c.competitorOf("savlon-soap", "dettol cool")?.name).toBe("Dettol Cool");
    await add(store, ["DETTOL COOL", "lux"]);
    expect((await getCatalog(store)).competitors).toHaveLength(2);
  });
});
