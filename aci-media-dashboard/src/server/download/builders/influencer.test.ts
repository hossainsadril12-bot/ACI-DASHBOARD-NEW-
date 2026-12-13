import type { BusinessScope } from "@/lib/business-scope";
import { beforeAll, describe, expect, it } from "vitest";
import { chartProblems } from "@/lib/export/report";
import { readDigital } from "@/lib/ingest/readers/digital";
import { clientFile, hasClientFiles } from "@/lib/ingest/test-workbooks";
import { openWorkbook } from "@/lib/ingest/workbook";
import { digitalSources } from "@/lib/pages/digital";
import { SOURCES } from "@/lib/pages/digital-test-data";
import { influencerView, postCells } from "@/lib/pages/influencer";
import { applyCatalogChanges, getCatalog } from "@/store/catalog";
import type { Store } from "@/store/client";
import { publishVersion } from "@/store/datasets";
import { setUsdRate } from "@/store/settings";
import { createTestStore } from "@/store/test-store";
import { influencerHasReport, influencerReport } from "./influencer";

const TODAY = "2026-12-07";
const HIS = [
  ["Toiletries_Business_Digital_Media_Data_FY_26-27.xlsx", "toiletries", "Toiletries"],
  ["Hygiene_Business.xlsx", "hygiene", "Hygiene"],
  ["Salt_Business.xlsx", "salt", "Salt"],
] as const;

const publish = (store: Store, slug: string, data: unknown) =>
  publishVersion(store, { datasetKey: `digital:${slug}`, kind: "digital", label: slug, source: "upload", summary: {}, data });
const build = (store: Store, query = "", business: BusinessScope = null) =>
  influencerReport({ store, business, query: new URLSearchParams(query), today: TODAY });
type R = NonNullable<Awaited<ReturnType<typeof build>>>;
const table = (r: R, title: string) => r.tables.find((t) => t.title === title)!;

async function viewOf(store: Store, files: { key: string; data: never }[], platform: "all" | "Meta" | "YouTube" | "TikTok" = "all", business: BusinessScope = null) {
  const catalog = await getCatalog(store);
  return influencerView({ sources: digitalSources(files, catalog.businesses), files: files.length, brandOf: catalog.brandOf, business, platform, rate: 123 });
}

describe("influencerHasReport", () => {
  it("is true only when the view is not empty, as the builder's null rule", async () => {
    expect(influencerHasReport({ empty: null })).toBe(true);
    for (const e of ["no-data", "none-shown", "no-business"] as const) expect(influencerHasReport({ empty: e })).toBe(false);
    expect(await build(await createTestStore())).toBeNull();
  });
});

describe("influencerReport on synthetic files", () => {
  let store: Store;
  const files = () => [{ key: "digital:hygiene", data: SOURCES[1].data }, { key: "digital:toiletries", data: SOURCES[0].data }] as { key: string; data: never }[];
  beforeAll(async () => {
    store = await createTestStore();
    await store.transaction((tx) => applyCatalogChanges(tx, [{ op: "addBusiness", name: "Toiletries" }, { op: "addBusiness", name: "Hygiene" }]));
    await setUsdRate(store, 123);
    await publish(store, "toiletries", SOURCES[0].data);
    await publish(store, "hygiene", SOURCES[1].data);
  });

  it("has the page title, subtitle with the rate, and the filters in words", async () => {
    const r = (await build(store))!;
    expect(r.title).toBe("Influencer Campaign Performance");
    expect(r.subtitle).toBe("Paid boosting of influencer content · Hygiene and Toiletries · Meta, YouTube, TikTok · spend in BDT Mn (at BDT 123 per USD)");
    expect(r.filters).toEqual(["Business: All", "Platform: All", "USD rate: BDT 123 per USD"]);
    expect(r.tables.map((t) => t.title)).toEqual(["Spend by month", "Spend by brand", "Posts"]);
    expect(table(r, "Spend by month").columns.map((c) => c.heading)).toEqual(["Month", "Meta (BDT Mn)", "YouTube (BDT Mn)", "TikTok (BDT Mn)", "Total (BDT Mn)"]);
    expect(table(r, "Posts").columns.map((c) => c.heading)).toEqual([
      "Brand", "Platform", "Month", "Content", "Spend (BDT Mn)", "Reach", "Views", "CPV (BDT)", "CTR", "Link",
    ]);
  });
  it("lists every post with the page's own values, cell by cell (raw numbers behind the page's text)", async () => {
    const r = (await build(store))!;
    const view = await viewOf(store, files());
    const t = table(r, "Posts");
    expect(t.rows).toHaveLength(view.posts.length);
    expect(view.posts.length).toBe(4);
    view.posts.forEach((p, i) => {
      const c = postCells(p);
      expect(t.rows[i].cells.slice(0, 4)).toEqual([c.brand, c.platform, c.month, c.content]);
      expect(t.rows[i].cells[4]).toBe(p.spendMn);
      expect(t.rows[i].cells[7]).toBe(p.cpv);
    });
    // Two exact values: the biggest post's spend ($10,000 at 123 = 1.23 BDT Mn), and the Spend key.
    expect(t.rows[0].cells[4]).toBeCloseTo(1.23, 6);
    expect(postCells(view.posts[0]).spend).toBe("1.23");
    expect(r.keys.find((k) => k.label === "Spend")).toMatchObject({ unit: "BDT Mn", kind: "dec" });
    expect(r.keys.find((k) => k.label === "Spend")!.value).toBe(view.cards.spendMn);
    expect(view.cards.spendMn).toBeCloseTo((10000 + 2000 + 7000 + 3000) * 123 / 1e6, 6);
  });
  it("Platform narrows the posts and the filter line", async () => {
    const r = (await build(store, "platform=Meta"))!;
    expect(r.filters[1]).toBe("Platform: Meta");
    expect(table(r, "Posts").rows).toHaveLength(2);
    expect((await build(store, "platform=meta"))!.filters[1]).toBe("Platform: All"); // as the page, an unknown value is All
  });
  it("a business choice narrows to its file; Hygiene has no influencer post, so no post table", async () => {
    const toi = (await build(store, "", { slug: "toiletries", name: "Toiletries" }))!;
    expect(toi.business).toBe("Toiletries");
    expect(table(toi, "Posts").rows).toHaveLength(4);
    const hyg = (await build(store, "", { slug: "hygiene", name: "Hygiene" }))!;
    expect(hyg.tables.map((t) => t.title)).not.toContain("Posts");
    expect(hyg.keys.find((k) => k.label === "Influencer posts boosted")!.value).toBe(0);
  });
  it("a set of businesses keeps only the set's files", async () => {
    const toi = (await build(store, "", { slugs: ["toiletries"], name: "Your businesses" }))!;
    expect(toi.business).toBe("Your businesses");
    expect(table(toi, "Posts").rows).toHaveLength(4);
    const hyg = (await build(store, "", { slugs: ["hygiene"], name: "Your businesses" }))!;
    expect(hyg.tables.map((t) => t.title)).not.toContain("Posts");
    expect(await build(store, "", { slugs: ["salt"], name: "Your businesses" })).toBeNull();
  });
});

