import { describe, expect, it } from "vitest";
import { DCOLS, readDigital } from "@/lib/ingest/readers/digital";
import { clientFile, hasClientFiles, makeXlsx } from "@/lib/ingest/test-workbooks";
import { openWorkbook } from "@/lib/ingest/workbook";
import {
  TOTAL_NOTE, cellFormat, digitalCardText, digitalHref, emptyTitle, digitalMonthText, digitalSources, digitalSubline, digitalView, noFileText, parseDigitalParams,
  safeLink, shortCount, showToggle, stackScale, tabLabel, tableEmptyText, tableSub, usd, usdShort, type DigitalParams, type DigitalSource, type Platform,
} from "./digital";
import { SOURCES, T, ad, brandOf, data } from "./digital-test-data";

const P = (p: Partial<DigitalParams> = {}): DigitalParams => ({ platform: "all", brand: null, month: null, tab: null, all: false, ...p });
const view = (p: Partial<DigitalParams> = {}, more: Partial<Parameters<typeof digitalView>[0]> = {}) =>
  digitalView({ sources: SOURCES, brandOf, business: null, params: P(p), ...more });
const TOI = { slug: "toiletries-biz", name: "Toiletries" };
const table = (v: ReturnType<typeof view>, p: Platform) => v.tables.find((t) => t.platform === p)!;
const NOW = new Date("2026-11-29T06:00:00Z");
const texts = (row: { cells: { text: string }[] }) => row.cells.map((c) => c.text);

// ---- Address parameters ----------------------------------------------------------------------------------------

describe("parseDigitalParams", () => {
  it("keeps well-shaped strings", () => {
    expect(parseDigitalParams({ platform: "Meta", brand: "  SkinZen  Shower Gel ", month: "2026-08", tab: "YouTube", all: "1" }))
      .toEqual({ platform: "Meta", brand: "SkinZen Shower Gel", month: "2026-08", tab: "YouTube", all: true });
    for (const p of ["Meta", "YouTube", "TikTok"]) expect(parseDigitalParams({ platform: p }).platform).toBe(p);
  });
  it("falls back on anything else", () => {
    expect(parseDigitalParams({})).toEqual({ platform: "all", brand: null, month: null, tab: null, all: false });
    expect(parseDigitalParams({ platform: "meta", brand: "", month: "2026-13", tab: "All", all: "true" }))
      .toEqual({ platform: "all", brand: null, month: null, tab: null, all: false });
    expect(parseDigitalParams({ platform: ["Meta"], brand: ["x"], month: "Jul'26", tab: ["Meta"], all: ["1"] }))
      .toEqual({ platform: "all", brand: null, month: null, tab: null, all: false });
    expect(parseDigitalParams({ platform: "All", brand: "x".repeat(121), tab: "tiktok", all: "0" }))
      .toEqual({ platform: "all", brand: null, month: null, tab: null, all: false });
    expect(parseDigitalParams({ brand: "x".repeat(120) }).brand).toBe("x".repeat(120)); // positive control for the length cap
  });
});

describe("digitalHref", () => {
  it("writes the allowlisted pairs in a fixed order, defaults left out, values encoded", () => {
    expect(digitalHref({ platform: "Meta", brand: "Savlon Soap & Co", month: "2026-08", tab: "YouTube", all: true }))
      .toBe("/digital-performance?platform=Meta&brand=Savlon%20Soap%20%26%20Co&month=2026-08&tab=YouTube&all=1");
    expect(digitalHref(P())).toBe("/digital-performance");
    expect(digitalHref(P({ month: "2026-07" }))).toBe("/digital-performance?month=2026-07");
  });
});

// ---- Formatting helpers ------------------------------------------------------------------------------------------

describe("shortCount", () => {
  it.each([
    [0, "0"], [950, "950"], [999.4, "999"], [999.6, "1.0K"], [1200, "1.2K"], [12345, "12.3K"], [999_949, "999.9K"], [999_960, "1.0M"],
    [3_400_000, "3.4M"], [999_960_000, "1.00B"], [1_050_000_000, "1.05B"], [-1200, "-1.2K"],
  ])("%s is %s", (n, s) => expect(shortCount(n)).toBe(s));
});

describe("usd", () => {
  it("is $ with en-US grouping and the given decimals", () => {
    expect(usd(52000, 0)).toBe("$52,000");
    expect(usd(1234.5, 2)).toBe("$1,234.50");
    expect(usd(0.04, 4)).toBe("$0.0400");
    expect(usd(-0.001, 2)).toBe("$0.00");
    expect(usd(-5, 2)).toBe("-$5.00");
  });
});

