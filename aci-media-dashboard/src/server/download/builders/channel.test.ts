import { beforeAll, describe, expect, it } from "vitest";
import { readChannel, type ChannelData } from "@/lib/ingest/readers/channel";
import { chartProblems } from "@/lib/export/report";
import { clientFile, hasClientFiles } from "@/lib/ingest/test-workbooks";
import { openWorkbook } from "@/lib/ingest/workbook";
import { CHANNEL_PAGES, channelView, type ChannelKey } from "@/lib/pages/channel";
import type { Store } from "@/store/client";
import { publishVersion } from "@/store/datasets";
import { createTestStore } from "@/store/test-store";
import { channelHasReport, channelReport } from "./channel";

const FILE = "Channel_Cost_26-27_Nov26_Updated_V5_11.11.26.xlsx";
const TODAY = "2026-12-07";
const KEYS: ChannelKey[] = ["elec", "dig", "press"];

describe("channelHasReport", () => {
  it("is true unless the view is empty, as the builder's null rule", () => {
    expect(channelHasReport({ empty: false })).toBe(true);
    expect(channelHasReport({ empty: true })).toBe(false);
  });
  it("an empty store gives no report, and a sheet with no rows gives none", async () => {
    const store = await createTestStore();
    expect(await channelReport("elec")({ store, business: null, query: new URLSearchParams(), today: TODAY })).toBeNull();
    const data: ChannelData = { elec: { rows: [], notes: [] }, dig: { rows: [{ sl: 1, n: "Meta", m: [1000] }], notes: [] }, press: { rows: [], notes: [] } };
    await publishVersion(store, { datasetKey: "channel", kind: "channel", label: "x", source: "upload", summary: { fyStart: 2026 }, data });
    expect(await channelReport("elec")({ store, business: null, query: new URLSearchParams(), today: TODAY })).toBeNull();
    expect(await channelReport("dig")({ store, business: null, query: new URLSearchParams(), today: TODAY })).not.toBeNull();
  });
});

