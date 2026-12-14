import type { BusinessScope } from "@/lib/business-scope";
import { beforeAll, describe, expect, it } from "vitest";
import { chartProblems } from "@/lib/export/report";
import { ATL_CATEGORIES, atlBrands, readAtl, readAtlTitle, type AtlCategory, type AtlRow } from "@/lib/ingest/readers/atl";
import { suggestAtlCategory, suggestOwnBrands } from "@/lib/ingest/suggestions";
import { clientFiles, hasClientFiles } from "@/lib/ingest/test-workbooks";
import { openWorkbook } from "@/lib/ingest/workbook";
import { atlSubtitle, atlView, parseAtlParams, type AtlSource } from "@/lib/pages/atl";
import { applyCatalogChanges, getCatalog } from "@/store/catalog";
import type { Store } from "@/store/client";
import { setCompetitorHidden } from "@/store/competitors";
import { publishVersion } from "@/store/datasets";
import { createTestStore } from "@/store/test-store";
import { atlHasReport, atlReport } from "./atl";

const TODAY = "2026-12-07";
const row = (b: string, o: Partial<AtlRow> = {}): AtlRow => ({ b, grp: 0, acd: 0, ngrp: 0, sp: 0, sov: 0, soe: 0, reach: 0, spots: 0, cprp: 0, ...o });
const cat = (name: string, own: string[], brands: string[], months: Record<string, AtlRow[]>, top: Partial<AtlCategory> = {}): AtlCategory =>
  ({ name, biz: "", title: name, category: "", tg: "", pop: 0, own, brands, months, ...top });

const SOAP = cat("Savlon Soap", ["Savlon Soap"], ["Lux", "Septex", "Savlon Soap"], {
  "2026-09": [
    row("Lux", { grp: 40, ngrp: 40, sp: 1_000_000, sov: 0.4, soe: 0.5 }),
    row("Savlon Soap", { grp: 60, ngrp: 60, sp: 1_000_000, sov: 0.6, soe: 0.5, acd: 15, reach: 0.4, spots: 30, cprp: 16667 }),
  ],
  "2026-10": [
    row("Lux", { grp: 200, ngrp: 200, sp: 6_000_000, sov: 0.5, soe: 0.6, acd: 20, reach: 0.7, spots: 100, cprp: 30000 }),
    row("Septex", { grp: 100, ngrp: 100, sp: 2_000_000, sov: 0.25, soe: 0.2, acd: 10, reach: 0.3, spots: 40, cprp: 20000 }),
    row("Savlon Soap", { grp: 100, ngrp: 100, sp: 2_000_000, sov: 0.25, soe: 0.2, acd: 10, reach: 0.5, spots: 50, cprp: 20000 }),
  ],
}, { category: "Soap", tg: "Female 25+" });
const FREEDOM = cat("Freedom", ["Freedom"], ["Freedom"], { "2026-10": [row("Freedom", { grp: 5, ngrp: 5, sp: 100_000, sov: 1, soe: 1, reach: 0.2, spots: 4, cprp: 20000, acd: 10 })] });

const publish = (store: Store, slug: string, data: AtlCategory, fileName: string) =>
  publishVersion(store, { datasetKey: `atl:${slug}`, kind: "atl", label: slug, source: "upload", summary: {}, data, file: { name: fileName, bytes: Buffer.from("x") } });
const build = (store: Store, query = "", business: BusinessScope = null) =>
  atlReport({ store, business, query: new URLSearchParams(query), today: TODAY });
type R = NonNullable<Awaited<ReturnType<typeof build>>>;
const table = (r: R, title: string) => r.tables.find((t) => t.title === title)!;
const heads = (t: { columns: { heading: string }[] }) => t.columns.map((c) => c.heading);

async function viewOf(store: Store, sources: AtlSource[], query = "", business: BusinessScope = null) {
  const catalog = await getCatalog(store);
  return atlView({ sources, catalog, business, params: parseAtlParams(Object.fromEntries(new URLSearchParams(query))) });
}

describe("atlHasReport", () => {
  it("is true only with a category in view, as the builder's null rule", async () => {
    expect(atlHasReport({ empty: null, detail: {} as never })).toBe(true);
    expect(atlHasReport({ empty: "no-data", detail: null })).toBe(false);
    expect(atlHasReport({ empty: "no-business", detail: null })).toBe(false);
    expect(atlHasReport({ empty: null, detail: null })).toBe(false);
    expect(await build(await createTestStore())).toBeNull();
  });
  it("a business with no category gives no report, as the page's empty state", async () => {
    const store = await createTestStore();
    await store.transaction((tx) => applyCatalogChanges(tx, [{ op: "addBusiness", name: "Toiletries" }, { op: "addBusiness", name: "Hygiene" }, { op: "addAtl", name: "Savlon Soap", businessSlug: "toiletries", ownBrands: ["Savlon Soap"] }]));
    await publish(store, "savlon-soap", SOAP, "1._Soap.xlsx");
    expect(await build(store, "", { slug: "hygiene", name: "Hygiene" })).toBeNull();
    expect(await build(store, "", { slug: "toiletries", name: "Toiletries" })).not.toBeNull();
  });
});