describe("usdShort", () => {
  it.each([
    [0, "$0"], [950, "$950"], [1234, "$1.2K"], [9_940, "$9.9K"], [9_960, "$10K"], [12_345, "$12K"], [37_000, "$37K"], [999_400, "$999K"],
    [999_600, "$1.0M"], [3_400_000, "$3.4M"], [12_300_000, "$12M"], [1_050_000_000, "$1.05B"], [12_000_000_000, "$12B"], [-1234, "-$1.2K"],
  ])("%s is %s: no decimal from 10 of its unit up", (n, s) => expect(usdShort(n)).toBe(s));
});

describe("safeLink", () => {
  it("returns only http(s) addresses", () => {
    expect(safeLink("https://www.facebook.com/reel/1")).toBe("https://www.facebook.com/reel/1");
    expect(safeLink("  HTTP://Example.com/a b ")).toBe("http://example.com/a%20b");
    for (const bad of ["javascript:alert(1)", "JaVaScRiPt:alert(1)", "data:text/html,x", "ftp://x.com", "www.facebook.com", "NA", "GDN", "", "//evil.com", null, 5]) {
      expect(safeLink(bad as string), String(bad)).toBeNull();
    }
  });
});

describe("cellFormat", () => {
  it("formats each platform's columns as in the content spec", () => {
    const at = (p: Platform, h: string) => DCOLS[p].indexOf(h);
    const f = (p: Platform, h: string, v: number) => cellFormat(p, at(p, h), v);
    expect(f("Meta", "Reach", 554545.4)).toBe("554,545");
    expect(f("Meta", "CPM", 0.26)).toBe("$0.26");
    expect(f("Meta", "CPV", 0.01234)).toBe("$0.012");
    expect(f("Meta", "CPE", 0.0011)).toBe("$0.001");
    expect(f("Meta", "CTR", 0.0011)).toBe("0.11%");
    expect(f("Meta", "VTR (6/10/15 Sec)", 0.4966)).toBe("49.66%");
    expect(f("Meta", "Video Play at % 25%", 157367)).toBe("157,367");
    expect(f("Meta", "Frequency", 1.77)).toBe("1.77");
    expect(f("Meta", "CPC", 0.2)).toBe("$0.20");
    expect(f("Meta", "Spent (USD)", 1234.5)).toBe("$1,234.50");
    expect(f("YouTube", "CPV", 0.001234)).toBe("$0.0012");
    expect(f("YouTube", "Video Play at % 25%", 0.9741)).toBe("97.41%");
    expect(f("YouTube", "Avg. Imp. Freq. /User", 1.26)).toBe("1.3");
    expect(f("YouTube", "Unique User", 804129)).toBe("804,129");
    expect(f("TikTok", "CPV", 0.002)).toBe("$0.0020");
    expect(f("TikTok", "Video Plays at % 100%", 13829)).toBe("13,829");
    expect(f("TikTok", "Frequency", 1.96)).toBe("1.96");
    expect(f("TikTok", "Cost", 110.98)).toBe("$110.98");
  });
  it("shows his text as written and a blank cell as blank", () => {
    expect(cellFormat("TikTok", 7, "0.34 USD")).toBe("0.34 USD");
    expect(cellFormat("YouTube", 7, "NA")).toBe("NA");
    expect(cellFormat("Meta", 22, null)).toBe("");
    expect(cellFormat("Meta", 2, 5)).toBe("5");
    expect(cellFormat("Meta", 99, 5)).toBe("5"); // no such column: the number as is
  });
});

// ---- The view --------------------------------------------------------------------------------------------------

