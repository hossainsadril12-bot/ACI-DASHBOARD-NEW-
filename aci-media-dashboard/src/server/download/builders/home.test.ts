import type { BusinessScope } from "@/lib/business-scope";
import { beforeAll, describe, expect, it } from "vitest";
import { chartProblems } from "@/lib/export/report";
import type { AtlCategory, AtlRow } from "@/lib/ingest/readers/atl";
import { readFy, type FyRow } from "@/lib/ingest/readers/fy";
import { clientFile, hasClientFiles } from "@/lib/ingest/test-workbooks";
import { openWorkbook } from "@/lib/ingest/workbook";
import { fyStartOf } from "@/lib/manual/rules";
import { OOH_SITES_KEY, type OohSite } from "@/lib/ooh/site";
import { digitalSources } from "@/lib/pages/digital";
import { SOURCES } from "@/lib/pages/digital-test-data";
import { homeView } from "@/lib/pages/home";
import { oohSnapshot } from "@/lib/pages/home-ooh";
import { applyCatalogChanges, getCatalog } from "@/store/catalog";
import type { Store } from "@/store/client";
import { publishVersion } from "@/store/datasets";
import { setUsdRate } from "@/store/settings";
import { createTestStore } from "@/store/test-store";
import { homeHasReport, homeReport } from "./home";

const TODAY = "2026-12-03";
const z = (...m: number[]) => [...m, ...Array(12 - m.length).fill(0)];
const FY: FyRow[] = [
  { biz: "Toiletries", b: "Savlon HW", med: "TV", m: z(1, 2, 2.5, 2.8), py: 10 },
  { biz: "Toiletries", b: "Savlon HW", med: "Digital", m: z(0.5, 0, 0.5, 0.5), py: 0 },
  { biz: "Toiletries", b: "Lux", med: "Print", m: z(4), py: 0 },
  { biz: "Hygiene", b: "Angel", med: "OOH", m: z(0, 1), py: 2 },
  { biz: "Hygiene", b: "Angel", med: "TV", m: z(0, 0, 0, 0.7), py: 3 },
];
const row = (b: string, o: Partial<AtlRow> = {}): AtlRow => ({ b, grp: 0, acd: 0, ngrp: 0, sp: 0, sov: 0, soe: 0, reach: 0, spots: 0, cprp: 0, ...o });
const SOAP: AtlCategory = {
  name: "Savlon Soap", biz: "", title: "Savlon Soap", category: "Soap", tg: "Female 25+", pop: 0, own: ["Savlon Soap"], brands: ["Lux", "Savlon Soap"],
  months: { "2026-10": [row("Lux", { grp: 200, ngrp: 200, sp: 6_000_000, sov: 0.5 }), row("Savlon Soap", { grp: 120, ngrp: 120, sp: 2_400_000, sov: 0.3, reach: 0.5, cprp: 20000 })] },
};
const site = (o: Partial<OohSite> & { id: string }): OohSite => ({
  sl: null, location: o.id, city: "", brand: "", size: "", start: "", end: "", cost: null, vendor: "", lat: null, lng: null, photos: [], ...o,
});
const SITES = [
  site({ id: "a", location: "Gulshan 1", brand: "ACI Pure Salt", start: "2026-11-04", end: "2026-12-23", cost: 500000, lat: 23.79, lng: 90.41 }),
  site({ id: "b", location: "Trishal", brand: "Savlon Soap", start: "2026-05-04", end: "2027-05-03", cost: 365000, lat: 24.5826, lng: 90.3948 }),
  site({ id: "e", location: "Mirpur 10", brand: "ACI Pure Salt", start: "2026-12-03", end: "2026-12-03", cost: 1000 }),
];

const publish = (store: Store, datasetKey: string, kind: string, data: unknown, label = datasetKey) =>
  publishVersion(store, { datasetKey, kind, label, source: "upload", summary: {}, data, file: { name: `${label}.xlsx`, bytes: Buffer.from("x") } });