describe("atlReport on synthetic categories", () => {
  let store: Store;
  let sources: AtlSource[];
  beforeAll(async () => {
    store = await createTestStore();
    await store.transaction((tx) => applyCatalogChanges(tx, [
      { op: "addBusiness", name: "Toiletries" }, { op: "addBusiness", name: "Hygiene" },
      { op: "addAtl", name: "Savlon Soap", businessSlug: "toiletries", ownBrands: ["Savlon Soap"] },
      { op: "addAtl", name: "Freedom", businessSlug: "hygiene", ownBrands: ["Freedom"] },
    ]));
    await publish(store, "savlon-soap", SOAP, "1._Soap.xlsx");
    await publish(store, "freedom", FREEDOM, "2._Freedom.xlsx");
    sources = [{ slug: "savlon-soap", data: SOAP, fileName: "1._Soap.xlsx" }, { slug: "freedom", data: FREEDOM, fileName: "2._Freedom.xlsx" }];
  });

  // The page opens the first category in business order (Hygiene before Toiletries), so these tests name Savlon Soap.
  const SOAP_Q = "cat=savlon-soap";
  it("has the page title, subtitle and the filters in words", async () => {
    const r = (await build(store, SOAP_Q))!;
    expect(r.title).toBe("ATL Media Performance");
    expect(r.subtitle).toBe(atlSubtitle(2));
    expect(r.business).toBeNull();
    expect(r.filters).toEqual(["Business: All", "Overview month: Oct'26", "Category: Savlon Soap", "Detail month: Oct'26", "Focus brand: Savlon Soap"]);
  });
  it("keys are the detail cards of the category in view, raw: shares as fractions, spend in BDT Mn", async () => {
    const r = (await build(store, SOAP_Q))!;
    expect(r.keys.map((k) => [k.label, k.value, k.unit, k.kind])).toEqual([
      ["GRP", 100, "", "int"],
      ["Spend", 2, "BDT Mn", "dec"],
      ["Share of voice", 0.25, "", "pct"],
      ["Share of spend (SOE)", 0.2, "", "pct"],
      ["1+ reach", 0.5, "", "pct"],
      ["CPRP", 20000, "BDT", "int"],
    ]);
  });
  it("has the five tables, named for the category, with units in the headings", async () => {
    const r = (await build(store, SOAP_Q))!;
    expect(r.tables.map((t) => t.title)).toEqual(["Categories", "Savlon Soap GRP by month", "Savlon Soap SOV by month", "Savlon Soap competitive set", "Savlon Soap ranking"]);
    expect(heads(table(r, "Categories"))).toEqual([
      "Category (our brand)", "Business", "Status", "GRP", "Spend (BDT Mn)", "SOV", "SOE", "SOV rank", "Brands on air", "Category leader", "Leader SOV", "Category spend (BDT Mn)",
    ]);
    expect(heads(table(r, "Savlon Soap competitive set"))).toEqual(["Brand", "ACI", "GRP", "ACD (s)", "Spend (BDT Mn)", "SOV", "SOE", "1+ reach", "Spots", "CPRP (BDT)"]);
  });
  it("matches the page row for row and cell for cell, with two exact values", async () => {
    const r = (await build(store, SOAP_Q))!;
    const view = await viewOf(store, sources, SOAP_Q);
    const d = view.detail!;
    const cats = table(r, "Categories");
    expect(cats.rows).toHaveLength(view.overview.rows.length);
    expect(cats.rows.map((x) => x.cells[0])).toEqual(["Freedom", "Savlon Soap"]);
    expect(cats.rows[1].cells.slice(0, 5)).toEqual(["Savlon Soap", "Toiletries", "On air", 100, 2]); // the page's "100" and "2.00"
    const set = table(r, "Savlon Soap competitive set");
    expect(set.rows).toHaveLength(d.set.length + 1);
    d.set.forEach((s, i) => expect(set.rows[i].cells.slice(0, 1).concat(set.rows[i].cells[2], set.rows[i].cells[5])).toEqual([s.name, s.grp, s.sov]));
    expect(set.rows[0].cells[0]).toBe("Lux"); // sorted by GRP, as the page
    const total = set.rows.at(-1)!;
    expect(total.total).toBe(true);
    expect([total.cells[0], total.cells[2], total.cells[4], total.cells[5], total.cells[6]]).toEqual(["Total", 400, 10, 1, 1]); // the page's total row
    expect(table(r, "Savlon Soap ranking").rows.map((x) => x.cells[1])).toEqual(d.ranking.map((x) => x.name));
    const grp = table(r, "Savlon Soap GRP by month");
    expect(grp.rows.map((x) => x.cells)).toEqual(d.grpSeries.map((p) => [p.label, p.grp]));
    const sov = table(r, "Savlon Soap SOV by month");
    expect(heads(sov)).toEqual(["Month", ...d.sovLines.map((l) => `${l.name} SOV`)]);
    expect(sov.rows).toHaveLength(d.sovLines[0].points.length);
  });
  it("declares the page's two detail charts, drawable: GRP columns and the SOV lines", async () => {
    const r = (await build(store, SOAP_Q))!;
    expect(chartProblems(r)).toEqual([]);
    expect(r.charts!.map((c) => [c.title, c.unit, c.kind, r.tables[c.table].title])).toEqual([
      ["Savlon Soap · GRP by month", "GRP", "columns", "Savlon Soap GRP by month"],
      ["Share of voice vs top spenders", "% of category NGRP", "lines", "Savlon Soap SOV by month"],
    ]);
    const sov = r.tables[r.charts![1].table];
    expect(r.charts![1].series.map((i) => sov.columns[i].heading)).toEqual(sov.columns.slice(1).map((c) => c.heading));
    const lux = (await build(store, `${SOAP_Q}&focus=Lux`))!;
    expect(lux.charts![0].title).toBe("Lux · GRP by month");
  });
  it("with no category in view there is no report, so no ATL detail charts", async () => {
    const empty = await createTestStore();
    await empty.transaction((tx) => applyCatalogChanges(tx, [{ op: "addBusiness", name: "Hygiene" }]));
    expect(await build(empty)).toBeNull();
  });
  it("follows the category, detail month and focus the page was showing", async () => {
    const r = (await build(store, "cat=freedom"))!;
    expect(r.filters).toContain("Category: Freedom");
    expect(r.tables.map((t) => t.title)).toContain("Freedom GRP by month");
    const sept = (await build(store, `${SOAP_Q}&cmonth=2026-09`))!;
    expect(sept.filters).toContain("Detail month: Sep'26");
    expect(sept.keys.find((k) => k.label === "GRP")!.value).toBe(60);
    const focus = (await build(store, `${SOAP_Q}&focus=Lux`))!;
    expect(focus.filters).toContain("Focus brand: Lux");
    expect(focus.keys.find((k) => k.label === "GRP")!.value).toBe(200);
  });
  it("a business choice narrows the categories (and the menu's first source follows the category in view)", async () => {
    const r = (await build(store, "", { slug: "hygiene", name: "Hygiene" }))!;
    expect(r.business).toBe("Hygiene");
    expect(r.filters[0]).toBe("Business: Hygiene");
    expect(table(r, "Categories").rows).toHaveLength(1);
    expect(r.subtitle).toBe(atlSubtitle(1));
    expect((await viewOf(store, sources, "", { slug: "hygiene", name: "Hygiene" })).detail!.slug).toBe("freedom");
  });
});