describe("digitalView: cards", () => {
  it("adds every ad in view, CPV from the rows with views only", () => {
    const c = view().cards;
    expect(c).toEqual({ spend: 52000, ads: 7, imp: 40000, reach: 4300, views: 11500, clicks: 104, cpm: 1300, cpv: 4, ctr: 0.0026, cpc: 500 });
    // CPV: 46,000 spent on the rows with views ÷ 11,500 views; all 52,000 would give 4.52.
    expect(digitalCardText(c)).toEqual([
      { id: "spend", label: "Spend", value: "$52,000", sub: "7 ads / placements" },
      { id: "imp", label: "Impressions", value: "40.0K", sub: "CPM $1,300.00" },
      { id: "reach", label: "Reach", value: "4.3K", sub: "added across ads, not de-duplicated" },
      { id: "views", label: "Video views", value: "11.5K", sub: "CPV $4.0000" },
      { id: "clicks", label: "Clicks", value: "104", sub: "CTR 0.26% · CPC $500.000" },
    ]);
  });
  it("shows the dash for a rate whose denominator is 0", () => {
    const c = view({ platform: "TikTok", brand: "SkinZen Shower Gel" }).cards;
    expect(c).toEqual({ spend: 0, ads: 0, imp: 0, reach: 0, views: 0, clicks: 0, cpm: null, cpv: null, ctr: null, cpc: null });
    expect(digitalCardText(c).map((x) => `${x.value} | ${x.sub}`)).toEqual([
      "$0 | 0 ads / placements", "0 | CPM –", "0 | added across ads, not de-duplicated", "0 | CPV –", "0 | CTR – · CPC –",
    ]);
    // TikTok alone: clicks 0 over 9,000 impressions is 0.00%, not a dash; CPC has no clicks to divide by.
    expect(digitalCardText(view({ platform: "TikTok" }).cards)[4].sub).toBe("CTR 0.00% · CPC –");
  });
  it("keeps values unrounded; rounding is at display", () => {
    const tiny = data([ad("Meta", T, { b: "A", m: "2026-07", imp: 3, clicks: 1, spend: 0.1 }), ad("Meta", T, { b: "A", m: "2026-07", imp: 3, spend: 0.2 })]);
    const c = digitalView({ sources: [{ slug: "t", name: "T", data: tiny }], brandOf, business: null, params: P() }).cards;
    expect(c.spend).toBe(0.3);
    expect(c.cpc).toBeCloseTo(0.3, 9);
    expect(c.ctr).toBeCloseTo(1 / 6, 9);
  });
});

describe("digitalView: filters", () => {
  it("Platform, Brand and Month narrow every figure", () => {
    expect(view({ platform: "Meta" }).cards.spend).toBe(42000);
    expect(view({ brand: "SkinZen Shower Gel" }).cards.spend).toBe(21000);
    expect(view({ month: "2026-08" }).cards.spend).toBe(12000);
    expect(view({ brand: "SkinZen Shower Gel", month: "2026-08" }).cards.spend).toBe(4000);
    expect(view({ platform: "Meta", brand: "Savlon Soap", month: "2026-08" }).cards).toMatchObject({ spend: 8000, ads: 2 });
  });
  it("Business keeps only that business's dataset", () => {
    const v = view({}, { business: TOI });
    expect(v.cards.spend).toBe(32000);
    expect(v.businesses).toEqual(["Toiletries"]);
    expect(v.showBusiness).toBe(false);
    expect(view().showBusiness).toBe(true);
  });
  it("a set of businesses keeps only the set's datasets, named and charted by business as under All", () => {
    const v = view({}, { business: { slugs: ["hygiene"], name: "Your businesses" } });
    expect(v.cards.spend).toBe(20000);
    expect(v.businesses).toEqual(["Hygiene"]);
    expect(v.brands).toEqual(["Freedom Sanitary Napkin"]);
    const both = view({}, { business: { slugs: ["hygiene", "toiletries-biz"], name: "Your businesses" } });
    expect(both.cards.spend).toBe(52000);
    expect(both.showBusiness).toBe(true);
    expect(both.bars.title).toBe("Spend by business");
    expect(view({}, { business: { slugs: ["salt"], name: "Your businesses" } }).empty).toBe("no-business");
  });
  it("matches the business by its slug (the digital:<slug> key), never by its name", () => {
    expect(view({}, { business: { slug: "toiletries-biz", name: "Toiletries Business" } }).cards.spend).toBe(32000);
    expect(view({}, { business: { slug: "toiletries", name: "Toiletries" } }).empty).toBe("no-business");
  });
  it("offers the brands in view by their full names, A to Z, and the months oldest first", () => {
    expect(view().brands).toEqual(["Freedom Sanitary Napkin", "Savlon Soap", "SkinZen Shower Gel"]);
    expect(view({}, { business: TOI }).brands).toEqual(["Savlon Soap", "SkinZen Shower Gel"]);
    expect(view().months).toEqual([{ key: "2026-07", label: "Jul'26" }, { key: "2026-08", label: "Aug'26" }, { key: "2026-09", label: "Sep'26" }]);
  });
  it("drops a brand or month not in view, and matches a brand by name whatever its case or spacing", () => {
    const off = view({ brand: "Freedom Sanitary Napkin", month: "2026-10" }, { business: TOI });
    expect(off.params).toMatchObject({ brand: null, month: null });
    expect(off.cards.spend).toBe(32000);
    const v = view({ brand: "skinzen  shower gel" });
    expect(v.params.brand).toBe("SkinZen Shower Gel");
    expect(v.cards.spend).toBe(21000);
  });
});

