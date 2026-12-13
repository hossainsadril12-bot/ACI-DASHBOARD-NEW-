import type { BusinessScope } from "@/lib/business-scope";
import { beforeAll, describe, expect, it } from "vitest";
import { chartProblems, mainColumnIndexes } from "@/lib/export/report";
import { readDigital } from "@/lib/ingest/readers/digital";
import { clientFile, hasClientFiles } from "@/lib/ingest/test-workbooks";
import { openWorkbook } from "@/lib/ingest/workbook";
import { digitalSources, digitalView, PAGE_ROWS, parseDigitalParams, type DigitalView } from "@/lib/pages/digital";
import { SOURCES } from "@/lib/pages/digital-test-data";
import { applyCatalogChanges, getCatalog } from "@/store/catalog";
import type { Store } from "@/store/client";
import { publishVersion } from "@/store/datasets";
import { createTestStore } from "@/store/test-store";
import { digitalHasReport, digitalReport } from "./digital";

const TODAY = "2026-12-07";
const TOI = { slug: "toiletries", name: "Toiletries" };
const HIS = [
  ["Toiletries_Business_Digital_Media_Data_FY_26-27.xlsx", "toiletries", "Toiletries"],
  ["Hygiene_Business.xlsx", "hygiene", "Hygiene"],
  ["Salt_Business.xlsx", "salt", "Salt"],
] as const;

const publish = (store: Store, slug: string, data: unknown) =>
  publishVersion(store, { datasetKey: `digital:${slug}`, kind: "digital", label: slug, source: "upload", summary: {}, data });
const build = (store: Store, query = "", business: BusinessScope = null) =>
  digitalReport({ store, business, query: new URLSearchParams(query), today: TODAY });
type R = NonNullable<Awaited<ReturnType<typeof build>>>;
const table = (r: R, title: string) => r.tables.find((t) => t.title === title)!;

async function viewOf(store: Store, query: string, business: BusinessScope, files: { key: string; data: never }[]): Promise<DigitalView> {
  const catalog = await getCatalog(store);
  return digitalView({
    sources: digitalSources(files, catalog.businesses), files: files.length, brandOf: catalog.brandOf, business,
    params: { ...parseDigitalParams(Object.fromEntries(new URLSearchParams(query))), all: true },
  });
}

const MAIN: [string, string[]][] = [
  ["Meta", ["Brand", "Business", "Month", "Content Type", "Reach", "Impressions", "CPM (USD)", "Clicks", "CTR", "Spent (USD)"]],
  ["YouTube", ["Brand", "Business", "Month", "Content Type", "Impressions", "CPM (USD)", "TrueView", "Clicks", "CTR", "Spent (USD)"]],
  ["TikTok", ["Brand", "Business", "Month", "Content Type", "Reach", "Impressions", "CPM (USD)", "Clicks", "CTR", "Cost (USD)"]],
];

describe("digitalHasReport", () => {
  it("is true only when the view is not empty, as the builder's null rule", async () => {
    expect(digitalHasReport({ empty: null })).toBe(true);
    for (const e of ["no-data", "none-shown", "no-business"] as const) expect(digitalHasReport({ empty: e })).toBe(false);
    const store = await createTestStore();
    expect(await build(store)).toBeNull();
  });
  it("a file whose business is not in the catalog is not in view: no report, as the page's none-shown", async () => {
    const store = await createTestStore();
    await publish(store, "ghost", SOURCES[0].data);
    expect(await build(store)).toBeNull();
  });
});

