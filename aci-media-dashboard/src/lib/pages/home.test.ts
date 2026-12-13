import { describe, expect, it } from "vitest";
import type { AtlCategory, AtlRow } from "@/lib/ingest/readers/atl";
import { readFy, type FyRow } from "@/lib/ingest/readers/fy";
import { clientFile, hasClientFiles } from "@/lib/ingest/test-workbooks";
import { openWorkbook } from "@/lib/ingest/workbook";
import type { AtlSource } from "./atl";
import { ad, data, SOURCES as DIGITAL, brandOf as digitalBrandOf } from "./digital-test-data";
import { formatMn } from "./fy-spend";
import { homeView, type HomeInput } from "./home";

// ---- Synthetic data ------------------------------------------------------------------------------------------------

const z = (...v: number[]) => [...v, ...Array(12 - v.length).fill(0)];
const BIZ = [
  { slug: "toiletries", name: "Toiletries", hidden: false },
  { slug: "hygiene", name: "Hygiene", hidden: false },
  { slug: "others", name: "Food & Beverage", hidden: false },
];
const TOILETRIES = { slug: "toiletries", name: "Toiletries" };
const HYGIENE = { slug: "hygiene", name: "Hygiene" };
const OTHERS = { slug: "others", name: "Food & Beverage" };

// Jul 5.5, Aug 3, Sep 3, Oct 4: 15.5 to date, last FY 15.
const ROWS: FyRow[] = [
  { biz: "Toiletries", b: "Savlon HW", med: "TV", m: z(1, 2, 2.5, 2.8), py: 10 },
  { biz: "Toiletries", b: "Savlon HW", med: "Digital", m: z(0.5, 0, 0.5, 0.5), py: 0 },
  { biz: "Toiletries", b: "Lux", med: "Print", m: z(4), py: 0 },
  { biz: "Hygiene", b: "Angel", med: "OOH", m: z(0, 1), py: 2 },
  { biz: "Hygiene", b: "Angel", med: "TV", m: z(0, 0, 0, 0.7), py: 3 },
  { biz: "Hygiene", b: "Ghost", med: "TV", m: z(), py: 0 },
];

const row = (b: string, o: Partial<AtlRow> = {}): AtlRow => ({ b, grp: 0, acd: 0, ngrp: 0, sp: 0, sov: 0, soe: 0, reach: 0, spots: 0, cprp: 0, ...o });
const cat = (name: string, own: string[], months: Record<string, AtlRow[]>, top: Partial<AtlCategory> = {}): AtlCategory =>
  ({ name, biz: "", title: name, category: "", tg: "", pop: 0, own, brands: [...new Set(Object.values(months).flat().map((r) => r.b))], months, ...top });

const SOAP = cat("Savlon Soap", ["Savlon Soap"], {
  "2026-09": [row("Savlon Soap", { grp: 60, ngrp: 60, sp: 1_000_000, sov: 1, soe: 1, reach: 0.4, cprp: 16667 })],
  "2026-10": [
    row("Lux", { grp: 200, ngrp: 200, sp: 6_000_000, sov: 0.5, soe: 0.6 }),
    row("Septex", { grp: 80, ngrp: 80, sp: 1_000_000, sov: 0.2, soe: 0.1 }),
    row("Savlon Soap", { grp: 120, ngrp: 120, sp: 3_000_000, sov: 0.3, soe: 0.3, reach: 0.5, spots: 50, cprp: 20000 }),
  ],
}, { category: "Soap", tg: "Female 25+" });
const SEPTEX = cat("Septex Bar", ["Septex Bar"], { "2026-11": [row("Septex Bar", { grp: 10, ngrp: 10, sp: 100_000, sov: 1, soe: 1 })] });
// Our Freedom is on air in Sep, but in its latest month only a competitor is.
const FREEDOM = cat("Freedom", ["Freedom"], {
  "2026-09": [row("Freedom", { grp: 5, ngrp: 5, sp: 100_000, sov: 1, soe: 1 })],
  "2026-10": [row("Whisper", { grp: 9, ngrp: 9, sp: 200_000, sov: 1, soe: 1 })],
}, { tg: "Female 15-35" });
const ATL: AtlSource[] = [
  { slug: "septex", data: SEPTEX, fileName: "10._2026_Dash_Board_-_Septex.xlsx" },
  { slug: "freedom", data: FREEDOM, fileName: "1._Freedom.xlsx" },
  { slug: "soap", data: SOAP, fileName: "2._2026_Dash_Board_-_Savlon_Soap.xlsx" },
];
const entry = (slug: string, name: string, businessSlug: string, ownBrands: string[]) => ({ slug, name, businessSlug, ownBrands, hidden: false });

