import type { BusinessScope } from "@/lib/business-scope";
import { beforeAll, describe, expect, it } from "vitest";
import { chartProblems, mainColumnIndexes } from "@/lib/export/report";
import { clientFile, hasClientFiles } from "@/lib/ingest/test-workbooks";
import { openWorkbook } from "@/lib/ingest/workbook";
import { readOohSites } from "@/lib/ingest/readers/ooh-sites";
import { OOH_SITES_KEY, siteFromRow, type OohSite } from "@/lib/ooh/site";
import { oohView, parseOohParams } from "@/lib/pages/ooh";
import { createBrand, createBusiness, getCatalog } from "@/store/catalog";
import type { Store } from "@/store/client";
import { publishVersion } from "@/store/datasets";
import { createTestStore } from "@/store/test-store";
import { oohHasReport, oohReport } from "./ooh";

const MASTER = "ACI_CB_Media_Billboard_Master_Sheet_02_Nov_Updated_2026.xlsx";
const TODAY = "2026-12-07";

describe("oohHasReport", () => {
  it("is true only with at least one site, as the builder's null rule", () => {
    expect(oohHasReport(null)).toBe(false);
    expect(oohHasReport(undefined)).toBe(false);
    expect(oohHasReport({ data: [] })).toBe(false);
    expect(oohHasReport({ data: [{}] })).toBe(true);
  });
  it("matches the builder: a version with no sites gives no report", async () => {
    const store = await createTestStore();
    await publishVersion(store, { datasetKey: OOH_SITES_KEY, kind: "ooh-sites", label: "empty", source: "upload", summary: {}, data: [] });
    expect(await oohReport({ store, business: null, query: new URLSearchParams(), today: TODAY })).toBeNull();
  });
});

describe("oohReport on an empty store", () => {
  it("is null when there are no sites", async () => {
    const store = await createTestStore();
    expect(await oohReport({ store, business: null, query: new URLSearchParams(), today: TODAY })).toBeNull();
  });
});