const build = (store: Store, business: BusinessScope = null) =>
  homeReport({ store, business, query: new URLSearchParams(), today: TODAY });
type R = NonNullable<Awaited<ReturnType<typeof build>>>;
const table = (r: R, title: string) => r.tables.find((t) => t.title === title)!;
const heads = (t: { columns: { heading: string }[] }) => t.columns.map((c) => c.heading);

describe("homeHasReport", () => {
  const none = { fy: null, atl: { hasData: false }, digital: { hasData: false } } as unknown as Parameters<typeof homeHasReport>[0];
  it("is true when any of the four parts has data, as the builder's null rule", async () => {
    expect(homeHasReport(none, { hasData: false })).toBe(false);
    expect(homeHasReport(none, { hasData: true })).toBe(true);
    expect(homeHasReport({ ...none, fy: {} as never }, { hasData: false })).toBe(true);
    expect(homeHasReport({ ...none, atl: { hasData: true } as never }, { hasData: false })).toBe(true);
    expect(homeHasReport({ ...none, digital: { hasData: true } as never }, { hasData: false })).toBe(true);
    expect(await build(await createTestStore())).toBeNull();
  });
  it("matches the builder: an OOH dataset alone is a report; an FY file alone is a report", async () => {
    const a = await createTestStore();
    await publish(a, OOH_SITES_KEY, "ooh-sites", SITES);
    expect(await build(a)).not.toBeNull();
    const b = await createTestStore();
    await publish(b, "fy", "fy", FY, "FY 2026-27");
    expect(await build(b)).not.toBeNull();
  });
});