const CATALOG: HomeInput["catalog"] = {
  businesses: BIZ,
  // the catalog lists categories A to Z, never in page order
  atl: [entry("freedom", "Freedom", "hygiene", ["Freedom"]), entry("soap", "Savlon Soap", "toiletries", ["Savlon Soap"]), entry("septex", "Septex Bar", "toiletries", ["Septex Bar"])],
  businessOf: (n) => BIZ.find((b) => b.name.toLowerCase() === n.toLowerCase()) ?? null,
  brandOf: (n) => (n === "Savlon HW" ? { name: "Savlon Handwash" } : digitalBrandOf(n)),
};

const input = (over: Partial<HomeInput> = {}): HomeInput => ({
  fy: { rows: ROWS, fyStart: 2026 }, atl: ATL, digital: DIGITAL, catalog: CATALOG, business: null, rate: 110, ...over,
});
const home = (over: Partial<HomeInput> = {}) => homeView(input(over));
const fyOf = (rows: FyRow[], over: Partial<HomeInput> = {}) => home({ fy: { rows, fyStart: 2026 }, ...over }).fy!;
const card = (rows: FyRow[], id: string, over: Partial<HomeInput> = {}) => fyOf(rows, over).cards.find((c) => c.id === id)!;

// ---- Header --------------------------------------------------------------------------------------------------------

describe("homeView subline", () => {
  it("names all businesses, the FY and the reported range", () => {
    expect(home().subline).toBe("ACI Consumer Brands · all businesses · FY 2026-27, Jul'26 to Oct'26 reported · BDT Mn unless noted");
  });
  it("names the chosen business", () => {
    expect(home({ business: HYGIENE }).subline).toBe("ACI Consumer Brands · Hygiene · FY 2026-27, Jul'26 to Oct'26 reported · BDT Mn unless noted");
  });
  it("names one month alone, and says when no month is reported", () => {
    expect(home({ fy: { rows: [{ biz: "Toiletries", b: "Lux", med: "TV", m: z(3), py: 1 }], fyStart: 2026 } }).subline)
      .toBe("ACI Consumer Brands · all businesses · FY 2026-27, Jul'26 reported · BDT Mn unless noted");
    expect(home({ fy: { rows: [{ biz: "Toiletries", b: "Lux", med: "TV", m: z(), py: 1 }], fyStart: 2026 } }).subline)
      .toBe("ACI Consumer Brands · all businesses · FY 2026-27, no months reported · BDT Mn unless noted");
  });
  it("leaves the FY out when there is no FY data", () => {
    const v = home({ fy: null });
    expect(v.fy).toBeNull();
    expect(v.subline).toBe("ACI Consumer Brands · all businesses · BDT Mn unless noted");
  });
});

// ---- Cards ---------------------------------------------------------------------------------------------------------

