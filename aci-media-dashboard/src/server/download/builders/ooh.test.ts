import { beforeAll, describe, expect, it } from "vitest";
import { clientFile, hasClientFiles } from "@/lib/ingest/test-workbooks";
import { openWorkbook } from "@/lib/ingest/workbook";
import { readOohSites } from "@/lib/ingest/readers/ooh-sites";
import { OOH_SITES_KEY, siteFromRow, type OohSite } from "@/lib/ooh/site";
import { oohView, parseOohParams } from "@/lib/pages/ooh";
import { createBrand, createBusiness, getCatalog } from "@/store/catalog";
import type { Store } from "@/store/client";
import { publishVersion } from "@/store/datasets";
import { createTestStore } from "@/store/test-store";
import { oohReport } from "./ooh";

const MASTER = "ACI_CB_Media_Billboard_Master_Sheet_02_Nov_Updated_2026.xlsx";
const TODAY = "2026-12-07";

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
  const build = (query: string, business: { slug: string; name: string } | null = null) =>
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
    expect(div.columns.map((c) => c.heading)).toEqual(["Division", "Sites", "Cost (BDT)", "Share"]);
    const total = div.rows.find((x) => x.total)!;
    expect(total.cells[0]).toBe("Total");
    expect(r.keys.find((k) => k.label === "Billboard sites")!.value).toBe(40);
    expect(total.cells[1]).toBe(40);
    expect(div.rows.filter((x) => !x.total).reduce((a, x) => a + (x.cells[1] as number), 0)).toBe(40);
    for (const k of r.keys) expect(typeof k.value === "number" || k.value === null).toBe(true);
  });
  it("has the cost by month table with a Total column", async () => {
    const t = table((await build(""))!, "Cost by month");
    expect(t.columns[0].heading).toBe("Month");
    expect(t.columns.at(-1)!.heading).toBe("Total (BDT)");
    expect(t.rows.length).toBeGreaterThanOrEqual(12);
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
});