describe("digitalView: charts", () => {
  it("monthly: every month in the data, USD per platform under the filters other than Month", () => {
    expect(view().monthly).toEqual([
      { month: "2026-07", label: "Jul'26", values: { Meta: 30000, YouTube: 7000, TikTok: 0 }, total: 37000 },
      { month: "2026-08", label: "Aug'26", values: { Meta: 12000, YouTube: 0, TikTok: 0 }, total: 12000 },
      { month: "2026-09", label: "Sep'26", values: { Meta: 0, YouTube: 0, TikTok: 3000 }, total: 3000 },
    ]);
    // A Month filter leaves the trend whole; Platform still narrows it.
    expect(view({ month: "2026-08", platform: "Meta" }).monthly.map((m) => [m.label, m.total])).toEqual([["Jul'26", 30000], ["Aug'26", 12000], ["Sep'26", 0]]);
    expect(view({ month: "2026-08" }).monthly).toEqual(view().monthly);
    expect(view({ month: "2026-08" }).cards.spend).toBe(12000); // the cards still follow Month
    expect(view().monthly.map((m) => usdShort(m.total))).toEqual(["$37K", "$12K", "$3.0K"]);
  });
  it("bars: by business when All, else by brand, biggest first", () => {
    expect(view().bars).toEqual({ title: "Spend by business", sub: "USD", items: [{ name: "Toiletries", value: 32000 }, { name: "Hygiene", value: 20000 }] });
    expect(view({}, { business: TOI }).bars).toEqual({
      title: "Spend by brand", sub: "USD, current filters", items: [{ name: "SkinZen Shower Gel", value: 21000 }, { name: "Savlon Soap", value: 11000 }],
    });
    expect(view({ platform: "TikTok" }).bars.items).toEqual([{ name: "Toiletries", value: 3000 }]); // a business at 0 has no bar
  });
});