describe("homeView cards", () => {
  it("shows spend to date, the latest month, last FY and the TV share, in page order", () => {
    expect(fyOf(ROWS).cards).toEqual([
      { id: "spend", label: "Spend to date", value: "15.50", unit: "BDT Mn", raw: 15.5, sub: "Jul'26 to Oct'26 · 4 of 12 months of FY 2026-27" },
      { id: "month", label: "Oct'26 spend", value: "4.00", unit: "BDT Mn", raw: 4, sub: "▲ 33% vs Sep'26" },
      { id: "lastfy", label: "FY 2025-26 full year", value: "15.00", unit: "BDT Mn", raw: 15, sub: "103% spent so far" },
      { id: "tv", label: "TV share of spend", value: "58%", unit: null, raw: 9 / 15.5, sub: "Digital 10% · Print 26% · OOH 6%" },
    ]);
  });

  it("gives the figure and its unit apart, so the page never parses the unit out of a string", () => {
    const [spend, , , tv] = fyOf([{ biz: "Toiletries", b: "Lux", med: "TV", m: z(1234.5), py: 0 }]).cards;
    expect([spend.value, spend.unit]).toEqual(["1,234.50", "BDT Mn"]);
    expect([tv.value, tv.unit]).toEqual(["100%", null]);
    expect([spend.raw, tv.raw]).toEqual([1234.5, 1]); // the number behind the text, the share a fraction
  });

  it("keeps the unrounded number behind a rounded card", () => {
    expect(card([{ biz: "Toiletries", b: "Lux", med: "TV", m: z(1.23456), py: 0 }], "spend")).toMatchObject({ value: "1.23", raw: 1.23456 });
  });

  it("shows a fall with a down arrow and the whole percent", () => {
    expect(card([{ biz: "Toiletries", b: "Lux", med: "TV", m: z(0, 0, 5, 4), py: 0 }], "month").sub).toBe("▼ 20% vs Sep'26");
  });

  it("says Latest month when only one month is reported, or the month before had no spend", () => {
    expect(card([{ biz: "Toiletries", b: "Lux", med: "TV", m: z(3), py: 0 }], "month")).toEqual({ id: "month", label: "Jul'26 spend", value: "3.00", unit: "BDT Mn", raw: 3, sub: "Latest month" });
    expect(card([{ biz: "Toiletries", b: "Lux", med: "TV", m: z(1, 0, 0, 2), py: 0 }], "month").sub).toBe("Latest month");
  });

  it("says No months reported yet on the spend and month cards when no month is reported", () => {
    const rows: FyRow[] = [{ biz: "Toiletries", b: "Lux", med: "TV", m: z(), py: 1 }];
    expect(card(rows, "spend")).toEqual({ id: "spend", label: "Spend to date", value: "0.00", unit: "BDT Mn", raw: 0, sub: "No months reported yet" });
    expect(card(rows, "month")).toEqual({ id: "month", label: "Latest month spend", value: "0.00", unit: "BDT Mn", raw: 0, sub: "No months reported yet" });
  });

  it("shows no change as 0%, without an arrow", () => {
    expect(card([{ biz: "Toiletries", b: "Lux", med: "TV", m: z(2, 2), py: 0 }], "month").sub).toBe("0% vs Jul'26");
  });

  it("names one reported month alone in the spend card", () => {
    expect(card([{ biz: "Toiletries", b: "Lux", med: "TV", m: z(3), py: 0 }], "spend").sub).toBe("Jul'26 · 1 of 12 months of FY 2026-27");
  });

  it("shows a dash for the share of last FY when last FY is 0", () => {
    expect(card([{ biz: "Toiletries", b: "Lux", med: "TV", m: z(3), py: 0 }], "lastfy")).toEqual({ id: "lastfy", label: "FY 2025-26 full year", value: "0.00", unit: "BDT Mn", raw: 0, sub: "–" });
  });

  it("shows a dash for every share when the total is 0", () => {
    // Food & Beverage has no rows: its total is 0.
    expect(card(ROWS, "tv", { business: OTHERS })).toEqual({ id: "tv", label: "TV share of spend", value: "–", unit: null, raw: 0, sub: "Digital – · Print – · OOH –" });
  });

  it("follows the chosen business, months still counted over the whole file as 3.2 does", () => {
    const f = fyOf(ROWS, { business: HYGIENE });
    expect(f.cards.map((c) => [c.id, c.value, c.unit, c.sub])).toEqual([
      ["spend", "1.70", "BDT Mn", "Jul'26 to Oct'26 · 4 of 12 months of FY 2026-27"],
      ["month", "0.70", "BDT Mn", "Latest month"],
      ["lastfy", "5.00", "BDT Mn", "34% spent so far"],
      ["tv", "41%", null, "Digital 0% · Print 0% · OOH 59%"],
    ]);
  });

  it("keeps the figures the 3.2 cards and Grand total show", () => {
    const f = fyOf(ROWS);
    expect(f.spendToDate).toBe(15.5);
    expect(f.media).toEqual({ TV: 9, Digital: 1.5, Print: 4, OOH: 1 });
  });
});