describe("digitalReport on synthetic files", () => {
  let store: Store;
  // The store lists the active files by key, so Hygiene comes before Toiletries, on the page and here.
  const files = () => [{ key: "digital:hygiene", data: SOURCES[1].data }, { key: "digital:toiletries", data: SOURCES[0].data }] as { key: string; data: never }[];
  beforeAll(async () => {
    store = await createTestStore();
    await store.transaction((tx) => applyCatalogChanges(tx, [{ op: "addBusiness", name: "Toiletries" }, { op: "addBusiness", name: "Hygiene" }]));
    await publish(store, "toiletries", SOURCES[0].data);
    await publish(store, "hygiene", SOURCES[1].data);
  });

  it("has the page title, subtitle, filters in words and the cards in USD", async () => {
    const r = (await build(store))!;
    expect(r.title).toBe("Digital Media Performance");
    expect(r.subtitle).toBe("Hygiene and Toiletries business · Meta (Facebook, Instagram), YouTube and TikTok · spend in USD");
    expect(r.filters).toEqual(["Business: All", "Platform: All", "Brand: All", "Month: All"]);
    expect(r.keys.find((k) => k.label === "Spend")).toEqual({ label: "Spend", value: 52000, unit: "USD", kind: "dec" });
    expect(r.keys.find((k) => k.label === "Ads / placements")!.value).toBe(7);
    expect(r.keys.find((k) => k.label === "CTR")!.kind).toBe("pct");
  });
  it("has the tables in page order, with the unit in the heading", async () => {
    const r = (await build(store))!;
    expect(r.tables.map((t) => t.title)).toEqual(["Spend by month", "Spend by business", "Meta", "YouTube", "TikTok"]);
    expect(table(r, "Spend by month").columns.map((c) => c.heading)).toEqual(["Month", "Meta (USD)", "YouTube (USD)", "TikTok (USD)", "Total (USD)"]);
    const meta = table(r, "Meta");
    expect(meta.columns.map((c) => c.heading).slice(0, 4)).toEqual(["Brand", "Business", "Month", "Content Type"]);
    const h = (n: string) => meta.columns.findIndex((c) => c.heading === n);
    expect(h("Spent (USD)")).toBeGreaterThan(0);
    expect(h("CPM (USD)")).toBeGreaterThan(0); // his "CPM" heading gets the unit
    expect(meta.columns[h("Spent (USD)")].kind).toBe("dec");
    expect(meta.columns[h("CTR")].kind).toBe("pct");
    expect(meta.columns[h("Reach")].kind).toBe("int");
  });
  it("declares the page's two charts, drawable, and the main columns of the platform tables", async () => {
    const r = (await build(store))!;
    expect(chartProblems(r)).toEqual([]);
    expect(r.charts!.map((c) => [c.title, c.unit, c.kind, r.tables[c.table].title])).toEqual([
      ["Spend by month and platform", "USD", "columns", "Spend by month"],
      ["Spend by business", "USD", "bars", "Spend by business"],
    ]);
    const m = r.tables[r.charts![0].table];
    expect(r.charts![0].series.map((i) => m.columns[i].heading)).toEqual(["Meta (USD)", "YouTube (USD)", "TikTok (USD)"]);
    const toi = (await build(store, "", TOI))!;
    expect(toi.charts!.map((c) => [c.title, toi.tables[c.table].title])).toEqual([["Spend by month and platform", "Spend by month"], ["Spend by brand", "Spend by brand"]]);
    expect(chartProblems(toi)).toEqual([]);
    for (const [name, main] of MAIN) {
      const t = table(r, name);
      expect(t.main).toEqual(main);
      expect(mainColumnIndexes(t)).toHaveLength(10);
    }
  });
  it("two values equal what the page shows: the first Meta row's spend and the Total row", async () => {
    const r = (await build(store))!;
    const view = await viewOf(store, "", null, files());
    const meta = table(r, "Meta");
    const metaView = view.tables.find((t) => t.platform === "Meta")!;
    const si = meta.columns.findIndex((c) => c.heading === "Spent (USD)");
    expect(meta.rows[0].cells[si]).toBe(20000); // the page's "$20,000.00" (Hygiene's file is first)
    expect(metaView.rows[0].cells[metaView.columns.indexOf("Spent (USD)")].text).toBe("$20,000.00");
    const total = meta.rows.at(-1)!;
    expect(total.total).toBe(true);
    expect(total.cells[0]).toBe("Total");
    expect(total.cells[si]).toBe(42000); // the page's "$42,000.00"
    expect(metaView.totalCells[metaView.columns.indexOf("Spent (USD)")]).toBe("$42,000.00");
  });
  it("has a row for every page row, cell by cell, the brand name as the page prints it", async () => {
    const r = (await build(store))!;
    const view = await viewOf(store, "", null, files());
    for (const t of view.tables) {
      const rt = table(r, t.platform);
      expect(rt.rows).toHaveLength(t.rows.length + 1);
      t.rows.forEach((row, i) => {
        expect(rt.rows[i].cells[0]).toBe(row.cells[0].text);
        expect(rt.rows[i].cells[1]).toBe(row.business);
        expect(rt.rows[i].cells[2]).toBe(row.cells[1].text);
      });
    }
    const link = table(r, "Meta").columns.findIndex((c) => c.heading === "Content Link");
    expect(table(r, "Meta").rows[1].cells[link]).toBe("https://www.facebook.com/reel/1"); // the whole address, not the page's shortened text
  });
  it("forces every row: a table over the page's 50 rows is whole, whatever the query says", async () => {
    const many = await createTestStore();
    await many.transaction((tx) => applyCatalogChanges(tx, [{ op: "addBusiness", name: "Toiletries" }]));
    const ads = Array.from({ length: PAGE_ROWS + 5 }, (_, i) => SOURCES[0].data.raw.Meta[i % SOURCES[0].data.raw.Meta.length]);
    await publish(many, "toiletries", { dig: SOURCES[0].data.dig, raw: { ...SOURCES[0].data.raw, Meta: ads } });
    for (const q of ["", "all=0", "all=1"]) {
      const r = (await build(many, q))!;
      expect(table(r, "Meta").rows).toHaveLength(PAGE_ROWS + 5 + 1);
    }
  });
  it("the filters narrow: Platform picks the one table, Brand and Month follow the page", async () => {
    const meta = (await build(store, "platform=Meta"))!;
    expect(meta.tables.map((t) => t.title)).toEqual(["Spend by month", "Spend by business", "Meta"]);
    expect(meta.filters[1]).toBe("Platform: Meta");
    const brand = (await build(store, "brand=Savlon+Soap"))!;
    expect(brand.filters[2]).toBe("Brand: Savlon Soap");
    expect(table(brand, "Meta").rows).toHaveLength(2 + 1);
    const month = (await build(store, "month=2026-09"))!;
    expect(month.filters[3]).toBe("Month: Sep'26");
    expect(month.tables.map((t) => t.title)).toContain("TikTok");
    expect(month.tables.map((t) => t.title)).not.toContain("Meta");
  });
  it("a business choice narrows to its file, and the table has no Business column", async () => {
    const r = (await build(store, "", TOI))!;
    expect(r.business).toBe("Toiletries");
    expect(r.filters[0]).toBe("Business: Toiletries");
    expect(table(r, "Meta").rows.length).toBe(5 - 1 + 1); // Toiletries has 4 Meta rows (Hygiene's one is out), plus Total
    expect(table(r, "Meta").columns.map((c) => c.heading)).not.toContain("Business");
    expect(r.tables.map((t) => t.title)).toContain("Spend by brand");
  });
  it("a set of businesses keeps only the set's files and still names the business under each row", async () => {
    const r = (await build(store, "", { slugs: ["hygiene"], name: "Your businesses" }))!;
    expect(r.business).toBe("Your businesses");
    expect(r.filters[0]).toBe("Business: Your businesses");
    expect(table(r, "Meta").rows.length).toBe(1 + 1); // Hygiene's one Meta row, plus Total
    expect(table(r, "Meta").columns.map((c) => c.heading)).toContain("Business");
    expect(r.keys.find((k) => k.label === "Spend")!.value).toBe(20000);
    expect(await build(store, "", { slugs: ["salt"], name: "Your businesses" })).toBeNull();
  });
});