describe("homeReport", () => {
  let store: Store;
  beforeAll(async () => {
    store = await createTestStore();
    await store.transaction((tx) => applyCatalogChanges(tx, [{ op: "addBusiness", name: "Toiletries" }, { op: "addBusiness", name: "Hygiene" }]));
    await setUsdRate(store, 110);
    await publish(store, "fy", "fy", FY, "FY 2026-27");
    await publish(store, "atl:savlon-soap", "atl", SOAP, "Soap");
    await publish(store, "digital:toiletries", "digital", SOURCES[0].data);
    await publish(store, "digital:hygiene", "digital", SOURCES[1].data);
    await publish(store, OOH_SITES_KEY, "ooh-sites", SITES);
    await store.transaction((tx) => applyCatalogChanges(tx, [{ op: "addAtl", name: "Savlon Soap", businessSlug: "toiletries", ownBrands: ["Savlon Soap"] }]));
  });

  async function views(business: BusinessScope = null) {
    const catalog = await getCatalog(store);
    const files = [{ key: "digital:hygiene", data: SOURCES[1].data }, { key: "digital:toiletries", data: SOURCES[0].data }] as never[];
    const view = homeView({
      fy: { rows: FY, fyStart: 2026 }, atl: [{ slug: "savlon-soap", data: SOAP, fileName: "Soap.xlsx" }],
      digital: digitalSources(files, catalog.businesses), digitalFiles: 2, catalog, business, rate: 110,
    });
    return { view, ooh: oohSnapshot({ sites: SITES, catalog, business, today: TODAY }) };
  }

  it("has the page title, the page's subline, and the filters in words", async () => {
    const r = (await build(store))!;
    const { view } = await views();
    expect(r.title).toBe("Home");
    expect(r.subtitle).toBe(view.subline);
    expect(r.business).toBeNull();
    expect(r.filters).toEqual(["Business: All", "FY 2026-27"]);
    expect(r.downloadedOn).toBe(TODAY);
  });
  it("keys are the FY cards, raw: BDT Mn unrounded, the TV share a fraction", async () => {
    const r = (await build(store))!;
    expect(r.keys.map((k) => [k.label, k.value, k.unit, k.kind])).toEqual([
      ["Spend to date", 15.5, "BDT Mn", "dec"],
      ["Oct'26 spend", 4, "BDT Mn", "dec"],
      ["FY 2025-26 full year", 15, "BDT Mn", "dec"],
      ["TV share of spend", 9 / 15.5, "", "pct"],
    ]);
  });
  it("has the tables in page order, with the unit in the heading", async () => {
    const r = (await build(store))!;
    expect(r.tables.map((t) => t.title)).toEqual(["FY spend by month", "Spend by business", "Spend by brand", "ATL snapshot", "Digital snapshot", "OOH snapshot", "Sites ending soon"]);
    expect(heads(table(r, "FY spend by month"))).toEqual(["Month", "TV (BDT Mn)", "Digital (BDT Mn)", "Print (BDT Mn)", "OOH (BDT Mn)", "Total (BDT Mn)"]);
    expect(heads(table(r, "Spend by brand"))).toEqual([
      "Brand", "Business", "TV (BDT Mn)", "Digital (BDT Mn)", "Print (BDT Mn)", "OOH (BDT Mn)", "FY to date (BDT Mn)", "FY 2025-26 full year (BDT Mn)", "% of FY 2025-26",
    ]);
    expect(heads(table(r, "Sites ending soon"))).toEqual(["Location", "Brand", "End date"]);
  });
  it("declares the page's two charts, drawable: media by month, and spend by business or top brands", async () => {
    const r = (await build(store))!;
    expect(chartProblems(r)).toEqual([]);
    expect(r.charts!.map((c) => [c.title, c.unit, c.kind, r.tables[c.table].title])).toEqual([
      ["Monthly spend by media", "BDT Mn", "columns", "FY spend by month"],
      ["Spend by business", "BDT Mn", "bars", "Spend by business"],
    ]);
    // stacked by medium: the series are the media columns, never the Total column
    const m = r.tables[r.charts![0].table];
    expect(r.charts![0].series.map((i) => m.columns[i].heading)).toEqual(["TV (BDT Mn)", "Digital (BDT Mn)", "Print (BDT Mn)", "OOH (BDT Mn)"]);
    expect(table(r, "Spend by business").rows.map((x) => [x.cells[0], Math.round((x.cells[1] as number) * 100) / 100])).toEqual([["Toiletries", 13.8], ["Hygiene", 1.7]]);
    const hyg = (await build(store, { slug: "hygiene", name: "Hygiene" }))!;
    expect(chartProblems(hyg)).toEqual([]);
    expect(hyg.charts!.map((c) => [c.title, hyg.tables[c.table].title])).toEqual([["Monthly spend by media", "FY spend by month"], ["Top brands", "Top brands"]]);
    expect(table(hyg, "Top brands").rows.map((x) => [x.cells[0], Math.round((x.cells[1] as number) * 100) / 100])).toEqual([["Angel", 1.7]]);
  });
  it("the month and brand tables equal the page's, row for row, with two exact values", async () => {
    const r = (await build(store))!;
    const fy = (await views()).view.fy!;
    const m = table(r, "FY spend by month");
    expect(m.rows).toHaveLength(fy.monthly.length);
    fy.monthly.forEach((x, i) => expect(m.rows[i].cells).toEqual([x.label, ...fy.shownMedia.map((n) => x.values[n] ?? 0), x.total]));
    expect(m.rows[3].cells).toEqual(["Oct'26", 2.8 + 0.7, 0.5, 0, 0, 4]); // the page's chart column: 3.50 TV, 0.50 Digital, total 4.00
    const b = table(r, "Spend by brand");
    expect(b.rows).toHaveLength(fy.brands.length);
    expect(b.rows[0].cells.slice(0, 2)).toEqual(["Savlon HW", "Toiletries"]);
    expect(b.rows[0].cells.slice(-3)).toEqual([9.8, 10, 0.98]); // the page's "9.80", "10.00", "98%"
    expect(fy.brands[0]).toMatchObject({ fytd: "9.80", py: "10.00", pct: "98%" });
  });
  it("the snapshots equal the page's figures, each in the column of its kind", async () => {
    const r = (await build(store))!;
    const { view, ooh } = await views();
    const atl = table(r, "ATL snapshot");
    const ctx = (s: { title: string; sub: string }) => (s.sub ? `${s.title} · ${s.sub}` : s.title);
    expect(atl.rows[0].cells).toEqual(["Shows", ctx(view.atl), null, null]);
    expect(String(atl.rows[0].cells[1])).toContain("Savlon Soap");
    expect(table(r, "Digital snapshot").rows[0].cells).toEqual(["Shows", ctx(view.digital), null, null]);
    expect(table(r, "OOH snapshot").rows[0].cells).toEqual(["Shows", ctx(ooh), null, null]);
    expect(String(table(r, "OOH snapshot").rows[0].cells[1])).toContain("FY 2026-27");
    expect(atl.rows.slice(1).map((x) => x.cells)).toEqual([
      ["GRP", null, 120, null], ["SOV", null, null, 0.3], ["1+ reach", null, null, 0.5], ["CPRP (BDT)", null, 20000, null],
    ]);
    expect(view.atl.figures!.map((f) => f.value)).toEqual(["120", "30.0%", "50%", "20,000"]);
    const dig = table(r, "Digital snapshot");
    expect(dig.rows[1].cells[0]).toBe("Spend (BDT Mn)");
    expect(dig.rows[1].cells[2]).toBe(view.digital.figures![0].raw);
    expect(view.digital.figures![0].value).toBe("0.33");
    const o = table(r, "OOH snapshot");
    expect(o.rows.slice(1).map((x) => x.cells[0])).toEqual(ooh.figures!.map((f) => (f.unit ? `${f.label} (${f.unit})` : f.label)));
    expect(o.rows[1].cells).toEqual(["Sites", 3, null, null]);
    const ending = table(r, "Sites ending soon");
    expect(ending.rows.map((x) => x.cells)).toEqual(ooh.endingAll.map((s) => [s.location, s.brand, s.end]));
    expect(ending.rows[0].cells).toEqual(["Mirpur 10", "ACI Pure Salt", "2026-12-03"]);
  });
  it("ATL reach and CPRP are empty cells where the page shows a dash", async () => {
    const s = await createTestStore();
    await s.transaction((tx) => applyCatalogChanges(tx, [{ op: "addBusiness", name: "Toiletries" }]));
    const bare: AtlCategory = { ...SOAP, months: { "2026-10": [row("Savlon Soap", { grp: 120, ngrp: 120, sp: 0, sov: 0.3 })] } };
    await publish(s, "atl:savlon-soap", "atl", bare, "Soap");
    await s.transaction((tx) => applyCatalogChanges(tx, [{ op: "addAtl", name: "Savlon Soap", businessSlug: "toiletries", ownBrands: ["Savlon Soap"] }]));
    const t = table((await build(s))!, "ATL snapshot");
    expect(t.rows.slice(1).map((x) => x.cells)).toEqual([["GRP", null, 120, null], ["SOV", null, null, 0.3], ["1+ reach", null, null, null], ["CPRP (BDT)", null, null, null]]);
  });
  it("a business choice narrows every part", async () => {
    const hyg = { slug: "hygiene", name: "Hygiene" };
    const r = (await build(store, hyg))!;
    expect(r.business).toBe("Hygiene");
    expect(r.filters[0]).toBe("Business: Hygiene");
    expect(table(r, "Spend by brand").rows.map((x) => x.cells[0])).toEqual(["Angel"]);
    expect(table(r, "Spend by brand").rows).toHaveLength(1);
    expect((await build(store))!.keys[0].value).toBeGreaterThan(r.keys[0].value as number);
    expect(r.tables.map((t) => t.title)).not.toContain("ATL snapshot"); // no ATL category for Hygiene: the page shows its message
    expect(r.tables.map((t) => t.title)).not.toContain("OOH snapshot"); // no billboard site for Hygiene: the page shows its message
    expect(r.tables.map((t) => t.title)).not.toContain("Sites ending soon");
    expect((await build(store))!.tables.map((t) => t.title)).toContain("OOH snapshot"); // positive control: All has them
  });
});