describe("atlReport with a hidden competitor ahead of us", () => {
  it("the ranking table's Rank is the real SOV rank (hidden brands counted), as the Categories table's SOV rank", async () => {
    const store = await createTestStore();
    await store.transaction((tx) => applyCatalogChanges(tx, [
      { op: "addBusiness", name: "Toiletries" },
      { op: "addAtl", name: "Savlon Soap", businessSlug: "toiletries", ownBrands: ["Savlon Soap"] },
      { op: "addCompetitors", atlName: "Savlon Soap", names: ["Lux", "Septex"] },
    ]));
    const lux = (await getCatalog(store)).competitorOf("savlon-soap", "Lux")!;
    await setCompetitorHidden(store, lux.id, true);
    await publish(store, "savlon-soap", SOAP, "1._Soap.xlsx");
    const r = (await build(store, "cat=savlon-soap"))!;
    const ours = table(r, "Categories").rows.find((x) => x.cells[0] === "Savlon Soap")!;
    expect(ours.cells[7]).toBe(3); // Lux (hidden) and Septex (tied, higher in the sheet) are ahead
    const ranking = table(r, "Savlon Soap ranking").rows.map((x) => [x.cells[0], x.cells[1]]);
    expect(ranking).toEqual([[2, "Septex"], [3, "Savlon Soap"]]);
  });
});