describe("digitalView: ad tables", () => {
  it("has his columns, rows in file order, full brand names, month labels and the business under the brand", () => {
    const meta = table(view(), "Meta");
    expect(meta.columns).toEqual(DCOLS.Meta);
    expect(meta.columns).toHaveLength(23);
    expect(table(view(), "YouTube").columns).toHaveLength(19);
    expect(table(view(), "TikTok").columns).toHaveLength(19);
    expect(meta.title).toBe("Meta (Facebook & Instagram) · ads data");
    expect(table(view(), "YouTube").title).toBe("YouTube · ads data");
    expect(table(view(), "TikTok").title).toBe("TikTok · ads data");
    expect(meta.count).toBe(5);
    expect(meta.rows.map((r) => [r.cells[0].text, r.business, r.cells[1].text])).toEqual([
      ["SkinZen Shower Gel", "Toiletries", "Jul'26"], ["SkinZen Shower Gel", "Toiletries", "Aug'26"], ["Savlon Soap", "Toiletries", "Aug'26"],
      ["Savlon Soap", "Toiletries", "Aug'26"], ["Freedom Sanitary Napkin", "Hygiene", "Jul'26"],
    ]);
    const first = texts(meta.rows[0]);
    expect(first[DCOLS.Meta.indexOf("Spent (USD)")]).toBe("$10,000.00");
    expect(first[DCOLS.Meta.indexOf("Reach")]).toBe("1,000");
    expect(first[DCOLS.Meta.indexOf("CPM")]).toBe("");
  });
  it("links only http(s) addresses, shortened to 28 characters", () => {
    const meta = table(view(), "Meta");
    const link = DCOLS.Meta.indexOf("Content Link");
    expect(meta.rows[0].cells[link]).toEqual({ text: "https://www.facebook.com/ree…", href: "https://www.facebook.com/reel/1", title: "https://www.facebook.com/reel/1" });
    expect(meta.rows[2].cells[link]).toEqual({ text: "javascript:alert(1)", href: null, title: "javascript:alert(1)" });
    expect(table(view(), "TikTok").rows[0].cells[DCOLS.TikTok.indexOf("Content Link")]).toEqual({ text: "NA", href: null, title: "NA" });
    const short = data([ad("Meta", T, { b: "A", m: "2026-07", link: "https://x.com/abcdefghijklmn", spend: 1 })]); // exactly 28 characters
    const cell = table(digitalView({ sources: [{ slug: "t", name: "T", data: short }], brandOf, business: null, params: P() }), "Meta").rows[0].cells[link];
    expect(cell).toEqual({ text: "https://x.com/abcdefghijklmn", href: "https://x.com/abcdefghijklmn", title: "https://x.com/abcdefghijklmn" });
  });
  it("adds counts and spend in the Total row; rates stay blank", () => {
    const meta = table(view(), "Meta");
    const at = (h: string) => meta.total[DCOLS.Meta.indexOf(h)];
    expect([at("Reach"), at("Impressions"), at("ThruPlays"), at("Post Engagements"), at("Clicks"), at("Spent (USD)")]).toEqual([2700, 24000, 3500, 340, 90, 42000]);
    expect([at("Brand"), at("CPM"), at("CPV"), at("CTR"), at("Frequency"), at("VTR (6/10/15 Sec)")]).toEqual([null, null, null, null, null, null]);
    expect(at("Video Play at % 25%")).toBe(0); // Meta video plays are counts: added
    expect(table(view(), "YouTube").total[DCOLS.YouTube.indexOf("Video Play at % 25%")]).toBeNull(); // YouTube's are percents: not added
    expect(table(view(), "TikTok").total[DCOLS.TikTok.indexOf("Video Plays at % 25%")]).toBe(0);
    const cells = meta.totalCells;
    expect(cells[0]).toBe("Total");
    expect(cells[DCOLS.Meta.indexOf("Spent (USD)")]).toBe("$42,000.00");
    expect(cells[DCOLS.Meta.indexOf("Impressions")]).toBe("24,000");
    expect(cells[DCOLS.Meta.indexOf("CPM")]).toBe("");
    expect(TOTAL_NOTE).toBe("Total row adds spend and count columns only; rates (CPM, CPV, CTR, frequency) aren't added up.");
  });
  it("follows Brand and Month in every table, Platform picks the table, tabs count the rows", () => {
    const v = view({ brand: "Savlon Soap" });
    expect(v.tables.map((t) => [t.platform, t.count])).toEqual([["Meta", 2], ["YouTube", 0], ["TikTok", 1]]);
    expect(v.tables.map(tabLabel)).toEqual(["Meta (2)", "YouTube (0)", "TikTok (1)"]);
    expect(table(v, "Meta").total[DCOLS.Meta.indexOf("Spent (USD)")]).toBe(8000);
    expect(view({ platform: "TikTok", tab: "Meta" }).tab).toBe("TikTok");
    expect(view({ tab: "YouTube" }).tab).toBe("YouTube");
    expect(view().tab).toBe("Meta");
    expect(view({ brand: "Savlon Soap", month: "2026-09" }).tab).toBe("TikTok"); // no tab asked: the first table with rows
    expect(view({ platform: "TikTok", brand: "SkinZen Shower Gel" }).tab).toBe("TikTok");
    expect(tableEmptyText("YouTube")).toBe("No YouTube rows for these filters.");
  });
  it("adds a spend or count cell written as text the same way the cards do", () => {
    const head = ["Brand", "Month", "Content Type", "Content Link", "Bid Type", "Reach", "Impressions", "Spent (USD)"];
    const wb = openWorkbook(new Uint8Array(makeXlsx([
      { name: "Meta", rows: [head, [], ["A", "Jul'26", "Video", "x", "CPV", 10, 1000, "1,234"], ["A", "Jul'26", "Video", "x", "CPV", "20", 1000, 66], ["A", "Jul'26", "Video", "x", "CPV", 5, 1000, "NA"]] },
      { name: "YouTube", rows: [head] }, { name: "TikTok", rows: [head] },
    ])));
    const one = { slug: "salt", name: "Salt", data: readDigital(wb, { fileName: "d.xlsx", business: { slug: "salt", name: "Salt" }, now: NOW }).data };
    const v = digitalView({ sources: [one], brandOf, business: null, params: P() });
    const meta = table(v, "Meta");
    expect(v.cards.spend).toBe(1300);
    expect(meta.total[DCOLS.Meta.indexOf("Spent (USD)")]).toBe(v.cards.spend);
    expect(meta.totalCells[DCOLS.Meta.indexOf("Spent (USD)")]).toBe("$1,300.00");
    expect(meta.total[DCOLS.Meta.indexOf("Reach")]).toBe(v.cards.reach);
    expect(v.cards.reach).toBe(35);
    expect(meta.rows[0].cells[DCOLS.Meta.indexOf("Spent (USD)")].text).toBe("1,234"); // the cell itself stays his text
  });
  it("reads a text percent cell (\"1.5%\") as the fraction 0.015 in raw, and shows it as written", () => {
    const head = ["Brand", "Month", "Content Type", "Content Link", "Bid Type", "Reach", "Impressions", "CTR", "Spent (USD)"];
    const wb = openWorkbook(new Uint8Array(makeXlsx([
      { name: "Meta", rows: [head, [], ["A", "Jul'26", "Video", "x", "CPV", 10, 1000, "1.5%", 5], ["A", "Jul'26", "Video", "x", "CPV", 10, 1000, "NA", 5]] },
      { name: "YouTube", rows: [head] }, { name: "TikTok", rows: [head] },
    ])));
    const one = { slug: "salt", name: "Salt", data: readDigital(wb, { fileName: "d.xlsx", business: { slug: "salt", name: "Salt" }, now: NOW }).data };
    const meta = table(digitalView({ sources: [one], brandOf, business: null, params: P() }), "Meta");
    const ci = DCOLS.Meta.indexOf("CTR");
    expect(meta.rows[0].raw[ci]).toBeCloseTo(0.015, 10);
    expect(meta.rows[0].cells[ci].text).toBe("1.5%"); // the page shows his text
    expect(meta.rows[1].raw[ci]).toBe("NA");
  });
  it("carries each row's raw cells and each column's kind next to the text, for the downloads", () => {
    const meta = table(view(), "Meta");
    const si = DCOLS.Meta.indexOf("Spent (USD)");
    expect(meta.kinds).toHaveLength(23);
    expect(meta.kinds[si]).toBe("spend");
    expect(meta.rows[0].raw).toHaveLength(23);
    expect(meta.rows[0].raw[si]).toBe(10_000); // the number, where the text is "$10,000.00"
    expect(meta.rows[0].raw[DCOLS.Meta.indexOf("Reach")]).toBe(1000);
    expect(meta.rows[0].raw[DCOLS.Meta.indexOf("CPM")]).toBeNull();
    expect(meta.rows[0].raw[0]).toBe("SkinZen Shower Gel");
    expect(meta.rows[0].raw[1]).toBe("Jul'26");
    expect(meta.rows[0].raw[DCOLS.Meta.indexOf("Content Link")]).toBe("https://www.facebook.com/reel/1"); // the whole address
  });
  it("shows the first 50 rows until all=1", () => {
    const many = (n: number) => [{ slug: "t", name: "T", data: data(Array.from({ length: n }, (_, i) => ad("Meta", T, { b: "A", m: "2026-07", spend: i + 1 }))) }];
    const cut = table(digitalView({ sources: many(51), brandOf, business: null, params: P() }), "Meta");
    expect([cut.count, cut.rows.length, cut.cut]).toEqual([51, 50, true]);
    expect(tableSub(cut)).toBe("Same headings as the sheet · 50 of 51 rows · 23 columns, choose them with Columns");
    expect(showToggle(cut, false)).toBe("Show all 51 rows");
    expect(cut.total[DCOLS.Meta.indexOf("Spent (USD)")]).toBe((51 * 52) / 2); // the total covers every row, not only those shown
    const all = table(digitalView({ sources: many(51), brandOf, business: null, params: P({ all: true }) }), "Meta");
    expect([all.rows.length, all.cut]).toEqual([51, false]);
    expect(all.rows.at(-1)!.cells[DCOLS.Meta.indexOf("Spent (USD)")].text).toBe("$51.00");
    expect(showToggle(all, true)).toBe("Show first 50");
    const fifty = table(digitalView({ sources: many(50), brandOf, business: null, params: P() }), "Meta");
    expect([fifty.rows.length, fifty.cut, showToggle(fifty, false), showToggle(fifty, true)]).toEqual([50, false, null, null]);
    expect(tableSub(fifty)).toBe("Same headings as the sheet · 50 of 50 rows · 23 columns, choose them with Columns");
  });
});