// ---- Monthly chart -------------------------------------------------------------------------------------------------

describe("homeView monthly chart", () => {
  it("has one column per reported month, media in the order TV, Digital, Print, OOH, with the month total", () => {
    const m = fyOf(ROWS).monthly;
    expect(m.map((x) => x.label)).toEqual(["Jul'26", "Aug'26", "Sep'26", "Oct'26"]);
    expect(m.map((x) => x.total)).toEqual([5.5, 3, 3, 4]);
    expect(Object.keys(m[0].values)).toEqual(["TV", "Digital", "Print", "OOH"]);
    expect(m[0].values).toEqual({ TV: 1, Digital: 0.5, Print: 4, OOH: 0 });
    expect(m[3].values).toEqual({ TV: 3.5, Digital: 0.5, Print: 0, OOH: 0 });
  });
  it("draws no month when none is reported", () => {
    expect(fyOf([{ biz: "Toiletries", b: "Lux", med: "TV", m: z(), py: 1 }]).monthly).toEqual([]);
  });
  it("follows the chosen business, months still counted over the whole file", () => {
    const m = fyOf(ROWS, { business: HYGIENE }).monthly;
    expect(m.map((x) => x.label)).toEqual(["Jul'26", "Aug'26", "Sep'26", "Oct'26"]);
    expect(m.map((x) => x.total)).toEqual([0, 1, 0, 0.7]);
    expect(m.map((x) => x.values)).toEqual([
      { TV: 0, Digital: 0, Print: 0, OOH: 0 },
      { TV: 0, Digital: 0, Print: 0, OOH: 1 },
      { TV: 0, Digital: 0, Print: 0, OOH: 0 },
      { TV: 0.7, Digital: 0, Print: 0, OOH: 0 },
    ]);
  });
});

// ---- A medium outside TV, Digital, Print, OOH (3.2 shows it as an "Other" card) -----------------------------------

describe("homeView Other medium", () => {
  const CINEMA: FyRow[] = [...ROWS, { biz: "Toiletries", b: "Lux", med: "Cinema", m: z(0.5, 0, 0, 1), py: 0 }];
  const total = (v: Record<string, number>) => Object.values(v).reduce((a, b) => a + b, 0);

  it("draws it as an Other segment after OOH, so each column adds up to its total", () => {
    const f = fyOf(CINEMA);
    expect(f.shownMedia).toEqual(["TV", "Digital", "Print", "OOH", "Other"]);
    expect(Object.keys(f.monthly[0].values)).toEqual(["TV", "Digital", "Print", "OOH", "Other"]);
    expect(f.monthly.map((x) => x.values.Other)).toEqual([0.5, 0, 0, 1]);
    expect(f.monthly.map((x) => x.total)).toEqual([6, 3, 3, 5]);
    for (const x of f.monthly) expect(total(x.values)).toBeCloseTo(x.total, 6);
  });

  it("adds an Other brand column, so each brand's cells add up to its FY to date", () => {
    const b = fyOf(CINEMA).brands;
    expect(b.map((r) => [r.brand, r.Other, r.fytd])).toEqual([["Savlon Handwash", "–", "9.80"], ["Lux", "1.50", "5.50"], ["Angel", "–", "1.70"]]);
    expect(b[1]).toMatchObject({ TV: "–", Digital: "–", Print: "4.00", OOH: "–", Other: "1.50", fytd: "5.50" });
  });

  it("leaves Other out of the legend and the table when no row in view has it", () => {
    const f = fyOf(ROWS);
    expect(f.shownMedia).toEqual(["TV", "Digital", "Print", "OOH"]);
    expect(f.brands.every((r) => !("Other" in r))).toBe(true);
    const h = fyOf(CINEMA, { business: HYGIENE });
    expect(h.shownMedia).toEqual(["TV", "Digital", "Print", "OOH"]);
    expect(Object.keys(h.monthly[0].values)).toEqual(["TV", "Digital", "Print", "OOH"]);
    expect(h.brands.every((r) => !("Other" in r))).toBe(true);
  });
});