describe("homeReport under a set of businesses", () => {
  let store: Store;
  beforeAll(async () => {
    store = await createTestStore();
    await store.transaction((tx) => applyCatalogChanges(tx, [{ op: "addBusiness", name: "Toiletries" }, { op: "addBusiness", name: "Hygiene" }]));
    await setUsdRate(store, 110);
    await publish(store, "fy", "fy", [...FY, { biz: "Foods", b: "Mustard", med: "TV", m: z(9), py: 0 }], "FY 2026-27");
    await publish(store, "digital:toiletries", "digital", SOURCES[0].data);
    await publish(store, "digital:hygiene", "digital", SOURCES[1].data);
  });
  it("only the set's figures; Foods (not on the list) is left out; named Your businesses", async () => {
    const r = (await build(store, { slugs: ["hygiene"], name: "Your businesses" }))!;
    expect(r.business).toBe("Your businesses");
    expect(r.filters[0]).toBe("Business: Your businesses");
    expect(r.keys.find((k) => k.label === "Spend to date")!.value).toBe(1.7);
    expect(table(r, "Spend by brand").rows.map((x) => x.cells[1])).toEqual(["Hygiene"]);
    const both = (await build(store, { slugs: ["hygiene", "toiletries"], name: "Your businesses" }))!;
    expect(both.keys.find((k) => k.label === "Spend to date")!.value).toBe(15.5);
    expect(table(both, "Spend by business").rows.map((x) => x.cells[0])).toEqual(["Toiletries", "Hygiene"]);
    expect((await build(store))!.keys.find((k) => k.label === "Spend to date")!.value).toBe(24.5); // All counts Foods
  });
});