describe("digitalView: empty states and header", () => {
  it("no Digital data at all, or none for the chosen business", () => {
    const none = digitalView({ sources: [], brandOf, business: null, params: P() });
    expect(none.empty).toBe("no-data");
    expect(none.tables.map((t) => t.count)).toEqual([0, 0, 0]);
    expect(view({}, { business: { slug: "salt", name: "Salt" } }).empty).toBe("no-business");
    expect(view().empty).toBeNull();
    expect(noFileText("Salt")).toBe("No digital file for Salt yet.");
  });
  it("names the businesses in view", () => {
    expect(digitalSubline(["Toiletries", "Hygiene", "Salt"])).toBe("Toiletries, Hygiene and Salt business · Meta (Facebook, Instagram), YouTube and TikTok · spend in USD");
    expect(digitalSubline(["Toiletries", "Hygiene"])).toBe("Toiletries and Hygiene business · Meta (Facebook, Instagram), YouTube and TikTok · spend in USD");
    expect(digitalSubline(["Salt"])).toBe("Salt business · Meta (Facebook, Instagram), YouTube and TikTok · spend in USD");
    expect(view().businesses).toEqual(["Toiletries", "Hygiene"]);
  });
  it("has no em or en dash in its copy", () => {
    const v = view();
    const copy = [TOTAL_NOTE, digitalSubline(["A", "B"]), noFileText("X"), tableEmptyText("Meta"), tableSub(table(v, "Meta")), v.bars.title, v.bars.sub,
      ...v.tables.map((t) => t.title), ...digitalCardText(v.cards).flatMap((c) => [c.label, c.sub])];
    for (const t of copy) expect(t, t).not.toMatch(/[–—]/);
  });
});