// ---- A set of businesses (a person limited to some) ----------------------------------------------------------------

describe("homeView: a set of businesses", () => {
  const MINE = { slugs: ["hygiene"], name: "Your businesses" };
  it("names the set in the subline", () => {
    expect(home({ business: MINE }).subline).toBe("ACI Consumer Brands · Your businesses · FY 2026-27, Jul'26 to Oct'26 reported · BDT Mn unless noted");
  });
  it("FY figures, brands, ATL and Digital follow the set only", () => {
    const f = fyOf(ROWS, { business: MINE });
    expect(f.spendToDate).toBe(1.7);
    expect(f.brands.map((b) => [b.brand, b.business])).toEqual([["Angel", "Hygiene"]]);
    expect(home({ business: MINE }).atl.title).toBe("ATL snapshot · Freedom, Oct'26");
    expect(home({ business: MINE, rate: 123 }).digital.title).toBe("Digital snapshot · Hygiene, Jul'26");
  });
  it("a row whose business is not on the list is hidden; several businesses chart by business", () => {
    const rows: FyRow[] = [...ROWS, { biz: "Foods", b: "Mustard", med: "TV", m: z(9), py: 0 }];
    const both = fyOf(rows, { business: { slugs: ["toiletries", "hygiene"], name: "Your businesses" } });
    expect(both.spendToDate).toBe(15.5);
    expect(both.bars).toEqual({ title: "Spend by business", sub: "FY to date, BDT Mn", items: [{ name: "Toiletries", value: 13.8 }, { name: "Hygiene", value: 1.7 }] });
    expect(fyOf(rows).spendToDate).toBe(24.5); // All still counts it
  });
  it("a set with no ATL category or Digital file names the set", () => {
    const none = home({ business: { slugs: ["nowhere"], name: "Your businesses" } });
    expect(none.atl.message).toBe("No ATL category for Your businesses.");
    expect(none.digital.message).toBe("No digital file for Your businesses.");
  });
});

// ---- Bars ----------------------------------------------------------------------------------------------------------

describe("homeView bars", () => {
  it("shows spend by business under All, biggest first", () => {
    expect(fyOf(ROWS).bars).toEqual({ title: "Spend by business", sub: "FY to date, BDT Mn", items: [{ name: "Toiletries", value: 13.8 }, { name: "Hygiene", value: 1.7 }] });
  });
  it("shows the top brands under one business", () => {
    expect(fyOf(ROWS, { business: TOILETRIES }).bars).toEqual({ title: "Top brands", sub: "FY to date, BDT Mn", items: [{ name: "Savlon Handwash", value: 9.8 }, { name: "Lux", value: 4 }] });
  });
  it("keeps only the top 8 brands, and none without spend this year", () => {
    const rows: FyRow[] = Array.from({ length: 10 }, (_, i) => ({ biz: "Toiletries", b: `Brand ${i + 1}`, med: "TV", m: z(i + 1), py: 0 }));
    rows.push({ biz: "Toiletries", b: "Last year only", med: "TV", m: z(), py: 50 });
    const items = fyOf(rows, { business: TOILETRIES }).bars.items;
    expect(items.map((b) => b.name)).toEqual(["Brand 10", "Brand 9", "Brand 8", "Brand 7", "Brand 6", "Brand 5", "Brand 4", "Brand 3"]);
  });
});

// ---- Brand table ---------------------------------------------------------------------------------------------------