describe.skipIf(!hasClientFiles)("homeReport on his CB media spent report", () => {
  it("has the page's cards and one month row per reported month, and a brand row per brand the page lists", async () => {
    const store = await createTestStore();
    const file = "CB_media_Spent_Report_2026-27_V4_-_Oct_26_Updated_27.10.26.xlsx";
    const read = readFy(openWorkbook(new Uint8Array(clientFile(file))), { fileName: file });
    await publishVersion(store, { datasetKey: "fy", kind: "fy", label: read.label, source: "upload", summary: {}, data: read.data, file: { name: file, bytes: Buffer.from("x") } });
    await store.transaction((tx) => applyCatalogChanges(tx, [...new Set(read.data.map((x) => x.biz))].map((name) => ({ op: "addBusiness" as const, name }))));
    const r = (await build(store))!;
    const catalog = await getCatalog(store);
    const view = homeView({ fy: { rows: read.data, fyStart: fyStartOf({ label: read.label, summary: {} }, new Date()) }, atl: [], digital: [], catalog, business: null, rate: 123 });
    const fy = view.fy!;
    expect(fy.brands.length).toBeGreaterThan(5); // positive control: a real report has many brands
    expect(table(r, "FY spend by month").rows).toHaveLength(fy.monthly.length);
    expect(table(r, "Spend by brand").rows).toHaveLength(fy.brands.length);
    expect(r.keys[0].value).toBe(fy.spendToDate);
    expect(chartProblems(r)).toEqual([]);
    expect(r.charts!.map((c) => [c.title, c.kind, r.tables[c.table].title])).toEqual([
      ["Monthly spend by media", "columns", "FY spend by month"],
      [fy.bars.title, "bars", fy.bars.title],
    ]);
    expect(table(r, fy.bars.title).rows).toHaveLength(fy.bars.items.length);
    const one = [...new Set(read.data.map((x) => x.biz))][0];
    const slug = (await getCatalog(store)).businesses.find((b) => b.name === one)!.slug;
    const rb = (await build(store, { slug, name: one }))!;
    expect(chartProblems(rb)).toEqual([]);
    expect(rb.charts![1].title).toBe("Top brands");
    expect(fy.cards[0].value).toBe(new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(fy.spendToDate));
  });
});
