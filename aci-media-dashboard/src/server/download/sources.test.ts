import { describe, expect, it } from "vitest";
import { createTestStore } from "@/store/test-store";
import { publishVersion } from "@/store/datasets";
import { applyCatalogChanges, getCatalog, setAtlHidden, setBusinessHidden } from "@/store/catalog";
import { PRD_PAGES } from "@/components/shell/nav-items";
import { DOWNLOAD_PAGE_IDS } from "./pages";
import { PAGE_HREF, isHiddenSource, isSourceKey, pageSources, sourcePages } from "./sources";

const pub = (datasetKey: string, file?: string) =>
  ({ datasetKey, kind: datasetKey.split(":")[0], label: "L", source: file ? "upload" : "manual", summary: {}, data: {}, file: file ? { name: file, bytes: Buffer.from("PK") } : undefined }) as const;

describe("isSourceKey", () => {
  it("accepts the known families", () => {
    for (const k of ["fy", "calendar", "channel", "billing", "billboard", "ooh-sites", "atl:Savlon Soap", "digital:salt"]) expect(isSourceKey(k)).toBe(true);
  });
  it("refuses anything else", () => {
    for (const k of ["../fy", "atl:", "x:y", "atl:" + "a".repeat(101), "atl:a\u0001b", "atl:a/b", "atl:a\\b", "fy ", "FY", "spend"]) expect(isSourceKey(k)).toBe(false);
  });
  it("refuses keys longer than 200 characters", () => {
    expect(isSourceKey("atl:" + "a".repeat(100))).toBe(true);
    expect(isSourceKey("x".repeat(201))).toBe(false);
  });
});

async function seeded() {
  const store = await createTestStore();
  await publishVersion(store, pub("fy", "fy.xlsx"));
  await publishVersion(store, pub("channel"));
  await store.transaction((tx) => applyCatalogChanges(tx, [{ op: "addBusiness", name: "Hygiene" }, { op: "addBusiness", name: "Salt" }]));
  for (const n of ["Savlon Soap", "Lux"]) await store.transaction((tx) => applyCatalogChanges(tx, [{ op: "addAtl", name: n, businessSlug: "hygiene", ownBrands: [n] }]));
  const cat = await getCatalog(store);
  await publishVersion(store, pub(`atl:${cat.atlOf("Savlon Soap")!.slug}`, "savlon.xlsx"));
  await publishVersion(store, pub(`atl:${cat.atlOf("Lux")!.slug}`, "lux.xlsx"));
  return store;
}

describe("pageSources", () => {
  it("home lists fy and the atl keys", async () => {
    const r = await pageSources(await seeded(), "home", {});
    expect(r.map((x) => x.dataset)).toEqual(["fy", "atl:lux", "atl:savlon-soap"]);
    expect(r[0]).toEqual({ dataset: "fy", fileName: "fy.xlsx", edited: false });
  });
  it("channel pages give a greyed channel item", async () => {
    expect(await pageSources(await seeded(), "channel-digital", {})).toEqual([{ dataset: "channel", fileName: null, edited: false }]);
  });
  it("atl puts atlFirst first", async () => {
    const r = await pageSources(await seeded(), "atl", { atlFirst: "savlon-soap" });
    expect(r.map((x) => x.dataset)).toEqual(["atl:savlon-soap", "atl:lux"]);
  });
  it("ooh with no ooh-sites dataset is empty", async () => {
    expect(await pageSources(await seeded(), "ooh", {})).toEqual([]);
  });
  it("digital pages follow the given slugs and skip inactive ones", async () => {
    const store = await seeded();
    await publishVersion(store, pub("digital:salt", "salt.xlsx"));
    expect((await pageSources(store, "influencer", { digitalBusinesses: ["salt", "none"] })).map((x) => x.dataset)).toEqual(["digital:salt"]);
    expect((await pageSources(store, "digital-performance", { digitalBusinesses: null })).map((x) => x.dataset)).toEqual(["digital:salt"]);
  });
  it("leaves out an ATL category and a Digital business that are hidden in the catalog, on home, atl and digital pages", async () => {
    const store = await seeded();
    await publishVersion(store, pub("digital:salt", "salt.xlsx"));
    await publishVersion(store, pub("digital:hygiene", "hyg.xlsx"));
    await setAtlHidden(store, "lux", true);
    await setBusinessHidden(store, "salt", true);
    expect((await pageSources(store, "home", {})).map((x) => x.dataset)).toEqual(["fy", "atl:savlon-soap", "digital:hygiene"]);
    expect((await pageSources(store, "atl", {})).map((x) => x.dataset)).toEqual(["atl:savlon-soap"]);
    expect((await pageSources(store, "digital-performance", { digitalBusinesses: null })).map((x) => x.dataset)).toEqual(["digital:hygiene"]);
    expect((await pageSources(store, "influencer", { digitalBusinesses: ["salt", "hygiene"] })).map((x) => x.dataset)).toEqual(["digital:hygiene"]);
  });
});

