import type { BusinessScope } from "@/lib/business-scope";
import { beforeAll, describe, expect, it } from "vitest";
import { readCalendar } from "@/lib/ingest/readers/calendar";
import { clientFile, hasClientFiles } from "@/lib/ingest/test-workbooks";
import { openWorkbook } from "@/lib/ingest/workbook";
import { chartProblems } from "@/lib/export/report";
import { FY_MEDIA } from "@/lib/manual/rules";
import { calendarView, parseCalendarParams } from "@/lib/pages/calendar";
import { createBrand, createBusiness, getCatalog } from "@/store/catalog";
import type { Store } from "@/store/client";
import { publishVersion } from "@/store/datasets";
import { createTestStore } from "@/store/test-store";
import { calendarHasReport, calendarReport } from "./calendar";

const FILE = "All_Activity_Calender_FY_26-27.xlsx";
const TODAY = "2026-12-07";

describe("calendarHasReport", () => {
  it("is true unless the view is empty, as the builder's null rule", () => {
    expect(calendarHasReport({ empty: false })).toBe(true);
    expect(calendarHasReport({ empty: true })).toBe(false);
  });
  it("an empty store gives no report", async () => {
    expect(await calendarReport({ store: await createTestStore(), business: null, query: new URLSearchParams(), today: TODAY })).toBeNull();
  });
});

describe("calendarReport Notes under a scope", () => {
  it("the TV count notes list only brands of the businesses in view", async () => {
    const store = await createTestStore();
    for (const n of ["Hygiene", "Toiletries"]) await createBusiness(store, n);
    await createBrand(store, "hygiene", "Angel");
    await createBrand(store, "toiletries", "Lux");
    const data = { months: [{ m: "2026-10", label: "Oct", notes: { tvCount: "Angel: 03 ; Lux: 07 ; Mystery: 02" }, rows: [
      { biz: "Hygiene", b: "Angel", v: [1, 0, 0, 0], t: 1 }, { biz: "Toiletries", b: "Lux", v: [2, 0, 0, 0], t: 2 },
    ] }] };
    await publishVersion(store, { datasetKey: "calendar", kind: "calendar", label: "Cal", source: "upload", summary: { fyStart: 2026 }, data });
    const notes = async (business: BusinessScope) =>
      (await calendarReport({ store, business, query: new URLSearchParams("sheet=2026-10"), today: TODAY }))!.tables.find((t) => t.title === "Notes")?.rows.map((r) => r.cells[1]) ?? [];
    expect(await notes(null)).toEqual(["TV channels used by brand: Angel · 3 channels", "TV channels used by brand: Lux · 7 channels", "TV channels used by brand: Mystery · 2 channels"]);
    expect(await notes({ slugs: ["hygiene"], name: "Your businesses" })).toEqual(["TV channels used by brand: Angel · 3 channels"]);
    expect(await notes({ slug: "toiletries", name: "Toiletries" })).toEqual(["TV channels used by brand: Lux · 7 channels"]);
  });
});