describe("atlReport under a set of businesses", () => {
  let store: Store;
  beforeAll(async () => {
    store = await createTestStore();
    await store.transaction((tx) => applyCatalogChanges(tx, [
      { op: "addBusiness", name: "Toiletries" }, { op: "addBusiness", name: "Hygiene" },
      { op: "addAtl", name: "Savlon Soap", businessSlug: "toiletries", ownBrands: ["Savlon Soap"] },
      { op: "addAtl", name: "Freedom", businessSlug: "hygiene", ownBrands: ["Freedom"] },
    ]));
    await publish(store, "savlon-soap", SOAP, "1._Soap.xlsx");
    await publish(store, "freedom", FREEDOM, "2._Freedom.xlsx");
  });
  it("lists only the set's categories and names the set", async () => {
    const r = (await build(store, "", { slugs: ["hygiene"], name: "Your businesses" }))!;
    expect(r.business).toBe("Your businesses");
    expect(r.filters[0]).toBe("Business: Your businesses");
    expect(table(r, "Categories").rows).toHaveLength(1);
    expect(table((await build(store))!, "Categories").rows).toHaveLength(2); // positive control
  });
  it("a set with none of the categories' businesses gives no report", async () => {
    expect(await build(store, "", { slugs: ["salt"], name: "Your businesses" })).toBeNull();
  });
});

describe.skipIf(!hasClientFiles)("atlReport on his 13 TV category files", () => {
  let store: Store;
  let sources: AtlSource[];
  beforeAll(async () => {
    store = await createTestStore();
    const read = clientFiles().filter((f) => f.rel.startsWith("atl/")).map((f) => {
      const wb = openWorkbook(new Uint8Array(f.bytes));
      const title = readAtlTitle(wb);
      const c = ATL_CATEGORIES.find((x) => x[1] === suggestAtlCategory(title)!.name)!;
      const ctx = { fileName: "x.xlsx", atlCategory: { slug: c[0], name: c[1], business: c[2], ownBrands: suggestOwnBrands(title, atlBrands(wb)) } };
      return { data: readAtl(wb, ctx).data, fileName: f.rel.slice(4), biz: c[2], own: ctx.atlCategory.ownBrands };
    });
    await store.transaction((tx) => applyCatalogChanges(tx, [...new Set(read.map((x) => x.biz))].map((name) => ({ op: "addBusiness" as const, name }))));
    const businesses = (await getCatalog(store)).businesses;
    await store.transaction((tx) => applyCatalogChanges(tx, read.map((x) => ({ op: "addAtl" as const, name: x.data.name, businessSlug: businesses.find((b) => b.name === x.biz)!.slug, ownBrands: x.own }))));
    const catalog = await getCatalog(store);
    sources = [];
    for (const x of read) {
      const slug = catalog.atl.find((a) => a.name === x.data.name)!.slug;
      await publish(store, slug, x.data, x.fileName);
      sources.push({ slug, data: x.data, fileName: x.fileName });
    }
  });

  it("lists the 13 categories like the page's overview and the open category's set row for row", async () => {
    const r = (await build(store))!;
    const view = await viewOf(store, sources);
    expect(table(r, "Categories").rows).toHaveLength(13);
    expect(table(r, "Categories").rows.map((x) => x.cells[0])).toEqual(view.overview.rows.map((x) => x.own?.name ?? x.name));
    const d = view.detail!;
    expect(table(r, `${d.title} competitive set`).rows).toHaveLength(d.set.length + 1);
    expect(table(r, `${d.title} ranking`).rows).toHaveLength(d.ranking.length);
  });
  it("declares the two detail charts of the open category, drawable", async () => {
    const r = (await build(store))!;
    const d = (await viewOf(store, sources)).detail!;
    expect(chartProblems(r)).toEqual([]);
    expect(r.charts!.map((c) => [c.title, c.kind, r.tables[c.table].title])).toEqual([
      [`${d.focus.label} · GRP by month`, "columns", `${d.title} GRP by month`],
      ["Share of voice vs top spenders", "lines", `${d.title} SOV by month`],
    ]);
  });
  it("a business choice narrows to its categories", async () => {
    const all = (await build(store))!;
    const one = (await build(store, "", { slug: "toiletries", name: "Toiletries" }))!;
    expect(table(one, "Categories").rows.length).toBeGreaterThan(0);
    expect(table(one, "Categories").rows.length).toBeLessThan(table(all, "Categories").rows.length);
  });
});