describe.skipIf(!hasClientFiles)("oohReport on his Billboard master sheet", () => {
  let store: Store;
  let sites: OohSite[];
  beforeAll(async () => {
    store = await createTestStore();
    await createBusiness(store, "Salt");
    await createBrand(store, "salt", "ACI Pure Salt");
    const read = readOohSites(openWorkbook(new Uint8Array(clientFile(MASTER))));
    sites = read.data.map((r, i) => siteFromRow(r, `s${i + 1}`));
    await publishVersion(store, { datasetKey: OOH_SITES_KEY, kind: "ooh-sites", label: read.label, source: "upload", summary: {}, data: sites });
  });
  const build = (query: string, business: BusinessScope = null) =>
    oohReport({ store, business, query: new URLSearchParams(query), today: TODAY });
  type R = NonNullable<Awaited<ReturnType<typeof build>>>;
  const table = (r: R, title: string) => r.tables.find((t) => t.title === title)!;

  it("has the page title, subtitle and the filters in words", async () => {
    const r = (await build("fy=2027"))!;
    expect(r.title).toBe("OOH Media Performance");
    expect(r.subtitle).toBe("Billboard sites, map and out-of-home spend · BDT Mn");
    expect(r.business).toBeNull();
    expect(r.filters).toEqual(["Business: All", "FY 2027-28"]);
    expect(r.downloadedOn).toBe(TODAY);
    expect((await build(""))!.filters[1]).toBe("FY 2026-27");
  });
  it("lists every site with the 16 headings, SL 1 first, status from four words, no photo or pin column", async () => {
    const t = table((await build(""))!, "All billboard sites");
    expect(t.rows).toHaveLength(40);
    expect(t.columns.map((c) => c.heading)).toEqual([
      "SL", "Location", "City", "Division", "Brand", "Size / format", "Vendor", "Business", "Status", "Start", "End",
      "Contract cost (BDT)", "Per month (BDT)", "FY 2026-27 (BDT)", "Latitude", "Longitude",
    ]);
    expect(t.rows[0].cells[0]).toBe(1);
    expect(t.columns[0].kind).toBe("serial");
    const si = t.columns.findIndex((c) => c.heading === "Status");
    for (const row of t.rows) {
      expect(["Live", "Upcoming", "Ended", "No dates"]).toContain(row.cells[si]);
      expect(row.cells).toHaveLength(16);
    }
  });
  it("a cost cell equals the page's value for that site", async () => {
    const r = (await build(""))!;
    const view = oohView({ sites, catalog: await getCatalog(store), business: null, fy: null, params: parseOohParams({}), today: TODAY });
    const t = table(r, "All billboard sites");
    const ci = t.columns.findIndex((c) => c.heading === "Contract cost (BDT)");
    const fi = t.columns.findIndex((c) => c.heading === "FY 2026-27 (BDT)");
    const asText = (v: unknown) => (typeof v === "number" ? v.toLocaleString("en-IN") : "");
    view.sites.forEach((s, i) => {
      expect(asText(t.rows[i].cells[ci])).toBe(s.costText);
      expect(asText(t.rows[i].cells[fi])).toBe(s.fyText);
    });
    expect(view.sites.some((s) => s.costText !== "")).toBe(true);
  });
  it("division total equals the KPI site count and the key numbers are raw", async () => {
    const r = (await build(""))!;
    const div = table(r, "Sites by division");
    expect(div.columns.map((c) => c.heading)).toEqual([
      "Division", "Sites", "Live", "Contract (BDT Mn)", "FY 2026-27 (BDT Mn)", "Share", "Brands",
    ]);
    const total = div.rows.find((x) => x.total)!;
    expect(total.cells[0]).toBe("Total");
    expect(r.keys.find((k) => k.label === "Billboard sites")!.value).toBe(40);
    expect(total.cells[1]).toBe(40);
    expect(div.rows.filter((x) => !x.total).reduce((a, x) => a + (x.cells[1] as number), 0)).toBe(40);
    for (const k of r.keys) expect(typeof k.value === "number" || k.value === null).toBe(true);
  });
  it("the division table has the page's values in BDT Mn, and the cost by month table the page chart's", async () => {
    const r = (await build(""))!;
    const view = oohView({ sites, catalog: await getCatalog(store), business: null, fy: null, params: parseOohParams({}), today: TODAY });
    const div = table(r, "Sites by division");
    view.divisions.forEach((d, i) => expect(div.rows[i].cells).toEqual([d.name, d.sites, d.live, d.contractMn, d.fyMn, d.fyMn && view.total.fyMn ? d.fyMn / view.total.fyMn : null, d.brands]));
    const total = div.rows.at(-1)!;
    expect(total.cells.slice(0, 5)).toEqual(["Total", view.total.sites, view.total.live, view.total.contractMn, view.total.fyMn]);
    expect(div.rows).toHaveLength(view.divisions.length + (view.notOnMap ? 1 : 0) + 1);
    const c = table(r, "Cost by month");
    const cm = view.costByMonth;
    expect(c.columns.map((x) => x.heading)).toEqual(["Month", ...cm.series.map((s) => `${s.label} (BDT Mn)`), "Total (BDT Mn)"]);
    cm.columns.forEach((m, i) => expect(c.rows[i].cells).toEqual([m.label, ...cm.series.map((s) => m.values[s.key] ?? 0), m.total]));
    expect(c.rows.at(-1)!.cells.at(-1)).toBe(cm.totalMn);
  });
  it("has the cost by month table with a Total column", async () => {
    const t = table((await build(""))!, "Cost by month");
    expect(t.columns[0].heading).toBe("Month");
    expect(t.columns.at(-1)!.heading).toBe("Total (BDT Mn)");
    expect(t.rows.length).toBeGreaterThanOrEqual(12);
  });
  it("declares the cost by month chart without an FY file, with the main columns of the sites table", async () => {
    const r = (await build(""))!;
    expect(chartProblems(r)).toEqual([]);
    expect(r.charts!.map((c) => [c.title, c.unit, c.kind, r.tables[c.table].title])).toEqual([
      ["Billboard cost by month · FY 2026-27", "BDT Mn", "columns", "Cost by month"],
    ]);
    const c = table(r, "Cost by month");
    expect(r.charts![0].series.map((i) => c.columns[i].heading)).toEqual(c.columns.slice(1, -1).map((x) => x.heading)); // the businesses, never Total
    const t = table(r, "All billboard sites");
    expect(t.main).toEqual(["SL", "Location", "Division", "Brand", "Vendor", "Status", "Start", "End", "Contract cost (BDT)", "FY 2026-27 (BDT)"]);
    expect(mainColumnIndexes(t)).toHaveLength(10);
    expect(chartProblems((await build("", { slug: "salt", name: "Salt" }))!)).toEqual([]);
  });
  it("with the FY report, declares the monthly OOH spend and the spend by brand charts too", async () => {
    const fy = await createTestStore();
    await createBusiness(fy, "Salt");
    await createBrand(fy, "salt", "ACI Pure Salt");
    await publishVersion(fy, { datasetKey: OOH_SITES_KEY, kind: "ooh-sites", label: "sites", source: "upload", summary: {}, data: sites });
    const m = (a: number, b: number) => [a, b, ...Array(10).fill(0)];
    await publishVersion(fy, {
      datasetKey: "fy", kind: "fy", label: "FY 2026-27", source: "upload", summary: {},
      data: [{ biz: "Salt", b: "ACI Pure Salt", med: "OOH", m: m(1, 2), py: 5 }, { biz: "Salt", b: "ACI Pure Salt", med: "TV", m: m(3, 3), py: 5 }],
    });
    const r = (await oohReport({ store: fy, business: null, query: new URLSearchParams(), today: TODAY }))!;
    expect(chartProblems(r)).toEqual([]);
    expect(r.charts!.map((c) => [c.title, c.unit, c.kind, r.tables[c.table].title])).toEqual([
      ["Billboard cost by month · FY 2026-27", "BDT Mn", "columns", "Cost by month"],
      ["Monthly OOH spend · FY 2026-27", "BDT Mn", "columns", "FY spend by month"],
      ["OOH spend by brand · FY 2026-27", "BDT Mn", "bars", "OOH spend by brand · FY 2026-27"],
    ]);
    expect(table(r, "OOH spend by brand · FY 2026-27").rows[0].cells.slice(0, 2)).toEqual(["ACI Pure Salt", 3]);
  });
  it("per month is empty (null) for a site with no valid period, and latitude and longitude are dec4", async () => {
    const t = table((await build(""))!, "All billboard sites");
    const pi = t.columns.findIndex((c) => c.heading === "Per month (BDT)");
    for (const row of t.rows) expect(row.cells[pi] === null || typeof row.cells[pi] === "number").toBe(true);
    expect(t.columns.filter((c) => c.kind === "dec4").map((c) => c.heading)).toEqual(["Latitude", "Longitude"]);
  });
  it("with a business chosen, only that business's sites", async () => {
    const r = (await build("", { slug: "salt", name: "Salt" }))!;
    const t = table(r, "All billboard sites");
    const bi = t.columns.findIndex((c) => c.heading === "Business");
    expect(t.rows.length).toBeGreaterThan(0);
    expect(t.rows.length).toBeLessThan(40);
    expect(t.rows.every((x) => x.cells[bi] === "Salt")).toBe(true);
    expect(r.filters[0]).toBe("Business: Salt");
    expect(r.business).toBe("Salt");
  });
  it("a set of businesses keeps only the set's sites; sites with no known business are hidden", async () => {
    const one = table((await build("", { slug: "salt", name: "Salt" }))!, "All billboard sites");
    const r = (await build("", { slugs: ["salt"], name: "Your businesses" }))!;
    const t = table(r, "All billboard sites");
    const bi = t.columns.findIndex((c) => c.heading === "Business");
    expect(t.rows).toHaveLength(one.rows.length);
    expect(t.rows.every((x) => x.cells[bi] === "Salt")).toBe(true);
    expect(r.business).toBe("Your businesses");
  });
});