describe.skipIf(!hasClientFiles)("digitalReport on his three Digital files", () => {
  let store: Store;
  let files: { key: string; data: never }[];
  beforeAll(async () => {
    store = await createTestStore();
    await store.transaction((tx) => applyCatalogChanges(tx, HIS.map(([, , name]) => ({ op: "addBusiness" as const, name }))));
    files = HIS.map(([file, slug, name]) => {
      const wb = openWorkbook(new Uint8Array(clientFile(file)));
      return { key: `digital:${slug}`, data: readDigital(wb, { fileName: file, business: { slug, name }, now: new Date() }).data as never };
    });
    for (const f of files) await publish(store, f.key.slice("digital:".length), f.data);
  });

  it("lists every row of every platform, as many as the page's Show all", async () => {
    const r = (await build(store))!;
    const view = await viewOf(store, "", null, files);
    for (const t of view.tables) {
      if (t.count === 0) continue;
      expect(table(r, t.platform).rows).toHaveLength(t.count + 1);
    }
    const metaRows = files.reduce((n, f) => n + (f.data as { raw: { Meta: unknown[] } }).raw.Meta.length, 0);
    expect(table(r, "Meta").rows).toHaveLength(metaRows + 1);
    expect(metaRows).toBeGreaterThan(PAGE_ROWS); // positive control: the page would have cut this table
  });
  it("the Meta total and the Spend key equal the page's figures", async () => {
    const r = (await build(store))!;
    const view = await viewOf(store, "", null, files);
    const meta = table(r, "Meta");
    const mv = view.tables.find((t) => t.platform === "Meta")!;
    const si = mv.columns.indexOf("Spent (USD)");
    expect(meta.rows.at(-1)!.cells.find((_, i) => meta.columns[i].heading === "Spent (USD)")).toBe(mv.total[si]);
    expect(r.keys.find((k) => k.label === "Spend")!.value).toBe(view.cards.spend);
  });
  it("declares the page's charts and the main columns, all of which exist in his tables", async () => {
    const r = (await build(store))!;
    expect(chartProblems(r)).toEqual([]);
    expect(r.charts!.map((c) => [c.title, c.kind, r.tables[c.table].title])).toEqual([
      ["Spend by month and platform", "columns", "Spend by month"],
      ["Spend by business", "bars", "Spend by business"],
    ]);
    for (const [name, main] of MAIN) {
      const t = table(r, name);
      expect(t.main).toEqual(main);
      expect(mainColumnIndexes(t)).toHaveLength(10);
    }
    const salt = (await build(store, "", { slug: "salt", name: "Salt" }))!;
    expect(chartProblems(salt)).toEqual([]);
    expect(salt.charts![1].title).toBe("Spend by brand");
    for (const [name, main] of MAIN) {
      const t = salt.tables.find((x) => x.title === name);
      if (t) expect(mainColumnIndexes(t).map((i) => t.columns[i].heading)).toEqual(main.filter((h) => h !== "Business"));
    }
  });
  it("a business choice narrows the rows", async () => {
    const all = (await build(store))!;
    const salt = (await build(store, "", { slug: "salt", name: "Salt" }))!;
    expect(table(salt, "Meta").rows.length).toBeGreaterThan(1);
    expect(table(salt, "Meta").rows.length).toBeLessThan(table(all, "Meta").rows.length);
  });
});