describe.skipIf(!hasClientFiles)("channelReport on his Channel Cost file", () => {
  let store: Store;
  let data: ChannelData;
  const fyStart = 2026;
  beforeAll(async () => {
    store = await createTestStore();
    const read = readChannel(openWorkbook(new Uint8Array(clientFile(FILE))));
    data = read.data;
    await publishVersion(store, { datasetKey: "channel", kind: "channel", label: read.label, source: "upload", summary: { fyStart }, data });
  });
  const build = (key: ChannelKey, query = "") => channelReport(key)({ store, business: null, query: new URLSearchParams(query), today: TODAY });
  type R = NonNullable<Awaited<ReturnType<typeof build>>>;
  const table = (r: R, title: string) => r.tables.find((t) => t.title === title)!;
  const viewOf = (key: ChannelKey, rows: "all" | "spend" = "all") => channelView({ sheet: data[key], fyStart, rows });

  for (const key of KEYS) {
    const page = CHANNEL_PAGES[key];
    it(`${page.code} ${page.title}: title, filters, keys, and every row of the table cell by cell in BDT`, async () => {
      const r = (await build(key))!;
      const view = viewOf(key);
      expect(r.title).toBe(page.title);
      expect(r.business).toBeNull();
      expect(r.filters).toEqual(["Rows: All", "FY 2026-27"]);
      expect(r.subtitle).toMatch(new RegExp(`^${page.sub} · FY 2026-27 · BDT · updated \\d{1,2} \\w{3} \\d{4}$`));
      expect(r.keys.find((k) => k.label === "FY spend to date")).toMatchObject({ value: view.cards.fytd, unit: "BDT Mn", kind: "dec" });
      expect(r.keys.find((k) => k.label === `${page.plural} with spend`)!.value).toBe(view.withSpend);

      const t = table(r, page.title);
      expect(t.columns.map((c) => c.heading)).toEqual([
        "SL", page.noun, ...view.monthLabels.map((m) => `${m} (BDT)`), "Total (BDT)", "Share", "In Million (BDT Mn)",
      ]);
      expect(t.rows).toHaveLength(view.rows.length + 1);
      expect(view.rows.length).toBeGreaterThan(3);
      view.rows.forEach((row, i) => {
        const c = t.rows[i].cells;
        expect(c.slice(0, 2)).toEqual([row.sl, row.name]);
        expect(c.slice(2, 14)).toEqual(row.m);
        expect(c[14]).toBe(row.total);
        expect(c[15] as number).toBeCloseTo(row.pct / 100, 2); // the page rounds to 0.1%
        expect(c[16]).toBe(row.mn);
      });
      const total = t.rows.at(-1)!;
      expect(total.total).toBe(true);
      expect(total.cells.slice(0, 2)).toEqual(["", "Total"]);
      expect(total.cells.slice(2, 14)).toEqual(view.totals.m);
      expect(total.cells[14]).toBe(view.totals.total);
      expect(total.cells[16]).toBe(view.totals.mn);
    });
    it(`${page.code}: months not reported stay empty and the contribution table follows the page`, async () => {
      const r = (await build(key))!;
      const view = viewOf(key);
      const t = table(r, page.title);
      for (const row of t.rows) for (let i = view.reported; i < 12; i++) expect(row.cells[2 + i]).toBeNull();
      const c = table(r, "Contribution by month");
      expect(c.columns.map((x) => x.heading)).toEqual(["Month", "Contribution"]);
      expect(c.columns[1].kind).toBe("pct");
      expect(c.rows).toHaveLength(view.reported);
      c.rows.forEach((row, i) => {
        expect(row.cells[0]).toBe(view.monthLabels[i]);
        expect(row.cells[1] as number).toBeCloseTo((view.contribution[i] as number) / 100, 2); // the page rounds to 1%
      });
    });
    it(`${page.code}: Share table is the page's share chart`, async () => {
      const view = viewOf(key);
      const t = table((await build(key))!, `Share by ${page.noun.toLowerCase()}`);
      expect(t.columns.map((c) => c.heading)).toEqual([page.noun, "Spend (BDT Mn)", "Share"]);
      expect(t.rows).toHaveLength(view.share.length);
      view.share.forEach((s, i) => {
        expect(t.rows[i].cells.slice(0, 2)).toEqual([s.name, s.value]);
        expect(t.rows[i].cells[2] as number).toBeCloseTo(s.pct / 100, 2);
      });
    });
  }
  for (const key of KEYS) {
    const page = CHANNEL_PAGES[key];
    it(`${page.code}: declares the two page charts, all drawable, monthly spend in BDT Mn and the share list`, async () => {
      const r = (await build(key))!;
      const view = viewOf(key);
      expect(chartProblems(r)).toEqual([]);
      expect(r.charts!.map((c) => [c.title, c.unit, c.kind, r.tables[c.table].title])).toEqual([
        ["Monthly spend", "BDT Mn", "columns", "Monthly spend"],
        [`Share by ${page.noun.toLowerCase()}`, "BDT Mn", "bars", `Share by ${page.noun.toLowerCase()}`],
      ]);
      const m = r.tables[r.charts![0].table];
      expect(m.columns.map((c) => c.heading)).toEqual(["Month", "Spend (BDT Mn)"]);
      expect(m.rows.map((x) => x.cells)).toEqual(view.chart.map((c) => [c.label, c.value]));
      expect(m.rows.length).toBeGreaterThan(0);
      const s = r.tables[r.charts![1].table];
      expect(r.charts![1].series.map((i) => s.columns[i].heading)).toEqual(["Spend (BDT Mn)"]);
    });
  }
  it("the rows filter 'With spend' drops rows without spend; All keeps them", async () => {
    const all = viewOf("elec", "all");
    const spend = viewOf("elec", "spend");
    expect(spend.rows.length).toBeLessThan(all.rows.length); // positive control: his sheet lists channels with no spend
    const r = (await build("elec", "rows=spend"))!;
    expect(r.filters[0]).toBe("Rows: With spend");
    expect(table(r, "Electronic Media").rows).toHaveLength(spend.rows.length + 1);
    expect(table((await build("elec"))!, "Electronic Media").rows).toHaveLength(all.rows.length + 1);
  });
});