describe("digitalSources", () => {
  const d = (bz: string) => data([ad("Meta", bz, { b: "A", m: "2026-07", spend: 1 })]);
  const BIZ = [{ slug: "salt", name: "Salt Business", hidden: false }, { slug: "old", name: "Old", hidden: true }];
  it("takes the slug from the digital:<slug> key and the name from the catalog", () => {
    const got = digitalSources([{ key: "digital:salt", data: d("Salt") }, { key: "atl:soap", data: d("X") }], BIZ);
    expect(got.map((s) => [s.slug, s.name])).toEqual([["salt", "Salt Business"]]);
  });
  it("leaves out a file whose business is not in the catalog, as ATL does", () => {
    const got = digitalSources([{ key: "digital:gone", data: d("Gone Biz") }, { key: "digital:salt", data: d("Salt") }, { key: "digital:empty", data: data([]) }], BIZ);
    expect(got.map((s) => s.slug)).toEqual(["salt"]);
  });
  it("leaves out a hidden business's file", () => {
    expect(digitalSources([{ key: "digital:old", data: d("Old") }, { key: "digital:salt", data: d("Salt") }], BIZ).map((s) => s.slug)).toEqual(["salt"]);
  });
});

describe("empty states when every Digital file is left out", () => {
  it("is none-shown, not no-data, when files exist but none is shown", () => {
    expect(digitalView({ sources: [], files: 2, brandOf, business: null, params: P() }).empty).toBe("none-shown");
    expect(digitalView({ sources: [], files: 2, brandOf, business: TOI, params: P() }).empty).toBe("none-shown");
    expect(digitalView({ sources: [], files: 0, brandOf, business: null, params: P() }).empty).toBe("no-data");
    expect(digitalView({ sources: [], brandOf, business: null, params: P() }).empty).toBe("no-data");
    expect(view({}, { files: 5 }).empty).toBeNull();
  });
  it("names one clear message for each", () => {
    expect(emptyTitle("none-shown", "Salt")).toBe("No digital file for the businesses shown.");
    expect(emptyTitle("no-business", "Salt")).toBe("No digital file for Salt yet.");
    expect(emptyTitle("no-business", { slugs: ["salt"], name: "Your businesses" })).toBe("No digital file for your businesses yet.");
    expect(noFileText({ slug: "salt", name: "Salt" })).toBe("No digital file for Salt yet.");
    expect(emptyTitle("none-shown", "Salt")).not.toMatch(/[–—]/);
  });
});