describe.skipIf(!hasClientFiles)("calendarReport on his Activity Calendar", () => {
  let store: Store;
  let data: ReturnType<typeof readCalendar>["data"];
  const fyStart = 2026;
  beforeAll(async () => {
    store = await createTestStore();
    for (const n of ["Toiletries", "Hygiene", "Salt"]) await createBusiness(store, n);
    const read = readCalendar(openWorkbook(new Uint8Array(clientFile(FILE))));
    data = read.data;
    await publishVersion(store, { datasetKey: "calendar", kind: "calendar", label: read.label, source: "upload", summary: { fyStart }, data });
  });
  const build = (query = "", business: BusinessScope = null) =>
    calendarReport({ store, business, query: new URLSearchParams(query), today: TODAY });
  type R = NonNullable<Awaited<ReturnType<typeof build>>>;
  const table = (r: R, title: string) => r.tables.find((t) => t.title === title)!;
  const viewOf = async (query = "", business: BusinessScope = null) => {
    const catalog = await getCatalog(store);
    return calendarView({
      data, fyStart, today: TODAY.slice(0, 7), businessOf: catalog.businessOf, brandOf: catalog.brandOf, business,
      params: parseCalendarParams(Object.fromEntries(new URLSearchParams(query))),
    });
  };

  it("has the page title, subtitle, filters in words and keys as raw numbers", async () => {
    const r = (await build("view=sheet&media=TV,Digital&inactive=1&sheet=2026-10"))!;
    expect(r.title).toBe("Monthly Activity Calendar");
    expect(r.subtitle).toBe("Brand × media activity and spend (BDT Mn), month on month");
    expect(r.business).toBeNull();
    expect(r.filters).toEqual(["Business: All", "View: Sheet view", "Gantt media: TV, Digital", "Gantt brands: with inactive", "Sheet: Oct'26"]);
    expect((await build())!.filters).toEqual(["Business: All", "View: Gantt chart", "Gantt media: all", "Gantt brands: active only", "Sheet: Oct'26"]);
    const view = await viewOf();
    const c = view.cards!;
    expect(r.keys.find((k) => k.label === "FY 2026-27 to date")).toMatchObject({ value: c.fytd, unit: "BDT Mn" });
    expect(r.keys.find((k) => k.label === "Oct'26 spend")!.value).toBe(c.last.total);
    expect(r.keys.find((k) => k.label === "Active brands")!.value).toBe(c.activeLast);
    for (const k of r.keys) expect(typeof k.value === "number").toBe(true);
    const tv = r.keys.find((k) => k.label === "Media mix Oct'26: TV")!;
    expect(tv.kind).toBe("pct");
    expect(tv.value as number).toBeCloseTo(c.mix[0].pct / 100, 2);
  });
  it("declares the page's one chart, stacked by media from Spend by month, all drawable", async () => {
    const r = (await build())!;
    expect(chartProblems(r)).toEqual([]);
    expect(r.charts!.map((c) => [c.title, c.unit, c.kind, r.tables[c.table].title])).toEqual([
      ["Month-on-month spend by media", "BDT Mn", "columns", "Spend by month"],
    ]);
    const t = r.tables[r.charts![0].table];
    expect(r.charts![0].series.map((i) => t.columns[i].heading)).toEqual(FY_MEDIA.map((m) => `${m} (BDT Mn)`));
    expect(r.charts![0].colors).toBeUndefined();
    expect(t.rows.length).toBeGreaterThan(0);
  });
  it("Oct'26 grand total is 39.327 BDT Mn (his answer key)", async () => {
    const t = table((await build("sheet=2026-10"))!, "Sheet Oct'26");
    const grand = t.rows.at(-1)!;
    expect(grand.total).toBe(true);
    expect(grand.cells[0]).toBe("Grand Total");
    expect(grand.cells.at(-1) as number).toBeCloseTo(39.327, 3);
  });
  it("Spend by month equals the page chart cell by cell, in BDT Mn", async () => {
    const view = await viewOf();
    const t = table((await build())!, "Spend by month");
    expect(t.columns.map((c) => c.heading)).toEqual(["Month", "TV (BDT Mn)", "Digital (BDT Mn)", "Print (BDT Mn)", "OOH (BDT Mn)", "Total (BDT Mn)"]);
    expect(t.rows.map((r) => r.cells)).toEqual(view.chart.map((c) => [c.label, ...c.v, c.total]));
    expect(t.rows).toHaveLength(4);
  });
  it("the sheet table has every brand and group total of the page, group and grand rows bold", async () => {
    const view = await viewOf("sheet=2026-10");
    const t = table((await build("sheet=2026-10"))!, "Sheet Oct'26");
    expect(t.columns.map((c) => c.heading)).toEqual(["Business", "Brand", "TV (BDT Mn)", "Digital (BDT Mn)", "Print (BDT Mn)", "OOH (BDT Mn)", "Total (BDT Mn)"]);
    const expected = view.sheet.groups.flatMap((g) => [
      ...g.brands.map((b) => ({ cells: [g.name, b.name, ...b.v, b.t] })),
      { cells: [g.name, "Total", ...g.total.v, g.total.t], total: true },
    ]);
    expected.push({ cells: ["Grand Total", "", ...view.sheet.grand.v, view.sheet.grand.t], total: true });
    expect(t.rows).toEqual(expected);
    expect(t.rows.filter((r) => !r.total).length).toBeGreaterThan(10);
  });
  it("FY to date sheet adds the months up and has no Notes table", async () => {
    const view = await viewOf("sheet=fytd");
    const r = (await build("sheet=fytd"))!;
    const t = table(r, "Sheet FY to date");
    expect(t.rows.at(-1)!.cells.at(-1)).toBe(view.sheet.grand.t);
    expect(view.sheet.grand.t).toBeGreaterThan((await viewOf("sheet=2026-10")).sheet.grand.t);
    expect(r.tables.map((x) => x.title)).not.toContain("Notes");
  });
  it("a month sheet has the Notes table with Month and Note, every chip a row", async () => {
    const view = await viewOf("sheet=2026-10");
    const n = view.sheet.notes!;
    const chips = n.tvByBrand.length + n.channels.length + n.digital.length;
    expect(chips).toBeGreaterThan(0);
    const t = table((await build("sheet=2026-10"))!, "Notes");
    expect(t.columns.map((c) => c.heading)).toEqual(["Month", "Note"]);
    expect(t.rows).toHaveLength(chips);
    expect(t.rows.every((r) => r.cells[0] === "Oct'26" && typeof r.cells[1] === "string" && (r.cells[1] as string).length > 0)).toBe(true);
  });
  it("with a business chosen, only that business's rows and the page's totals", async () => {
    const salt = { slug: "salt", name: "Salt" };
    const view = await viewOf("sheet=2026-10", salt);
    const all = table((await build("sheet=2026-10"))!, "Sheet Oct'26");
    const r = (await build("sheet=2026-10", salt))!;
    const t = table(r, "Sheet Oct'26");
    const groups = new Set(t.rows.filter((x) => !x.total).map((x) => x.cells[0]));
    expect([...groups]).toEqual(["Salt"]);
    expect(new Set(all.rows.filter((x) => !x.total).map((x) => x.cells[0])).size).toBeGreaterThan(1); // positive control
    expect(t.rows.at(-1)!.cells.at(-1)).toBe(view.sheet.grand.t);
    expect(t.rows.at(-1)!.cells.at(-1)).toBeLessThan(all.rows.at(-1)!.cells.at(-1) as number);
    expect(r.filters[0]).toBe("Business: Salt");
    expect(r.business).toBe("Salt");
    expect(table(r, "Spend by month").rows.at(-1)!.cells.at(-1)).toBe(view.chart.at(-1)!.total);
  });
  it("a set of businesses keeps only the set's rows", async () => {
    const r = (await build("sheet=2026-10", { slugs: ["salt"], name: "Your businesses" }))!;
    const single = (await build("sheet=2026-10", { slug: "salt", name: "Salt" }))!;
    const t = table(r, "Sheet Oct'26");
    expect([...new Set(t.rows.filter((x) => !x.total).map((x) => x.cells[0]))]).toEqual(["Salt"]);
    expect(t.rows.at(-1)!.cells.at(-1)).toBe(table(single, "Sheet Oct'26").rows.at(-1)!.cells.at(-1));
    expect(r.filters[0]).toBe("Business: Your businesses");
  });
  it("a business with no rows gives no report", async () => {
    await createBusiness(store, "Ghost");
    expect(await build("", { slug: "ghost", name: "Ghost" })).toBeNull();
  });
});