describe("homeView brand table", () => {
  it("lists brands by FY to date, zero cells as a dash, a new tag without a last-year figure", () => {
    expect(fyOf(ROWS).brands).toEqual([
      { brand: "Savlon Handwash", business: "Toiletries", TV: "8.30", Digital: "1.50", Print: "–", OOH: "–", fytd: "9.80", py: "10.00", pct: "98%", isNew: false, raw: { media: { TV: 8.3, Digital: 1.5, Print: 0, OOH: 0 }, fytd: 9.8, py: 10, pct: 0.98 } },
      { brand: "Lux", business: "Toiletries", TV: "–", Digital: "–", Print: "4.00", OOH: "–", fytd: "4.00", py: "–", pct: null, isNew: true, raw: { media: { TV: 0, Digital: 0, Print: 4, OOH: 0 }, fytd: 4, py: 0, pct: null } },
      { brand: "Angel", business: "Hygiene", TV: "0.70", Digital: "–", Print: "–", OOH: "1.00", fytd: "1.70", py: "5.00", pct: "34%", isNew: false, raw: { media: { TV: 0.7, Digital: 0, Print: 0, OOH: 1 }, fytd: 1.7, py: 5, pct: 0.34 } },
    ]);
  });
  it("keeps a brand with only a last-year figure, and follows the business", () => {
    const rows: FyRow[] = [...ROWS, { biz: "Hygiene", b: "Old", med: "TV", m: z(), py: 4 }];
    expect(fyOf(rows, { business: HYGIENE }).brands.map((b) => [b.brand, b.fytd, b.pct])).toEqual([["Angel", "1.70", "34%"], ["Old", "–", "0%"]]);
  });
});

// ---- ATL snapshot --------------------------------------------------------------------------------------------------

describe("homeView ATL snapshot", () => {
  it("shows the first category in the 2.1 order, in its latest month with data", () => {
    // Toiletries before Hygiene (the business list), then file 2 before file 10.
    expect(home().atl).toEqual({
      title: "ATL snapshot · Savlon Soap, Oct'26",
      sub: "Soap category, TG Female 25+",
      figures: [
        { label: "GRP", value: "120", raw: 120 },
        { label: "SOV", value: "30.0%", sub: "rank 2 of 3", raw: 0.3 },
        { label: "1+ reach", value: "50%", raw: 0.5 },
        { label: "CPRP", value: "20,000", raw: 20000 },
      ],
      message: null,
      hasData: true,
    });
  });
  it("follows the chosen business, and says when our brand is not on air in that month", () => {
    expect(home({ business: HYGIENE }).atl).toEqual({ title: "ATL snapshot · Freedom, Oct'26", sub: "TG Female 15-35", figures: null, message: "No Freedom activity this month.", hasData: true });
  });
  it("shows a dash for zero reach and CPRP, as 2.1 does", () => {
    const v = home({ business: TOILETRIES, atl: [{ slug: "septex", data: SEPTEX, fileName: "10._x.xlsx" }] }).atl;
    expect(v.title).toBe("ATL snapshot · Septex Bar, Nov'26");
    expect(v.sub).toBe("");
    expect(v.figures).toEqual([
      { label: "GRP", value: "10", raw: 10 },
      { label: "SOV", value: "100.0%", sub: "rank 1 of 1", raw: 1 },
      { label: "1+ reach", value: "–", raw: 0 },
      { label: "CPRP", value: "10,000", raw: 10000 },
    ]);
  });
  it("names the category alone, and says No activity yet, when the category has no month on air", () => {
    const quiet = cat("Freedom", ["Freedom"], { "2026-10": [row("Freedom"), row("Whisper")] });
    expect(home({ business: HYGIENE, atl: [{ slug: "freedom", data: quiet, fileName: "1._Freedom.xlsx" }] }).atl)
      .toEqual({ title: "ATL snapshot · Freedom", sub: "", figures: null, message: "No Freedom activity yet.", hasData: true });
  });
  it("says No ATL data yet without files", () => {
    const none = { title: "ATL snapshot", sub: "", figures: null, message: "No ATL data yet.", hasData: false };
    expect(home({ atl: [] }).atl).toEqual(none);
    expect(home({ atl: [], business: OTHERS }).atl).toEqual(none);
  });
  it("names the business when it has no ATL category", () => {
    expect(home({ business: OTHERS }).atl).toEqual({ title: "ATL snapshot", sub: "", figures: null, message: "No ATL category for Food & Beverage.", hasData: false });
  });
});