describe("stackScale and monthText", () => {
  it("columns as a % of the biggest month, segments as a % of their column", () => {
    const s = stackScale(view().monthly);
    expect(s[0].height).toBe(100);
    expect(s[1].height).toBeCloseTo((12000 / 37000) * 100, 4);
    expect(s[0].parts.Meta).toBeCloseTo((30000 / 37000) * 100, 4);
    expect(s[0].parts.TikTok).toBe(0);
    expect(s[2].parts.TikTok).toBe(100);
    const none = stackScale([{ values: { Meta: 0, YouTube: 0, TikTok: 0 }, total: 0 }]);
    expect(none).toEqual([{ height: 0, parts: { Meta: 0, YouTube: 0, TikTok: 0 } }]);
  });
  it("reads a column for a screen reader: each platform with spend, then the total", () => {
    const [jul, , sep] = view().monthly;
    expect(digitalMonthText(jul)).toBe("Jul'26: Meta $30,000, YouTube $7,000, total $37,000");
    expect(digitalMonthText(sep)).toBe("Sep'26: TikTok $3,000, total $3,000");
    expect(digitalMonthText({ ...sep, values: { Meta: 0, YouTube: 0, TikTok: 0 }, total: 0 })).toBe("Sep'26: total $0");
  });
});

// ---- His three real files ----------------------------------------------------------------------------------------

const FILES = [
  ["Toiletries_Business_Digital_Media_Data_FY_26-27.xlsx", "toiletries", "Toiletries"],
  ["Hygiene_Business.xlsx", "hygiene", "Hygiene"],
  ["Salt_Business.xlsx", "salt", "Salt"],
] as const;

/** The plain sum of a sheet's spend column, straight from his cells: the column headed "Spent (USD)" or "Cost". */
function sheetSpend(file: string, sheet: Platform): number {
  const ws = openWorkbook(new Uint8Array(clientFile(file))).sheet(sheet);
  if (!ws) return 0;
  let col = 0;
  for (let c = 1; c <= ws.maxCol; c++) if (/^(spent \(usd\)|cost)$/i.test(String(ws.v(1, c) ?? "").trim())) col = c;
  if (!col) return 0;
  let s = 0;
  for (let r = 2; r <= ws.maxRow; r++) { const v = ws.v(r, col); if (typeof v === "number") s += v; }
  return s;
}

describe.skipIf(!hasClientFiles)("digitalView with his 3 real Digital files", () => {
  const sources: DigitalSource[] = hasClientFiles
    ? FILES.map(([file, slug, name]) => ({ slug, name, data: readDigital(openWorkbook(new Uint8Array(clientFile(file))), { fileName: file, business: { slug, name }, now: NOW }).data }))
    : [];
  const spendCol = (p: Platform) => DCOLS[p].length - 1;

  it.each(FILES)("%s: the Spend card and each table's total spend are the sums of his spend cells", (file, slug, name) => {
    const v = digitalView({ sources, brandOf: () => null, business: { slug, name }, params: P() });
    const his = { Meta: sheetSpend(file, "Meta"), YouTube: sheetSpend(file, "YouTube"), TikTok: sheetSpend(file, "TikTok") };
    expect(his.Meta + his.YouTube).toBeGreaterThan(0); // positive control: his cells were read
    expect(v.cards.spend).toBeCloseTo(his.Meta + his.YouTube + his.TikTok, 6);
    expect(digitalCardText(v.cards)[0].value).toBe(`$${Math.round(his.Meta + his.YouTube + his.TikTok).toLocaleString("en-US")}`);
    for (const p of ["Meta", "YouTube", "TikTok"] as const) {
      expect(table(v, p).total[spendCol(p)], p).toBeCloseTo(his[p], 6);
      expect(digitalView({ sources, brandOf: () => null, business: { slug, name }, params: P({ platform: p }) }).cards.spend, p).toBeCloseTo(his[p], 6);
    }
  });
  it("all three together add up to his three files", () => {
    const v = digitalView({ sources, brandOf: () => null, business: null, params: P() });
    const his = FILES.map(([file]) => sheetSpend(file, "Meta") + sheetSpend(file, "YouTube") + sheetSpend(file, "TikTok"));
    expect(v.cards.spend).toBeCloseTo(his[0] + his[1] + his[2], 6);
    expect(v.bars.items.map((b) => b.name).sort()).toEqual(["Hygiene", "Salt", "Toiletries"]);
    expect(v.bars.items.find((b) => b.name === "Salt")!.value).toBeCloseTo(his[2], 6);
  });
});
