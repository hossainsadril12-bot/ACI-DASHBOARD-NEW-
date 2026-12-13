import type { BusinessScope } from "@/lib/business-scope";
import { beforeAll, describe, expect, it } from "vitest";
import { readFy, type FyRow } from "@/lib/ingest/readers/fy";
import { clientFile, hasClientFiles } from "@/lib/ingest/test-workbooks";
import { openWorkbook } from "@/lib/ingest/workbook";
import { fySpendView } from "@/lib/pages/fy-spend";
import { createBusiness, getCatalog } from "@/store/catalog";
import type { Store } from "@/store/client";
import { publishVersion } from "@/store/datasets";
import { createTestStore } from "@/store/test-store";
import { fySpendHasReport, fySpendReport } from "./fy-spend";

const FILE = "CB_media_Spent_Report_2026-27_V4_-_Oct_26_Updated_27.10.26.xlsx";
const TODAY = "2026-12-07";

describe("fySpendHasReport", () => {
  it("is true unless the view is empty, as the builder's null rule", () => {
    expect(fySpendHasReport({ empty: false })).toBe(true);
    expect(fySpendHasReport({ empty: true })).toBe(false);
  });
  it("an empty store gives no report", async () => {
    expect(await fySpendReport({ store: await createTestStore(), business: null, query: new URLSearchParams(), today: TODAY })).toBeNull();
  });
});

describe.skipIf(!hasClientFiles)("fySpendReport on his FY spend report", () => {
  let store: Store;
  let rows: FyRow[];
  const fyStart = 2026;
  beforeAll(async () => {
    store = await createTestStore();
    for (const n of ["Toiletries", "Hygiene", "Salt"]) await createBusiness(store, n);
    const read = readFy(openWorkbook(new Uint8Array(clientFile(FILE))));
    rows = read.data;
    await publishVersion(store, { datasetKey: "fy", kind: "fy", label: read.label, source: "upload", summary: { fyStart }, data: rows });
  });
  const build = (query = "", business: BusinessScope = null) =>
    fySpendReport({ store, business, query: new URLSearchParams(query), today: TODAY });
  type R = NonNullable<Awaited<ReturnType<typeof build>>>;
  const table = (r: R) => r.tables.find((t) => t.title === "Brand by month")!;
  const viewOf = async (media: "All" | "TV" | "Digital" | "Print" | "OOH" = "All", business: BusinessScope = null) => {
    const catalog = await getCatalog(store);
    return fySpendView({ rows, fyStart, businessOf: catalog.businessOf, brandOf: catalog.brandOf, business, media });
  };

  it("has the page title, subtitle, filters in words, and one pair of keys per medium", async () => {
    const r = (await build("media=TV"))!;
    expect(r.title).toBe("FY Media Spend");
    expect(r.subtitle).toBe("BDT Mn by brand and month · FY 2026-27 vs FY 2025-26");
    expect(r.filters).toEqual(["Business: All", "Media: TV"]);
    expect((await build())!.filters).toEqual(["Business: All", "Media: All"]);
    const view = await viewOf();
    for (const c of view.cards) {
      expect(r.keys.find((k) => k.label === `${c.medium}: FY to date`)).toMatchObject({ value: c.fytd, unit: "BDT Mn", kind: "dec" });
      expect(r.keys.find((k) => k.label === `${c.medium}: FY 2025-26 full year`)).toMatchObject({ value: c.py, unit: "BDT Mn" });
    }
    expect(r.keys).toHaveLength(view.cards.length * 2);
  });
  it("Brand by month has the page's columns and every brand, group total and grand total, cell by cell", async () => {
    const view = await viewOf();
    const t = table((await build())!);
    expect(t.columns.map((c) => c.heading)).toEqual([
      "Group", "Brand", ...view.monthLabels.map((m) => `${m} (BDT Mn)`), "FY to date (BDT Mn)", "FY 2025-26 full year (BDT Mn)", "% of FY 2025-26",
    ]);
    expect(t.columns.at(-1)!.kind).toBe("pct");
    const pct = (l: { fytd: number; py: number }) => (l.py ? l.fytd / l.py : null);
    const expected = view.groups.flatMap((g) => [
      ...g.lines.map((l) => ({ cells: [g.name, l.name, ...l.m, l.fytd, l.py, pct(l)] })),
      { cells: [g.name, "Total", ...g.total.m, g.total.fytd, g.total.py, pct(g.total)], total: true },
    ]);
    const gt = view.grandTotal;
    expected.push({ cells: ["Grand total", "", ...gt.m, gt.fytd, gt.py, pct(gt)], total: true });
    expect(t.rows).toEqual(expected);
    expect(t.rows.filter((r) => !r.total).length).toBeGreaterThan(20);
  });
  it("months not reported yet stay empty (null), never 0", async () => {
    const view = await viewOf();
    expect(view.reported).toBeLessThan(12); // positive control: his file stops at Oct
    const t = table((await build())!);
    for (const row of t.rows) for (let i = view.reported; i < 12; i++) expect(row.cells[2 + i]).toBeNull();
    for (const row of t.rows) for (let i = 0; i < view.reported; i++) expect(typeof row.cells[2 + i]).toBe("number");
  });
  it("the media filter narrows the table to that medium, as the page", async () => {
    const view = await viewOf("TV");
    const all = table((await build())!);
    const t = table((await build("media=TV"))!);
    expect(t.rows.at(-1)!.cells.slice(2)).toEqual([...view.grandTotal.m, view.grandTotal.fytd, view.grandTotal.py, view.grandTotal.py ? view.grandTotal.fytd / view.grandTotal.py : null]);
    expect(t.rows.at(-1)!.cells.at(-3) as number).toBeLessThan(all.rows.at(-1)!.cells.at(-3) as number);
  });
  it("with a business chosen, only that business's groups, and the cards follow", async () => {
    const salt = { slug: "salt", name: "Salt" };
    const view = await viewOf("All", salt);
    const r = (await build("", salt))!;
    const t = table(r);
    expect(new Set(t.rows.filter((x) => !x.total).map((x) => x.cells[0]))).toEqual(new Set(["Salt"]));
    expect(new Set(table((await build())!).rows.filter((x) => !x.total).map((x) => x.cells[0])).size).toBeGreaterThan(1); // positive control
    expect(t.rows.at(-1)!.cells.at(-3)).toBe(view.grandTotal.fytd);
    expect(r.keys.find((k) => k.label === "TV: FY to date")!.value).toBe(view.cards[0].fytd);
    expect(r.filters[0]).toBe("Business: Salt");
  });
  it("a set of businesses keeps only the set's groups", async () => {
    const r = (await build("", { slugs: ["salt"], name: "Your businesses" }))!;
    const view = await viewOf("All", { slug: "salt", name: "Salt" });
    const t = table(r);
    expect(new Set(t.rows.filter((x) => !x.total).map((x) => x.cells[0]))).toEqual(new Set(["Salt"]));
    expect(t.rows.at(-1)!.cells.at(-3)).toBe(view.grandTotal.fytd);
    expect(r.filters[0]).toBe("Business: Your businesses");
  });
  it("a business with no spend gives no report", async () => {
    await createBusiness(store, "Ghost");
    expect(await build("", { slug: "ghost", name: "Ghost" })).toBeNull();
  });
});