// ---- Digital snapshot ----------------------------------------------------------------------------------------------

describe("homeView digital snapshot", () => {
  it("shows the latest month in the data for the businesses in view, spend in BDT Mn at the rate", () => {
    // Sep'26 is the latest month: one TikTok ad, $3,000 at BDT 110 = 0.33 BDT Mn.
    expect(home().digital).toEqual({
      title: "Digital snapshot · Toiletries and Hygiene, Sep'26",
      sub: "Meta, YouTube, TikTok · spend in BDT Mn (at BDT 110 per USD)",
      figures: [
        { label: "Spend", value: "0.33", unit: "BDT Mn", raw: 0.33 },
        { label: "Impressions", value: "9.0K", raw: 9000 },
        { label: "Views", value: "4.5K", raw: 4500 },
        { label: "Ads live", value: "1", raw: 1 },
      ],
      message: null,
      hasData: true,
    });
  });
  it("follows the chosen business", () => {
    const v = home({ business: HYGIENE, rate: 123 }).digital;
    expect(v.title).toBe("Digital snapshot · Hygiene, Jul'26");
    // $20,000 at BDT 123 = 2.46 BDT Mn.
    expect(v.figures).toEqual([
      { label: "Spend", value: "2.46", unit: "BDT Mn", raw: 2.46 },
      { label: "Impressions", value: "2.0K", raw: 2000 },
      { label: "Views", value: "500", raw: 500 },
      { label: "Ads live", value: "1", raw: 1 },
    ]);
  });
  it("counts ads live as that month's ad rows with spend above 0", () => {
    const d = data([
      ad("Meta", "Toiletries", { b: "SkinZen", m: "2026-10", imp: 1000, spend: 500 }),
      ad("Meta", "Toiletries", { b: "SkinZen", m: "2026-10", imp: 1000, spend: 0 }),
      ad("YouTube", "Toiletries", { b: "SkinZen", m: "2026-10", imp: 1000 }),
      ad("TikTok", "Toiletries", { b: "SkinZen", m: "2026-10", imp: 1000, spend: 250 }),
      ad("TikTok", "Toiletries", { b: "SkinZen", m: "2026-09", imp: 1000, spend: 250 }),
    ]);
    const v = home({ digital: [{ slug: "toiletries", name: "Toiletries", data: d }] }).digital;
    expect(v.figures!.find((f) => f.label === "Ads live")!.value).toBe("2");
    expect(v.figures!.find((f) => f.label === "Impressions")!.value).toBe("4.0K");
  });
  it("keeps up to 2 decimals of the rate, and uses the default rate when the rate is not a positive number", () => {
    expect(home({ rate: 110.5 }).digital.sub).toBe("Meta, YouTube, TikTok · spend in BDT Mn (at BDT 110.5 per USD)");
    const v = home({ rate: Number.NaN }).digital;
    expect(v.sub).toBe("Meta, YouTube, TikTok · spend in BDT Mn (at BDT 123 per USD)");
    expect(v.figures![0]).toMatchObject({ value: "0.37", unit: "BDT Mn" }); // 3,000 × 123 = 369,000
  });
  it("says No digital data yet without files", () => {
    const none = { title: "Digital snapshot", sub: "", figures: null, message: "No digital data yet.", hasData: false };
    expect(home({ digital: [] }).digital).toEqual(none);
    expect(home({ digital: [], business: OTHERS }).digital).toEqual(none);
  });
  it("names the business when it has no Digital file", () => {
    expect(home({ business: OTHERS }).digital).toEqual({ title: "Digital snapshot", sub: "", figures: null, message: "No digital file for Food & Beverage.", hasData: false });
  });
  it("says no file is for the businesses shown when files exist but none maps to a business, as 2.2 does", () => {
    const none = { title: "Digital snapshot", sub: "", figures: null, message: "No digital file for the businesses shown.", hasData: false };
    expect(home({ digital: [], digitalFiles: 2 }).digital).toEqual(none);
    expect(home({ digital: [], digitalFiles: 2, business: HYGIENE }).digital).toEqual(none);
  });
});