describe("pageSources under a business scope", () => {
  it("drops the atl and digital files of businesses out of scope; null keeps them all", async () => {
    const store = await seeded();
    await store.transaction((tx) => applyCatalogChanges(tx, [{ op: "addAtl", name: "Salt Pure", businessSlug: "salt", ownBrands: ["Salt Pure"] }]));
    await publishVersion(store, pub("atl:salt-pure", "salt-atl.xlsx"));
    await publishVersion(store, pub("digital:salt", "salt.xlsx"));
    await publishVersion(store, pub("digital:hygiene", "hyg.xlsx"));
    const keys = async (...a: Parameters<typeof pageSources>) => (await pageSources(...a)).map((x) => x.dataset);
    expect(await keys(store, "home", {})).toEqual(["fy", "atl:lux", "atl:salt-pure", "atl:savlon-soap", "digital:hygiene", "digital:salt"]); // positive control
    expect(await keys(store, "home", {}, null)).toEqual(await keys(store, "home", {}));
    const hyg = { slugs: ["hygiene"], name: "Your businesses" };
    expect(await keys(store, "home", {}, hyg)).toEqual(["fy", "atl:lux", "atl:savlon-soap", "digital:hygiene"]);
    expect(await keys(store, "atl", { atlFirst: "salt-pure" }, hyg)).toEqual(["atl:lux", "atl:savlon-soap"]);
    expect(await keys(store, "atl", {}, { slug: "salt", name: "Salt" })).toEqual(["atl:salt-pure"]);
    expect(await keys(store, "digital-performance", { digitalBusinesses: null }, hyg)).toEqual(["digital:hygiene"]);
    expect(await keys(store, "influencer", { digitalBusinesses: ["salt", "hygiene"] }, { slug: "salt", name: "Salt" })).toEqual(["digital:salt"]);
    expect(await keys(store, "home", {}, { slugs: [], name: "Your businesses" })).toEqual(["fy"]);
  });
});

describe("isHiddenSource", () => {
  it("is true only for a key whose catalog entry is hidden", async () => {
    const store = await seeded();
    expect(await isHiddenSource(store, "atl:lux")).toBe(false);
    expect(await isHiddenSource(store, "atl:no-such")).toBe(false); // unknown: the route's no-file answer
    expect(await isHiddenSource(store, "fy")).toBe(false);
    await setAtlHidden(store, "lux", true);
    await setBusinessHidden(store, "salt", true);
    expect(await isHiddenSource(store, "atl:lux")).toBe(true);
    expect(await isHiddenSource(store, "digital:salt")).toBe(true);
    expect(await isHiddenSource(store, "digital:hygiene")).toBe(false);
  });
});

describe("PAGE_HREF and sourcePages", () => {
  it("maps every download page to its own sidebar page", () => {
    const hrefs = new Set(PRD_PAGES.map((p) => p.href));
    for (const id of DOWNLOAD_PAGE_IDS) expect(hrefs.has(PAGE_HREF[id]), id).toBe(true);
    expect(PAGE_HREF.home).toBe("/");
    expect(PAGE_HREF["channel-press-radio"]).toBe("/channel/press-radio");
    expect(PAGE_HREF["billing-ooh"]).toBe("/billing/ooh");
  });
  it("gives every dataset the pages whose Source Excel menu lists it", async () => {
    const store = await seeded();
    for (const k of ["calendar", "ooh-sites", "billing", "billboard", "digital:salt"]) await publishVersion(store, pub(k, `${k}.xlsx`));
    for (const id of DOWNLOAD_PAGE_IDS) {
      for (const { dataset } of await pageSources(store, id, {})) expect(sourcePages(dataset), `${id} ${dataset}`).toContain(PAGE_HREF[id]);
    }
  });
  it("gives a dataset only its own pages", () => {
    expect(sourcePages("billboard")).toEqual(["/billing/ooh"]);
    expect(sourcePages("calendar")).toEqual(["/calendar"]);
    expect(sourcePages("atl:lux")).toEqual(["/", "/atl"]);
    expect(sourcePages("digital:salt")).toEqual(["/", "/digital-performance", "/influencer"]);
    expect(sourcePages("spend")).toEqual([]);
  });
});