describe.skipIf(!hasClientFiles)("influencerReport on his three Digital files", () => {
  let store: Store;
  let files: { key: string; data: never }[];
  beforeAll(async () => {
    store = await createTestStore();
    await store.transaction((tx) => applyCatalogChanges(tx, HIS.map(([, , name]) => ({ op: "addBusiness" as const, name }))));
    await setUsdRate(store, 123);
    files = HIS.map(([file, slug, name]) => {
      const wb = openWorkbook(new Uint8Array(clientFile(file)));
      return { key: `digital:${slug}`, data: readDigital(wb, { fileName: file, business: { slug, name }, now: new Date() }).data as never };
    });
    for (const f of files) await publish(store, f.key.slice("digital:".length), f.data);
  });

  it("has one row per influencer post the page lists, and the page's spend", async () => {
    const r = (await build(store))!;
    const view = await viewOf(store, files);
    expect(view.posts.length).toBeGreaterThan(0);
    expect(table(r, "Posts").rows).toHaveLength(view.posts.length);
    expect(r.keys.find((k) => k.label === "Spend")!.value).toBe(view.cards.spendMn);
    table(r, "Posts").rows.forEach((row, i) => expect(row.cells[4]).toBe(view.posts[i].spendMn));
  });
  it("declares the page's two charts, drawable, the platforms stacked and never the Total", async () => {
    const r = (await build(store))!;
    expect(chartProblems(r)).toEqual([]);
    expect(r.charts!.map((c) => [c.title, c.unit, c.kind, r.tables[c.table].title])).toEqual([
      ["Spend by month and platform", "BDT Mn", "columns", "Spend by month"],
      ["Spend by brand", "BDT Mn", "bars", "Spend by brand"],
    ]);
    const m = r.tables[r.charts![0].table];
    expect(r.charts![0].series.map((i) => m.columns[i].heading)).toEqual(["Meta (BDT Mn)", "YouTube (BDT Mn)", "TikTok (BDT Mn)"]);
    for (const [, slug, name] of HIS) expect(chartProblems((await build(store, "", { slug, name }))!)).toEqual([]);
  });
  it("a business choice gives that business's posts, and the businesses add up to All", async () => {
    const all = await viewOf(store, files);
    let total = 0;
    for (const [, slug, name] of HIS) {
      const view = await viewOf(store, files, "all", { slug, name });
      const r = (await build(store, "", { slug, name }))!;
      expect(r.business).toBe(name);
      expect(table(r, "Posts")?.rows.length ?? 0).toBe(view.posts.length);
      total += view.posts.length;
    }
    expect(total).toBe(all.posts.length);
    expect(all.posts.length).toBeGreaterThan(0);
  });
});