// ---- Snapshots without FY data -------------------------------------------------------------------------------------

describe("snapshot hasData", () => {
  it("is true when the snapshot's data is in view, false for a bare no-data card", () => {
    const v = home();
    expect([v.atl.hasData, v.digital.hasData]).toEqual([true, true]);
    expect(home({ business: HYGIENE }).atl.hasData).toBe(true); // not on air this month: data still exists
    const none = home({ atl: [], digital: [] });
    expect([none.atl.hasData, none.digital.hasData]).toEqual([false, false]);
    const other = home({ business: OTHERS });
    expect([other.atl.hasData, other.digital.hasData]).toEqual([false, false]);
  });
});

// ---- His real FY file ----------------------------------------------------------------------------------------------

const FY_FILE = "CB_media_Spent_Report_2026-27_V4_-_Oct_26_Updated_27.10.26.xlsx";
describe.skipIf(!hasClientFiles)("homeView with his real FY file", () => {
  it("Spend to date and each medium equal his cells", () => {
    const wb = openWorkbook(new Uint8Array(clientFile(FY_FILE)));
    const rows = readFy(wb).data;
    const f = homeView({ fy: { rows, fyStart: 2026 }, atl: [], digital: [], catalog: { businesses: [], atl: [], businessOf: () => null, brandOf: () => null }, business: null, rate: 123 }).fy!;
    const sheet = wb.sheet(wb.sheets.findIndex((s) => /final report/i.test(s.name) && s.visible))!;
    const a = (r: number) => String(sheet.v(r, 1) ?? "").trim();
    const num = (r: number, c: number) => { const x = sheet.v(r, c); return typeof x === "number" ? x : 0; };

    // His Grand Total row, column 15 "Total 2026-27".
    let gt = 0;
    for (let r = 1; r <= sheet.maxRow && !gt; r++) if (/^grand total$/i.test(a(r))) gt = r;
    expect(gt).toBeGreaterThan(0);
    expect(`${f.cards[0].value} ${f.cards[0].unit}`).toBe(formatMn(num(gt, 15)));
    // 3.2 keeps 6 decimals per month cell, so the unrounded figure is within 0.0001 of his cell.
    expect(f.spendToDate).toBeCloseTo(num(gt, 15), 4);

    // Each medium: his "Total 2026-27" cells of that medium's rows (column 2, "Press" is Print), above the Grand Total.
    const hisMedia: Record<string, number> = { TV: 0, Digital: 0, Print: 0, OOH: 0 };
    for (let r = 1; r < gt; r++) {
      const med = String(sheet.v(r, 2) ?? "").trim().replace(/^Press$/, "Print");
      if (med in hisMedia) hisMedia[med] += num(r, 15);
    }
    for (const m of ["TV", "Digital", "Print", "OOH"] as const) expect(formatMn(f.media[m]), m).toBe(formatMn(hisMedia[m]));

    // His Business x Media summary "Total" row: TV, Digital and OOH agree. Its Press cell does not equal his own Press
    // rows (the fy-spend test records this); Home follows the rows, as 3.2 does.
    let head = 0;
    for (let r = gt; r <= sheet.maxRow && !head; r++) if (/^business$/i.test(a(r)) && String(sheet.v(r, 2) ?? "").trim() === "TV") head = r;
    expect(head).toBeGreaterThan(0);
    let tot = 0;
    for (let r = head + 1; r <= sheet.maxRow && !tot; r++) if (/^total$/i.test(a(r))) tot = r;
    expect(tot).toBeGreaterThan(0);
    expect(formatMn(f.media.TV)).toBe(formatMn(num(tot, 2)));
    expect(formatMn(f.media.Digital)).toBe(formatMn(num(tot, 3)));
    expect(formatMn(f.media.OOH)).toBe(formatMn(num(tot, 5)));
    const summaryPress = num(tot, 4);
    expect(summaryPress).toBeGreaterThan(0);
    expect(formatMn(f.media.Print)).not.toBe(formatMn(summaryPress));
    expect(formatMn(f.media.Print)).toBe(formatMn(hisMedia.Print));
  });
});
