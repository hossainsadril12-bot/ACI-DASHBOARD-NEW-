import { describe, expect, it } from "vitest";
import { ATL_CATEGORIES, atlBrands, readAtl, readAtlTitle, type AtlCategory, type AtlRow } from "@/lib/ingest/readers/atl";
import { businessOfBrand, fullB } from "@/lib/ingest/brands";
import { xstr } from "@/lib/ingest/cells";
import type { ReaderContext } from "@/lib/ingest/read-result";
import { suggestAtlCategory, suggestOwnBrands } from "@/lib/ingest/suggestions";
import { clientFiles, hasClientFiles } from "@/lib/ingest/test-workbooks";
import { openWorkbook, type Workbook } from "@/lib/ingest/workbook";
import { normName } from "@/lib/names-normal";
import { formatMn } from "./fy-spend";
import {
  acdNum, acdText, atlHref, atlSubtitle, atlView, bdtText, cardNotes, grpChartSub, grpEmptyText, grpText as grpLabel, mnNum, noDataText, notOnAirText, parseAtlParams,
  pctText as sovText, rankingTitle, sovLineText, sovPlot, wholePct, type AtlParams, type AtlSource,
} from "./atl";

// ---- Synthetic data ------------------------------------------------------------------------------------------------

const row = (b: string, o: Partial<AtlRow> = {}): AtlRow => ({ b, grp: 0, acd: 0, ngrp: 0, sp: 0, sov: 0, soe: 0, reach: 0, spots: 0, cprp: 0, ...o });
const cat = (name: string, own: string[], brands: string[], months: Record<string, AtlRow[]>, top: Partial<AtlCategory> = {}): AtlCategory =>
  ({ name, biz: "", title: name, category: "", tg: "", pop: 0, own, brands, months, ...top });

const SOAP = cat("Savlon Soap", ["Savlon Soap"], ["Lux", "Septex", "Savlon Soap", "Dove"], {
  "2026-08": [row("Lux", { grp: 50, ngrp: 50, sp: 1_000_000, sov: 1, soe: 1 })],
  "2026-09": [
    row("Lux", { grp: 40, ngrp: 40, sp: 1_000_000, sov: 0.4, soe: 0.5 }),
    row("Savlon Soap", { grp: 60, ngrp: 60, sp: 1_000_000, sov: 0.6, soe: 0.5, acd: 15, reach: 0.4, spots: 30, cprp: 16667 }),
  ],
  "2026-10": [
    row("Lux", { grp: 200, ngrp: 200, sp: 6_000_000, sov: 0.5, soe: 0.6, acd: 20, reach: 0.7, spots: 100, cprp: 30000 }),
    row("Septex", { grp: 100, ngrp: 100, sp: 2_000_000, sov: 0.25, soe: 0.2, acd: 10, reach: 0.3, spots: 40, cprp: 20000 }),
    row("Savlon Soap", { grp: 100, ngrp: 100, sp: 2_000_000, sov: 0.25, soe: 0.2, acd: 10, reach: 0.5, spots: 50, cprp: 20000 }),
  ],
}, { category: "Soap", tg: "Female 25+", pop: 60_498_000 });
const SEPTEX = cat("Septex Bar", ["Septex Bar"], ["Septex Bar"], { "2026-09": [row("Septex Bar", { grp: 10, ngrp: 10, sp: 100_000, sov: 1, soe: 1 })] });
const SPICE = cat("ACI Pure Spices", ["Pure Masala", "Pure Halim"], ["Pure Masala", "Radhuni", "Pure Halim"], {
  "2026-10": [
    row("Pure Masala", { grp: 30, ngrp: 50, sp: 300_000, sov: 0.25, soe: 0.3, acd: 20, reach: 0.4, spots: 10, cprp: 10000 }),
    row("Radhuni", { grp: 50, ngrp: 120, sp: 500_000, sov: 0.6, soe: 0.5 }),
    row("Pure Halim", { grp: 10, ngrp: 30, sp: 200_000, sov: 0.15, soe: 0.2, acd: 10, reach: 0.6, spots: 5, cprp: 20000 }),
  ],
});
const FREEDOM = cat("Freedom", ["Freedom"], ["Freedom"], { "2026-10": [row("Freedom", { grp: 5, ngrp: 5, sp: 100_000, sov: 1, soe: 1 })] });
const one = (b: string) => cat(b, [b], [b], { "2026-10": [row(b, { grp: 1, ngrp: 1, sp: 1, sov: 1, soe: 1 })] });

const BUSINESSES = [{ slug: "toiletries", name: "Toiletries" }, { slug: "hygiene", name: "Hygiene" }, { slug: "others", name: "Others" }];
const ACI = new Set(["septex", "septex bar"]);
const entry = (slug: string, name: string, businessSlug: string, ownBrands: string[], hidden = false) => ({ slug, name, businessSlug, ownBrands, hidden });
const CATALOG = {
  // the catalog lists categories A to Z by name, never in page order
  atl: [
    entry("spice", "ACI Pure Spices", "others", ["Pure Masala", "Pure Halim"]),
    entry("alpha", "Alpha", "toiletries", ["Alpha"]),
    entry("freedom", "Freedom", "hygiene", []), // empty: falls back to the data's own
    entry("ghost", "Ghost", "toiletries", ["Ghost"], true),
    entry("soap", "Savlon Soap", "toiletries", ["Savlon Soap"]),
    entry("septex", "Septex Bar", "toiletries", ["Septex Bar"]),
    entry("zeta", "Zeta", "toiletries", ["Zeta"]),
  ],
  businesses: BUSINESSES,
  brandOf: (name: string) => (ACI.has(normName(name)) ? { name } : null),
};
const SOURCES: AtlSource[] = [
  { slug: "spice", data: SPICE, fileName: "13._2026_Dash_Board_-_Spices_-_Oct26.xlsx" },
  { slug: "zeta", data: one("Zeta"), fileName: "Zeta TV.xlsx" },
  { slug: "septex", data: SEPTEX, fileName: " 10._2026_Dash_Board_-_Septex.xlsx" },
  { slug: "ghost", data: one("Ghost"), fileName: "0._Ghost.xlsx" },
  { slug: "freedom", data: FREEDOM, fileName: "1._Freedom.xlsx" },
  { slug: "alpha", data: one("Alpha"), fileName: null },
  { slug: "soap", data: SOAP, fileName: "2._2026_Dash_Board_-_Savlon_Soap.xlsx" },
  { slug: "orphan", data: one("Orphan"), fileName: "3._Orphan.xlsx" }, // no catalog entry
];
const P = (p: Partial<AtlParams> = {}): AtlParams => ({ month: null, cat: null, cmonth: null, focus: null, from: null, ...p });
const view = (p: Partial<AtlParams> = {}, more: Partial<Parameters<typeof atlView>[0]> = {}) =>
  atlView({ sources: SOURCES, catalog: CATALOG, business: null, params: P(p), ...more });
const detail = (p: Partial<AtlParams> = {}) => view(p).detail!;

// ---- parseAtlParams ------------------------------------------------------------------------------------------------

describe("parseAtlParams", () => {
  it("keeps well-shaped strings", () => {
    expect(parseAtlParams({ month: "2026-10", cat: "savlon-soap-2", cmonth: "2026-09", focus: " Lux  Soap " })).toEqual({ month: "2026-10", cat: "savlon-soap-2", cmonth: "2026-09", focus: "Lux Soap", from: null });
    expect(parseAtlParams({ from: "soap" }).from).toBe("soap");
    expect(parseAtlParams({ from: "../soap" }).from).toBeNull();
    expect(parseAtlParams({ from: ["soap"] }).from).toBeNull();
  });
  it("drops anything else: arrays, bad months, slug characters, empty or over-long focus", () => {
    expect(parseAtlParams({})).toEqual(P());
    expect(parseAtlParams({ month: ["2026-10"], cat: ["soap"], cmonth: undefined, focus: ["Lux"] })).toEqual(P());
    expect(parseAtlParams({ month: "2026-13", cat: "Soap", cmonth: "26-10", focus: "   " })).toEqual(P());
    expect(parseAtlParams({ cat: "../soap" }).cat).toBeNull();
    expect(parseAtlParams({ cat: "a".repeat(61) }).cat).toBeNull();
    expect(parseAtlParams({ cat: "a".repeat(60) }).cat).toBe("a".repeat(60));
    expect(parseAtlParams({ focus: "x".repeat(121) }).focus).toBeNull();
    expect(parseAtlParams({ focus: "x".repeat(120) }).focus).toBe("x".repeat(120));
  });
});

// ---- Order, hidden, Business filter, empty -------------------------------------------------------------------------

describe("atlView: categories", () => {
  it("orders by business, then file number (numeric, not text), then unnumbered A to Z; hidden and unlisted are left out", () => {
    const v = view();
    expect(v.overview.rows.map((r) => r.slug)).toEqual(["soap", "septex", "alpha", "zeta", "freedom", "spice"]);
    expect(v.categoryCount).toBe(6);
    expect(v.empty).toBeNull();
    expect(v.overview.rows.map((r) => [r.name, r.business])).toEqual([
      ["Savlon Soap", "Toiletries"], ["Septex Bar", "Toiletries"], ["Alpha", "Toiletries"], ["Zeta", "Toiletries"], ["Freedom", "Hygiene"], ["ACI Pure Spices", "Others"],
    ]);
    expect(v.detail!.categories).toEqual([
      { business: "Toiletries", items: [{ slug: "soap", name: "Savlon Soap" }, { slug: "septex", name: "Septex Bar" }, { slug: "alpha", name: "Alpha" }, { slug: "zeta", name: "Zeta" }] },
      { business: "Hygiene", items: [{ slug: "freedom", name: "Freedom" }] },
      { business: "Others", items: [{ slug: "spice", name: "ACI Pure Spices" }] },
    ]);
  });
  it("the Business filter keeps that business's categories only", () => {
    const v = view({ cat: "soap" }, { business: { slug: "hygiene", name: "Hygiene" } });
    expect(v.overview.rows.map((r) => r.slug)).toEqual(["freedom"]);
    expect(v.categoryCount).toBe(1);
    expect(v.detail!.slug).toBe("freedom"); // soap is not shown, so the first shown
    expect(v.detail!.categories).toEqual([{ business: "Hygiene", items: [{ slug: "freedom", name: "Freedom" }] }]);
  });
  it("empty: no-data without sources (or only hidden ones), no-business when the filter leaves none", () => {
    for (const sources of [[], SOURCES.filter((s) => s.slug === "ghost" || s.slug === "orphan")]) {
      const v = view({}, { sources });
      expect(v.empty).toBe("no-data");
      expect(v.categoryCount).toBe(0);
      expect(v.overview.rows).toEqual([]);
      expect(v.overview.months).toEqual([]);
      expect(v.detail).toBeNull();
    }
    const v = view({}, { business: { slug: "salt", name: "Salt" } });
    expect(v.empty).toBe("no-business");
    expect(v.categoryCount).toBe(0);
    expect(v.detail).toBeNull();
  });
});

describe("atlView: a set of businesses (a person limited to some)", () => {
  const MINE = { slugs: ["hygiene", "others"], name: "Your businesses" };
  it("keeps only the set's categories, in page order", () => {
    const v = view({ cat: "soap" }, { business: MINE });
    expect(v.overview.rows.map((r) => r.slug)).toEqual(["freedom", "spice"]);
    expect(v.detail!.slug).toBe("freedom");
    expect(view({}, { business: { slugs: ["hygiene"], name: "Your businesses" } }).overview.rows.map((r) => r.slug)).toEqual(["freedom"]);
  });
  it("a category whose business is unknown is hidden under a set, shown under All", () => {
    const catalog = { ...CATALOG, atl: [...CATALOG.atl, entry("stray", "Stray", "", ["Stray"])] };
    const sources = [...SOURCES, { slug: "stray", data: one("Stray"), fileName: null }];
    expect(view({}, { catalog, sources, business: MINE }).overview.rows.map((r) => r.slug)).toEqual(["freedom", "spice"]);
    expect(view({}, { catalog, sources }).overview.rows.map((r) => r.slug)).toContain("stray");
  });
  it("a set with none of the categories' businesses: no-business", () => {
    expect(view({}, { business: { slugs: ["salt"], name: "Your businesses" } }).empty).toBe("no-business");
  });
});

// ---- Overview ------------------------------------------------------------------------------------------------------

describe("atlView: overview", () => {
  const rowOf = (v: ReturnType<typeof view>, slug: string) => v.overview.rows.find((r) => r.slug === slug)!;

  it("months are every month of the shown categories, newest first; default the latest; unknown falls back", () => {
    const v = view();
    expect(v.overview.months).toEqual([{ key: "2026-10", label: "Oct'26" }, { key: "2026-09", label: "Sep'26" }, { key: "2026-08", label: "Aug'26" }]);
    expect([v.overview.month, v.overview.monthLabel]).toEqual(["2026-10", "Oct'26"]);
    expect(view({ month: "2026-08" }).overview.month).toBe("2026-08");
    expect(view({ month: "2027-01" }).overview.month).toBe("2026-10");
    // Hygiene alone has only Oct'26
    expect(view({ month: "2026-08" }, { business: { slug: "hygiene", name: "Hygiene" } }).overview.months.map((m) => m.key)).toEqual(["2026-10"]);
  });
  it("on air: our line, rank with ties broken by sheet order, leader, on air count, category spend", () => {
    const r = rowOf(view(), "soap");
    expect(r.state).toBe("on-air");
    expect(r.own).toEqual({ name: "Savlon Soap", grp: 100, ngrp: 100, acd: 10, sp: 2_000_000, sov: 0.25, soe: 0.2, reach: 0.5, spots: 50, cprp: 20000 });
    expect(r.rank).toBe(3); // Septex ties at 25% but sits above us in his sheet
    expect(r.onAir).toBe(3);
    expect(r.leader).toEqual({ name: "Lux", sov: 0.5, ours: false });
    expect(r.categorySp).toBe(10_000_000);
    expect(r.latestLabel).toBe("Oct'26");
  });
  it("the leader is ours when our row has the highest SOV", () => {
    const r = rowOf(view({ month: "2026-09" }), "soap");
    expect(r.rank).toBe(1);
    expect(r.leader).toEqual({ name: "Savlon Soap", sov: 0.6, ours: true });
  });
  it("not on air: rows that month, none of ours", () => {
    const r = rowOf(view({ month: "2026-08" }), "soap");
    expect(r).toMatchObject({ state: "not-on-air", own: null, rank: null, onAir: 1, leader: { name: "Lux", sov: 1, ours: false }, categorySp: 1_000_000 });
  });
  it("no data that month: latest month named, nothing else", () => {
    const r = rowOf(view(), "septex");
    expect(r).toMatchObject({ state: "no-data", latestLabel: "Sep'26", own: null, rank: null, onAir: 0, leader: null, categorySp: 0 });
  });
  it("own brands fall back to the data's own when the catalog has none", () => {
    expect(rowOf(view(), "freedom")).toMatchObject({ state: "on-air", rank: 1, own: { name: "Freedom", grp: 5 }, leader: { ours: true } });
  });
  it("several own rows combine: sums, largest reach, GRP-weighted ACD, CPRP from spend and NGRP, '(all variants)'", () => {
    const r = rowOf(view(), "spice");
    expect(r.own!.name).toBe("ACI Pure Spices (all variants)");
    expect(r.own!.grp).toBeCloseTo(40, 9);
    expect(r.own!.ngrp).toBeCloseTo(80, 9);
    expect(r.own!.sp).toBe(500_000);
    expect(r.own!.sov).toBeCloseTo(0.4, 9);
    expect(r.own!.soe).toBeCloseTo(0.5, 9);
    expect(r.own!.spots).toBe(15);
    expect(r.own!.reach).toBe(0.6);
    expect(r.own!.acd).toBeCloseTo(17.5, 9); // (20 × 30 + 10 × 10) / 40
    expect(r.own!.cprp).toBeCloseTo(6250, 9); // 500,000 / 80 NGRP, his own CPRP definition (spend ÷ NGRP)
    expect(r.rank).toBe(2);
    expect(r.onAir).toBe(2); // Radhuni and our combined line: our two variants count as one entry, so "#2 of 2"
    expect(r.leader).toEqual({ name: "Radhuni", sov: 0.6, ours: false });
  });
  it("a single own row keeps his CPRP cell", () => {
    // Pure Masala alone: his cell 10,000, while spend ÷ NGRP would be 6,000
    expect(detail({ cat: "spice", focus: "Pure Masala" }).cards!.cprp).toBe(10000);
  });
  it("a single own row with his CPRP cell empty but spend and NGRP on air uses spend ÷ NGRP, his own definition", () => {
    // Spice-like: two variants on air in Sep'26 (combined, spend ÷ NGRP); in Oct'26 only Pure Masala, his CPRP cell blank
    const spice = cat("ACI Pure Spices", ["Pure Masala", "Pure Halim"], ["Pure Masala", "Radhuni", "Pure Halim"], {
      "2026-09": [
        row("Pure Masala", { grp: 30, ngrp: 50, sp: 300_000, sov: 0.5, cprp: 6000 }),
        row("Pure Halim", { grp: 10, ngrp: 30, sp: 100_000, sov: 0.5, cprp: 3333 }),
      ],
      "2026-10": [
        row("Pure Masala", { grp: 30, ngrp: 40, sp: 300_000, sov: 0.4, cprp: 0 }),
        row("Radhuni", { grp: 50, ngrp: 60, sp: 500_000, sov: 0.6, cprp: 8333 }),
        row("Pure Halim", { grp: 0, ngrp: 0, sp: 0 }),
      ],
    });
    const mk = (p: Partial<AtlParams>) => atlView({ sources: [{ slug: "spice", data: spice, fileName: null }], catalog: CATALOG, business: null, params: P(p) });
    expect(mk({ month: "2026-09" }).overview.rows[0].own!.cprp).toBe(5000); // 400,000 ÷ 80
    expect(mk({}).overview.rows[0].own!.cprp).toBe(7500); // 300,000 ÷ 40, not 0
    expect(mk({}).detail!.cards!.cprp).toBe(7500);
    // the competitive set's row for the same brand agrees with the card
    expect(mk({}).detail!.set.map((s) => [s.name, s.cprp])).toEqual([["Radhuni", 8333], ["Pure Masala", 7500]]);
    // spend without NGRP, or NGRP without spend, stays 0 (shown "–")
    const thin = (o: Partial<AtlRow>) => atlView({
      sources: [{ slug: "freedom", data: cat("Freedom", ["Freedom"], ["Freedom"], { "2026-10": [row("Freedom", { grp: 5, sov: 1, ...o })] }), fileName: null }],
      catalog: CATALOG, business: null, params: P(),
    }).overview.rows[0].own!.cprp;
    expect(thin({ sp: 100_000, ngrp: 0 })).toBe(0);
    expect(thin({ sp: 0, ngrp: 5 })).toBe(0);
    expect(thin({ sp: 100_000, ngrp: 5, cprp: 12_345 })).toBe(12_345); // his cell, when he filled it
  });
  it("combined CPRP is 0 when NGRP is 0, ACD 0 when GRP is 0", () => {
    const zero = cat("Z", ["A", "B"], ["A", "B"], { "2026-10": [row("A", { sp: 100, sov: 0.5, acd: 10 }), row("B", { sp: 100, sov: 0.5, acd: 20 })] });
    const v = atlView({ sources: [{ slug: "z", data: zero, fileName: null }], catalog: { ...CATALOG, atl: [entry("z", "Z", "toiletries", ["A", "B"])] }, business: null, params: P() });
    expect(v.overview.rows[0].own).toMatchObject({ grp: 0, sp: 200, acd: 0, cprp: 0 });
    const gOnly = cat("G", ["A", "B"], ["A", "B"], { "2026-10": [row("A", { grp: 10, sp: 100, sov: 0.5 }), row("B", { grp: 10, sp: 100, sov: 0.5 })] });
    const g = atlView({ sources: [{ slug: "g", data: gOnly, fileName: null }], catalog: { ...CATALOG, atl: [entry("g", "G", "toiletries", ["A", "B"])] }, business: null, params: P() });
    expect(g.overview.rows[0].own).toMatchObject({ grp: 20, ngrp: 0, cprp: 0 });
  });
  it("the leader is our combined line when our variants together have the highest SOV, matching rank #1", () => {
    const mk = (months: Record<string, AtlRow[]>) => atlView({
      sources: [{ slug: "v", data: cat("V", ["A", "B"], ["X", "A", "B"], months), fileName: null }],
      catalog: { ...CATALOG, atl: [entry("v", "Variants", "toiletries", ["A", "B"])] }, business: null, params: P(),
    }).overview.rows[0];
    // A 30% + B 30% = 60% beats X at 40%, though X beats each variant alone
    const won = mk({ "2026-10": [row("X", { grp: 40, sov: 0.4 }), row("A", { grp: 30, sov: 0.3 }), row("B", { grp: 30, sov: 0.3 })] });
    expect(won.rank).toBe(1);
    expect(won.onAir).toBe(2); // X and our line, not three rows
    expect(won.leader).toEqual({ name: "Variants (all variants)", sov: 0.6, ours: true });
    // a tie goes to the higher sheet row, as rank does: X sits above us
    const tie = mk({ "2026-10": [row("X", { grp: 50, sov: 0.5 }), row("A", { grp: 25, sov: 0.25 }), row("B", { grp: 25, sov: 0.25 })] });
    expect(tie.rank).toBe(2);
    expect(tie.leader).toEqual({ name: "X", sov: 0.5, ours: false });
    // a single own row leads under its brand name
    const single = mk({ "2026-10": [row("X", { grp: 40, sov: 0.4 }), row("A", { grp: 60, sov: 0.6 })] });
    expect([single.rank, single.leader]).toEqual([1, { name: "A", sov: 0.6, ours: true }]);
  });
  it("selected marks the detail category", () => {
    expect(view({ cat: "spice" }).overview.rows.filter((r) => r.selected).map((r) => r.slug)).toEqual(["spice"]);
    expect(view().overview.rows.filter((r) => r.selected).map((r) => r.slug)).toEqual(["soap"]);
  });
});

// ---- Detail --------------------------------------------------------------------------------------------------------

describe("atlView: detail parameters", () => {
  it("defaults: first category, its latest month, ours", () => {
    const d = detail();
    expect([d.slug, d.title, d.month, d.monthLabel]).toEqual(["soap", "Savlon Soap", "2026-10", "Oct'26"]);
    expect(d.months).toEqual([{ key: "2026-10", label: "Oct'26" }, { key: "2026-09", label: "Sep'26" }, { key: "2026-08", label: "Aug'26" }]);
    expect(d.focus).toEqual({ key: "", label: "Savlon Soap", ours: true });
  });
  it("cat falls back from unknown, hidden and unlisted slugs", () => {
    for (const c of ["nope", "ghost", "orphan"]) expect(detail({ cat: c }).slug).toBe("soap");
    expect(detail({ cat: "septex" }).slug).toBe("septex");
  });
  it("cmonth falls back to the category's latest when it has no such month", () => {
    expect(detail({ cmonth: "2026-09" }).month).toBe("2026-09");
    expect(detail({ cat: "septex", cmonth: "2026-10" }).month).toBe("2026-09");
    expect(detail({ cmonth: "2025-01" }).month).toBe("2026-10");
  });
  it("focus: ours first, then every brand seen on air in the category, in sheet order; unknown falls back to ours", () => {
    expect(detail().focusOptions).toEqual([
      { key: "", label: "Savlon Soap (ours)" }, { key: "Lux", label: "Lux" }, { key: "Septex", label: "Septex" }, { key: "Savlon Soap", label: "Savlon Soap" },
    ]);
    expect(detail({ focus: "lux" }).focus).toEqual({ key: "Lux", label: "Lux", ours: false });
    expect(detail({ focus: "Dove" }).focus.key).toBe(""); // listed, never on air
    expect(detail({ focus: "Radhuni" }).focus.key).toBe(""); // another category's brand
    expect(detail({ focus: "Savlon Soap" }).focus).toEqual({ key: "Savlon Soap", label: "Savlon Soap", ours: true });
  });
  it("switching category in the detail form (from = the category it was on) resets month and focus to the defaults", () => {
    // from spice to soap: Sep'26 and Lux are valid in soap, so they would carry over; they reset
    const d = detail({ from: "spice", cat: "soap", cmonth: "2026-09", focus: "Lux" });
    expect([d.slug, d.month, d.focus.key]).toEqual(["soap", "2026-10", ""]);
    const s = detail({ from: "soap", cat: "spice", cmonth: "2026-10", focus: "Radhuni" });
    expect([s.slug, s.month, s.focus.key]).toEqual(["spice", "2026-10", ""]);
    // the same category keeps them
    const same = detail({ from: "soap", cat: "soap", cmonth: "2026-09", focus: "Lux" });
    expect([same.month, same.focus.key]).toEqual(["2026-09", "Lux"]);
    // no from (a plain link) keeps them too
    expect(detail({ cat: "soap", cmonth: "2026-09", focus: "Lux" }).focus.key).toBe("Lux");
    // the overview month is not touched
    expect(view({ from: "soap", cat: "spice", month: "2026-08" }).overview.month).toBe("2026-08");
  });
  it("sub line: only the parts that have a value", () => {
    expect(detail().sub).toBe("Category: Soap · TG Female 25+ · population 60.5 Mn · Aug'26 to Oct'26");
    expect(detail({ cat: "septex" }).sub).toBe("Sep'26");
  });
});

describe("atlView: detail cards", () => {
  it("ours on air", () => {
    const d = detail();
    expect(d.cards).toEqual({ grp: 100, ngrp: 100, acd: 10, sp: 2_000_000, categorySp: 10_000_000, sov: 0.25, rank: 3, onAir: 3, soe: 0.2, reach: 0.5, spots: 50, cprp: 20000 });
    expect(d.notOnAir).toBeNull();
  });
  it("a focus brand on air uses its own row and rank", () => {
    const d = detail({ focus: "Lux" });
    expect(d.cards).toEqual({ grp: 200, ngrp: 200, acd: 20, sp: 6_000_000, categorySp: 10_000_000, sov: 0.5, rank: 1, onAir: 3, soe: 0.6, reach: 0.7, spots: 100, cprp: 30000 });
  });
  it("combined own cards", () => {
    const c = detail({ cat: "spice" }).cards!;
    expect([c.grp, c.sp, c.rank, c.onAir, c.spots, c.reach]).toEqual([40, 500_000, 2, 2, 15, 0.6]); // our two variants: one entry of 2
    // a single brand in focus counts as one too; the others stay rows (rank 1 of 3: Radhuni, Pure Masala, Pure Halim)
    expect([detail({ cat: "spice", focus: "Radhuni" }).cards!.rank, detail({ cat: "spice", focus: "Radhuni" }).cards!.onAir]).toEqual([1, 3]);
    expect(c.acd).toBeCloseTo(17.5, 9);
  });
  it("focus not on air: no cards, competitors on air and category spend", () => {
    for (const d of [detail({ cmonth: "2026-08" }), detail({ cmonth: "2026-08", focus: "Septex" })]) {
      expect(d.cards).toBeNull();
      expect(d.notOnAir).toEqual({ competitors: 1, categorySp: 1_000_000 });
    }
  });
  it("competitors not on air count every brand on air other than the focus, ours included when the focus is a competitor", () => {
    // Sep'26: Lux and Savlon Soap on air; Septex (the focus) off air, so both count
    expect(detail({ cmonth: "2026-09", focus: "Septex" }).notOnAir).toEqual({ competitors: 2, categorySp: 2_000_000 });
    // Aug'26, focus ours: Lux alone
    expect(detail({ cmonth: "2026-08" }).notOnAir).toEqual({ competitors: 1, categorySp: 1_000_000 });
  });
  it("a category with no month on air does not throw and shows as no data", () => {
    const dead = cat("Dead", ["Dead"], ["Dead"], { "2026-10": [] }, { category: "Soap", tg: "All" });
    const catalog = { ...CATALOG, atl: [...CATALOG.atl, entry("dead", "Dead", "toiletries", ["Dead"])] };
    const withOthers = atlView({ sources: [...SOURCES, { slug: "dead", data: dead, fileName: "1._Dead.xlsx" }], catalog, business: null, params: P({ cat: "dead", cmonth: "2026-10" }) });
    expect(withOthers.overview.rows.find((r) => r.slug === "dead")).toMatchObject({ state: "no-data", latestLabel: null, own: null, leader: null });
    expect(withOthers.overview.month).toBe("2026-10");
    const d = withOthers.detail!;
    expect([d.slug, d.month, d.monthLabel, d.months, d.sub]).toEqual(["dead", "", "", [], "Category: Soap · TG All"]);
    expect([d.cards, d.notOnAir, d.grpSeries, d.grpCut, d.set, d.ranking]).toEqual([null, { competitors: 0, categorySp: 0 }, [], false, [], []]);
    expect(d.sovLines.every((l) => l.points.length === 0)).toBe(true);
    expect(d.setTotal).toEqual({ grp: 0, sp: 0, spots: 0 });
    // alone: no month anywhere
    const alone = atlView({ sources: [{ slug: "dead", data: dead, fileName: null }], catalog, business: null, params: P({ month: "2026-10" }) });
    expect(alone.empty).toBeNull();
    expect([alone.overview.month, alone.overview.monthLabel, alone.overview.months]).toEqual(["", "", []]);
    expect(alone.overview.rows).toMatchObject([{ slug: "dead", state: "no-data", latestLabel: null }]);
    expect(alone.detail!.month).toBe("");
  });
});

describe("atlView: detail charts", () => {
  it("GRP by month for the focus, 0 when off air", () => {
    const d = detail();
    expect(d.grpSeries).toEqual([{ label: "Aug'26", grp: 0 }, { label: "Sep'26", grp: 60 }, { label: "Oct'26", grp: 100 }]);
    expect(d.grpCut).toBe(false);
    expect(detail({ focus: "Lux" }).grpSeries.map((p) => p.grp)).toEqual([50, 40, 200]);
  });
  it("only the last 16 months, cut flagged; SOV lines cover the same window", () => {
    const months: Record<string, AtlRow[]> = {};
    for (let i = 0; i < 18; i++) {
      const m = `${2025 + Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, "0")}`;
      months[m] = [row("Us", { grp: i + 1, sov: 0.5, sp: 1 }), row("Them", { grp: 1, sov: 0.5, sp: 1 })];
    }
    const long = cat("Long", ["Us"], ["Us", "Them"], months);
    const d = atlView({ sources: [{ slug: "long", data: long, fileName: null }], catalog: { ...CATALOG, atl: [entry("long", "Long", "toiletries", ["Us"])] }, business: null, params: P() }).detail!;
    expect(d.grpCut).toBe(true);
    expect(d.grpSeries).toHaveLength(16);
    expect(d.grpSeries[0]).toEqual({ label: "Mar'25", grp: 3 });
    expect(d.grpSeries[15]).toEqual({ label: "Jun'26", grp: 18 });
    for (const l of d.sovLines) expect(l.points.map((p) => p.label)).toEqual(d.grpSeries.map((p) => p.label));
  });
  it("SOV lines: the top 3 competitors by spend over the shown 16 months only, never one on air only before them", () => {
    const months: Record<string, AtlRow[]> = {};
    const keys = Array.from({ length: 18 }, (_, i) => `${2025 + Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, "0")}`);
    for (const m of keys) months[m] = [row("Us", { grp: 1, sp: 1, sov: 0.5 })];
    // Old and D spent most, but in Jan'25 and Feb'25, before the shown window (Mar'25 to Jun'26)
    months["2025-01"].push(row("Old", { grp: 1, sp: 1_000_000, sov: 0.5 }), row("D", { grp: 1, sp: 1000, sov: 0.5 }));
    months["2025-02"].push(row("C", { grp: 1, sp: 500, sov: 0.5 }));
    months["2026-05"].push(row("B", { grp: 1, sp: 200, sov: 0.5 }));
    months["2026-06"].push(row("A", { grp: 1, sp: 300, sov: 0.3 }), row("D", { grp: 1, sp: 10, sov: 0.2 }));
    const long = cat("Long", ["Us"], ["Us", "Old", "A", "B", "C", "D"], months);
    const d = atlView({ sources: [{ slug: "long", data: long, fileName: null }], catalog: { ...CATALOG, atl: [entry("long", "Long", "toiletries", ["Us"])] }, business: null, params: P() }).detail!;
    expect(d.sovLines.map((l) => [l.name, l.tone])).toEqual([["Long", "focus"], ["A", "c1"], ["B", "c2"], ["D", "c3"]]);
    // fewer than 3 on air in the window: no flat-zero line for a brand seen only before it
    const few = { ...months };
    for (const m of keys.slice(2)) few[m] = [row("Us", { grp: 1, sp: 1, sov: 1 })];
    few["2026-06"] = [row("Us", { grp: 1, sp: 1, sov: 0.5 }), row("A", { grp: 1, sp: 0, sov: 0.5 })];
    const f = atlView({ sources: [{ slug: "long", data: { ...long, months: few }, fileName: null }], catalog: { ...CATALOG, atl: [entry("long", "Long", "toiletries", ["Us"])] }, business: null, params: P() }).detail!;
    expect(f.sovLines.map((l) => l.name)).toEqual(["Long", "A"]);
  });
  it("SOV lines: focus plus the top 3 competitors by spend over the shown months, missing months as 0", () => {
    const m = (rows: AtlRow[]) => rows;
    const c = cat("C", ["Us"], ["Us", "A", "B", "Cc", "D", "E"], {
      "2026-01": m([row("Us", { grp: 1, sov: 0.1 }), row("A", { grp: 1, sp: 100, sov: 0.2 }), row("D", { grp: 1, sp: 500, sov: 0.7 })]),
      "2026-02": m([row("B", { grp: 1, sp: 300, sov: 0.3 }), row("Cc", { grp: 1, sp: 300, sov: 0.3 }), row("E", { grp: 1, sp: 50, sov: 0.4 })]),
    });
    const src = [{ slug: "c", data: c, fileName: null }];
    const cg = { ...CATALOG, atl: [entry("c", "C", "toiletries", ["Us"])] };
    const lines = (focus: string | null) => atlView({ sources: src, catalog: cg, business: null, params: P({ focus }) }).detail!.sovLines;
    // D 500, then B and Cc tie at 300 (sheet order B first); A 100 and E 50 left out
    expect(lines(null)).toEqual([
      { name: "C", tone: "focus", points: [{ label: "Jan'26", sov: 0.1 }, { label: "Feb'26", sov: 0 }] },
      { name: "D", tone: "c1", points: [{ label: "Jan'26", sov: 0.7 }, { label: "Feb'26", sov: 0 }] },
      { name: "B", tone: "c2", points: [{ label: "Jan'26", sov: 0 }, { label: "Feb'26", sov: 0.3 }] },
      { name: "Cc", tone: "c3", points: [{ label: "Jan'26", sov: 0 }, { label: "Feb'26", sov: 0.3 }] },
    ]);
    // focus D: D and ours are not competitors
    expect(lines("D").map((l) => [l.name, l.tone])).toEqual([["D", "focus"], ["B", "c1"], ["Cc", "c2"], ["A", "c3"]]);
  });
  it("soap SOV lines: ours, then Lux and Septex", () => {
    expect(detail().sovLines).toEqual([
      { name: "Savlon Soap", tone: "focus", points: [{ label: "Aug'26", sov: 0 }, { label: "Sep'26", sov: 0.6 }, { label: "Oct'26", sov: 0.25 }] },
      { name: "Lux", tone: "c1", points: [{ label: "Aug'26", sov: 1 }, { label: "Sep'26", sov: 0.4 }, { label: "Oct'26", sov: 0.5 }] },
      { name: "Septex", tone: "c2", points: [{ label: "Aug'26", sov: 0 }, { label: "Sep'26", sov: 0 }, { label: "Oct'26", sov: 0.25 }] },
    ]);
  });
});

describe("atlView: competitive set and ranking", () => {
  it("set sorted by GRP (ties in sheet order), tagged, with totals", () => {
    const d = detail();
    expect(d.set.map((s) => [s.name, s.tag, s.grp])).toEqual([["Lux", null, 200], ["Septex", "aci", 100], ["Savlon Soap", "ours", 100]]);
    expect(d.set[0]).toEqual({ name: "Lux", tag: null, grp: 200, acd: 20, sp: 6_000_000, sov: 0.5, soe: 0.6, reach: 0.7, spots: 100, cprp: 30000 });
    expect(d.setTotal).toEqual({ grp: 400, sp: 10_000_000, spots: 190 });
  });
  it("ranking by SOV with tones: focus, ours and other ACI brands, the rest", () => {
    expect(detail().ranking.map((r) => [r.name, r.tone])).toEqual([["Lux", "other"], ["Septex", "aci"], ["Savlon Soap", "focus"]]);
    expect(detail({ focus: "Lux" }).ranking.map((r) => [r.name, r.tone])).toEqual([["Lux", "focus"], ["Septex", "aci"], ["Savlon Soap", "aci"]]);
    expect(detail().ranking[0]).toEqual({ name: "Lux", sov: 0.5, grp: 200, sp: 6_000_000, tone: "other", rank: 1 });
    expect(detail({ cat: "spice" }).ranking.map((r) => r.rank)).toEqual([1, 2, 2]); // our two variants are one entry
    expect(detail({ cat: "spice" }).ranking.map((r) => [r.name, r.tone])).toEqual([["Radhuni", "other"], ["Pure Masala", "focus"], ["Pure Halim", "focus"]]);
  });
  it("a set row with his CPRP cell empty uses spend ÷ NGRP when both are on air, as the card does; else his cell or 0", () => {
    const set = detail({ cat: "spice" }).set;
    expect(set.find((s) => s.name === "Radhuni")!.cprp).toBeCloseTo(500_000 / 120, 9);
    expect(set.find((s) => s.name === "Pure Masala")!.cprp).toBe(10000); // his cell when he filled it
    const thin = cat("T", ["Us"], ["Us", "A", "B"], { "2026-10": [row("Us", { grp: 5, ngrp: 5, sp: 50, sov: 0.5 }), row("A", { grp: 5, ngrp: 0, sp: 50, sov: 0.5 }), row("B", { grp: 0, ngrp: 0, sp: 10 })] });
    const d = atlView({ sources: [{ slug: "t", data: thin, fileName: null }], catalog: { ...CATALOG, atl: [entry("t", "T", "toiletries", ["Us"])] }, business: null, params: P() }).detail!;
    expect(d.set.map((s) => [s.name, s.cprp])).toEqual([["Us", 10], ["A", 0], ["B", 0]]);
    expect(d.cards!.cprp).toBe(10);
  });
  it("our own brand is never tagged ACI, even when the catalog lists it", () => {
    const d = detail({ cat: "septex" });
    expect(d.set.map((s) => s.tag)).toEqual(["ours"]);
    expect(d.ranking.map((r) => r.tone)).toEqual(["focus"]);
  });
});

describe("atlView: brands shown by their official name", () => {
  // The catalog knows these file spellings by another (official) name; Dove is not on the list and keeps its own.
  const OFFICIAL: Record<string, string> = { "savlon soap": "Savlon Beauty Soap", septex: "Septex Antiseptic", lux: "Lux Official" };
  const catalog = { ...CATALOG, brandOf: (n: string) => (OFFICIAL[normName(n)] ? { name: OFFICIAL[normName(n)] } : null) };
  const named = (p: Partial<AtlParams> = {}) => atlView({ sources: SOURCES, catalog, business: null, params: P(p) });
  const soapRow = (month: string) => named({ month }).overview.rows.find((r) => r.slug === "soap")!;

  it("the overview leader, ours or another brand", () => {
    expect(soapRow("2026-09").leader).toEqual({ name: "Savlon Beauty Soap", sov: 0.6, ours: true });
    expect(soapRow("2026-10").leader).toEqual({ name: "Lux Official", sov: 0.5, ours: false });
  });
  it("the focus, its select, the SOV lines, the set and the ranking; the address key stays the file's name", () => {
    const d = named({ cat: "soap", focus: "Septex" }).detail!;
    expect(d.focus).toEqual({ key: "Septex", label: "Septex Antiseptic", ours: false });
    expect(d.focusOptions).toEqual([
      { key: "", label: "Savlon Soap (ours)" },
      { key: "Lux", label: "Lux Official" },
      { key: "Septex", label: "Septex Antiseptic" },
      { key: "Savlon Soap", label: "Savlon Beauty Soap" },
    ]);
    expect(d.sovLines.map((l) => l.name)).toEqual(["Septex Antiseptic", "Lux Official"]);
    expect(d.set.map((s) => [s.name, s.tag])).toEqual([["Lux Official", "aci"], ["Septex Antiseptic", "aci"], ["Savlon Beauty Soap", "ours"]]);
    expect(d.ranking.map((r) => [r.name, r.tone])).toEqual([["Lux Official", "aci"], ["Septex Antiseptic", "focus"], ["Savlon Beauty Soap", "aci"]]);
  });
  it("a name the catalog does not know is shown as written", () => {
    const d = named({ cat: "spice" }).detail!;
    expect(d.set.map((s) => s.name)).toEqual(["Radhuni", "Pure Masala", "Pure Halim"]);
  });
});

describe("atlView: competitor rules (rename, hide, skip)", () => {
  type Rule = { atlSlug: string; name: string; hidden: boolean; skippedAt: Date | null; names: string[] };
  const rule = (atlSlug: string, name: string, names: string[], o: Partial<Rule> = {}): Rule =>
    ({ atlSlug, name, hidden: false, skippedAt: null, names: [name, ...names], ...o });
  const ruled = (competitors: Rule[], p: Partial<AtlParams> = {}) =>
    atlView({ sources: SOURCES, catalog: { ...CATALOG, competitors }, business: null, params: P(p) });
  const soapRow = (v: ReturnType<typeof atlView>) => v.overview.rows.find((r) => r.slug === "soap")!;

  it("no competitors in the catalog, or an empty list: nothing changes", () => {
    expect(ruled([])).toEqual(view());
    expect(ruled([], { cat: "soap", focus: "Lux" })).toEqual(view({ cat: "soap", focus: "Lux" }));
  });

  it("a skipped competitor is gone from the set, its totals, rank and brands on air", () => {
    const v = ruled([rule("soap", "Septex", [], { skippedAt: new Date("2026-12-01") })]);
    const d = v.detail!;
    expect(d.set.map((s) => s.name)).toEqual(["Lux", "Savlon Soap"]);
    expect(d.setTotal).toEqual({ grp: 300, sp: 8_000_000, spots: 150 });
    expect([d.cards!.rank, d.cards!.onAir, d.cards!.categorySp]).toEqual([2, 2, 8_000_000]);
    expect(d.focusOptions.map((o) => o.key)).toEqual(["", "Lux", "Savlon Soap"]);
    expect([soapRow(v).rank, soapRow(v).onAir, soapRow(v).categorySp]).toEqual([2, 2, 8_000_000]);
  });

  it("a rule of another category does nothing here", () => {
    const v = ruled([rule("spice", "Septex", [], { skippedAt: new Date() }), rule("spice", "Lux", [], { hidden: true })]);
    expect(v.detail!.set.map((s) => s.name)).toEqual(["Lux", "Septex", "Savlon Soap"]);
  });

  it("a renamed competitor shows its new name; the file's spelling still matches", () => {
    const d = ruled([rule("soap", "Lux Beauty", ["lux"])]).detail!;
    expect(d.set.map((s) => s.name)).toEqual(["Lux Beauty", "Septex", "Savlon Soap"]);
    expect(d.focusOptions.map((o) => o.label)).toEqual(["Savlon Soap (ours)", "Lux Beauty", "Septex", "Savlon Soap"]);
    expect(ruled([rule("soap", "Lux Beauty", ["lux"])], { focus: "Lux Beauty" }).detail!.focus).toEqual({ key: "Lux Beauty", label: "Lux Beauty", ours: false });
  });

  it("two spellings of one competitor in a month merge into one row", () => {
    const d = ruled([rule("soap", "Lux", ["Septex"])]).detail!;
    expect(d.set).toEqual([
      { name: "Lux", tag: null, grp: 300, acd: 16.666667, sp: 8_000_000, sov: 0.75, soe: 0.8, reach: 0.7, spots: 140, cprp: 8_000_000 / 300 },
      expect.objectContaining({ name: "Savlon Soap" }),
    ]);
    expect(d.setTotal).toEqual({ grp: 400, sp: 10_000_000, spots: 190 });
  });

  it("a hidden competitor is off every list but still counts in totals, SOV, rank and brands on air", () => {
    const v = ruled([rule("soap", "Lux", [], { hidden: true })]);
    const d = v.detail!;
    expect(d.set.map((s) => s.name)).toEqual(["Septex", "Savlon Soap"]);
    expect(d.ranking.map((r) => r.name)).toEqual(["Septex", "Savlon Soap"]);
    expect(d.ranking.map((r) => r.rank)).toEqual([2, 3]); // the real SOV rank: Lux still counts
    expect(d.hiddenOnAir).toBe(true);
    expect(ruled([rule("soap", "Lux", [], { hidden: true })], { cmonth: "2026-09" }).detail!.hiddenOnAir).toBe(true);
    expect(view().detail!.hiddenOnAir).toBe(false);
    expect(ruled([rule("soap", "Septex", [], { hidden: true })], { cmonth: "2026-09" }).detail!.hiddenOnAir).toBe(false); // Septex off air
    expect(d.focusOptions.map((o) => o.key)).toEqual(["", "Septex", "Savlon Soap"]);
    expect(d.sovLines.map((l) => l.name)).toEqual(["Savlon Soap", "Septex"]);
    expect(d.setTotal).toEqual({ grp: 400, sp: 10_000_000, spots: 190 });
    expect(d.cards).toMatchObject({ sov: 0.25, rank: 3, onAir: 3, categorySp: 10_000_000 });
    // the overview leader is the top brand that is not hidden; rank and brands on air keep Lux
    expect(soapRow(v)).toMatchObject({ rank: 3, onAir: 3, categorySp: 10_000_000, leader: { name: "Septex", sov: 0.25, ours: false } });
  });

  it("ranking ranks count our variants as one entry (summed SOV, first one's place) and hidden brands, as the cards", () => {
    const rows = [
      row("Lux", { grp: 1, sov: 0.3 }), row("Us A", { grp: 1, sov: 0.2 }), row("Septex", { grp: 1, sov: 0.35 }), row("Us B", { grp: 1, sov: 0.15 }),
    ];
    const d = atlView({
      sources: [{ slug: "soap", data: cat("Savlon Soap", ["Us A", "Us B"], rows.map((r) => r.b), { "2026-10": rows }), fileName: null }],
      catalog: { ...CATALOG, atl: [entry("soap", "Savlon Soap", "toiletries", ["Us A", "Us B"])], competitors: [rule("soap", "Lux", [], { hidden: true })] },
      business: null, params: P(),
    }).detail!;
    expect(d.cards!.rank).toBe(1);
    // sorted by rank, then each row's own SOV, so the ranks read in order
    expect(d.ranking.map((r) => [r.name, r.rank])).toEqual([["Us A", 1], ["Us B", 1], ["Septex", 2]]);
  });

  it("a focus naming a hidden competitor falls back to ours", () => {
    const d = ruled([rule("soap", "Lux", [], { hidden: true })], { focus: "Lux" }).detail!;
    expect(d.focus).toEqual({ key: "", label: "Savlon Soap", ours: true });
  });

  it("only hidden brands beat ours: no leader is shown rather than a hidden one", () => {
    const v = ruled([rule("soap", "Lux", [], { hidden: true })], { month: "2026-08" });
    expect(soapRow(v)).toMatchObject({ state: "not-on-air", leader: null, onAir: 1 });
    const w = ruled([rule("soap", "Lux", [], { hidden: true })], { month: "2026-09" });
    expect(soapRow(w)).toMatchObject({ rank: 1, leader: { name: "Savlon Soap", sov: 0.6, ours: true } });
  });

  describe("the leader is never a brand ranked below ours", () => {
    const mk = (rows: AtlRow[]) => atlView({
      sources: [{ slug: "soap", data: cat("Savlon Soap", ["Savlon Soap"], rows.map((r) => r.b), { "2026-10": rows }), fileName: null }],
      catalog: { ...CATALOG, competitors: [rule("soap", "Lux", [], { hidden: true })] }, business: null, params: P(),
    }).overview.rows[0];
    const r = (b: string, sov: number) => row(b, { grp: 10, sp: 10, sov });

    it("a hidden brand ahead and a listed one behind us: no leader, not the brand behind", () => {
      expect(mk([r("Lux", 0.5), r("Savlon Soap", 0.3), r("Septex", 0.2)])).toMatchObject({ rank: 2, onAir: 3, leader: null });
    });
    it("only a hidden brand ahead, we on air: no leader", () => {
      expect(mk([r("Lux", 0.6), r("Savlon Soap", 0.4)])).toMatchObject({ rank: 2, onAir: 2, leader: null });
    });
    it("a listed brand ahead of us leads, past a hidden one above it and a listed one behind", () => {
      expect(mk([r("Lux", 0.5), r("Septex", 0.3), r("Savlon Soap", 0.15), r("Dove", 0.05)]))
        .toMatchObject({ rank: 3, leader: { name: "Septex", sov: 0.3, ours: false } });
    });
  });

  it("a competitor shown under one of our brand names keeps its file spelling and is not counted as ours", () => {
    const d = ruled([rule("soap", "Savlon Soap", ["Septex"])]).detail!;
    expect(d.set.map((s) => [s.name, s.tag])).toEqual([["Lux", null], ["Septex", "aci"], ["Savlon Soap", "ours"]]);
    expect(d.cards).toMatchObject({ grp: 100, sov: 0.25, rank: 3, onAir: 3 });
  });

  it("our own brand is never matched by a competitor rule", () => {
    const d = ruled([rule("soap", "Not Ours", ["savlon soap"], { skippedAt: new Date() }), rule("soap", "Savlon Soap", [], { hidden: true })]).detail!;
    expect(d.set.map((s) => [s.name, s.tag])).toEqual([["Lux", null], ["Septex", "aci"], ["Savlon Soap", "ours"]]);
    expect(d.cards).toMatchObject({ grp: 100, rank: 3 });
  });
});

// ---- Display helpers -----------------------------------------------------------------------------------------------

describe("atl display text", () => {
  it("numbers: GRP and BDT whole, Mn 2 decimals, SOV 1 decimal, whole percent, ACD 1 decimal in seconds", () => {
    expect([grpLabel(1234.5), grpLabel(0.4), grpLabel(99.5)]).toEqual(["1,235", "0", "100"]);
    expect([bdtText(16666.6), bdtText(0)]).toEqual(["16,667", "0"]);
    expect([mnNum(2_000_000), mnNum(1_234_567_890), mnNum(4_999)]).toEqual(["2.00", "1,234.57", "0.00"]);
    expect([sovText(0.2345), sovText(0.25), sovText(1), sovText(0)]).toEqual(["23.5%", "25.0%", "100.0%", "0.0%"]);
    expect([wholePct(0.456), wholePct(0.5), wholePct(1)]).toEqual(["46%", "50%", "100%"]);
    expect([acdText(17.5), acdText(10)]).toEqual(["17.5 s", "10.0 s"]);
    // ACD without the unit (the set table's column names it), rounded half up as stored: 1.45 is 1.4499… in binary
    expect([acdNum(17.5), acdNum(10), acdNum(1.45), acdNum(0.04)]).toEqual(["17.5", "10.0", "1.5", "0.0"]);
    expect(acdText(1.45)).toBe("1.5 s");
  });
  it("header subline names the category count", () => {
    expect(atlSubtitle(13)).toBe("TV competitive monitoring across 13 categories · GRP, spend, share of voice (SOV) and share of spend (SOE)");
    expect(atlSubtitle(1)).toBe("TV competitive monitoring across 1 category · GRP, spend, share of voice (SOV) and share of spend (SOE)");
  });
  it("address: allowlisted pairs in a fixed order, empty ones left out, values encoded, optional hash", () => {
    expect(atlHref({})).toBe("/atl");
    expect(atlHref({ month: "2026-10", cat: "soap" }, "atl-detail")).toBe("/atl?month=2026-10&cat=soap#atl-detail");
    expect(atlHref({ focus: "Lux & Co", cmonth: "2026-09", cat: "soap", month: "" })).toBe("/atl?cat=soap&cmonth=2026-09&focus=Lux%20%26%20Co");
  });
  it("overview no-data cell", () => {
    expect(noDataText("Oct'26", "Sep'26")).toBe("No TV monitoring for Oct'26 · latest Sep'26");
    expect(noDataText("Oct'26", null)).toBe("No TV monitoring for Oct'26");
    expect(noDataText("", null)).toBe("No TV monitoring yet");
  });
  it("card notes", () => {
    expect(cardNotes(detail().cards!)).toEqual({
      grp: "NGRP 100 · ACD 10.0 s", spend: "category 10.00 BDT Mn", sov: "rank 3 of 3 brands on air", soe: "of category TV spend", reach: "50 spots", cprp: "BDT per rating point",
    });
    expect(cardNotes({ ...detail().cards!, onAir: 1, rank: 1, spots: 1 })).toMatchObject({ sov: "rank 1 of 1 brand on air", reach: "1 spot" });
  });
  it("not on air card line", () => {
    expect(notOnAirText(detail({ cmonth: "2026-09", focus: "Septex" }))).toBe("No TV activity in Sep'26 · 2 competitor brands on air, 2.00 BDT Mn spend");
    expect(notOnAirText(detail({ cmonth: "2026-08" }))).toBe("No TV activity in Aug'26 · 1 competitor brand on air, 1.00 BDT Mn spend");
  });
  it("GRP chart sub line and its empty line", () => {
    expect(grpChartSub(detail())).toBe("Gross rating points delivered");
    expect(grpChartSub({ grpCut: true })).toBe("Gross rating points delivered · last 16 months");
    expect(grpEmptyText({ focus: { label: "Dove" }, grpSeries: [{ label: "Aug'26" }, { label: "Sep'26" }, { label: "Oct'26" }] })).toBe("No TV activity · Dove was not on air in Aug'26 to Oct'26");
    expect(grpEmptyText({ focus: { label: "Dove" }, grpSeries: [{ label: "Oct'26" }] })).toBe("No TV activity · Dove was not on air in Oct'26");
    expect(grpEmptyText({ focus: { label: "Dove" }, grpSeries: [] })).toBe("No TV activity · Dove was not on air");
  });
  it("SOV line and ranking text", () => {
    expect(sovLineText(detail().sovLines[0])).toBe("Savlon Soap: Aug'26 0.0%, Sep'26 60.0%, Oct'26 25.0%");
    expect(rankingTitle(detail().ranking[0])).toBe("GRP 200 · Spend 6.00 BDT Mn");
  });
});

describe("sovPlot", () => {
  it("scales to the highest SOV rounded up to 10%, x evenly across, y from the top", () => {
    const p = sovPlot(detail().sovLines); // highest SOV is Lux's 100% in Aug'26
    expect(p.top).toBe(1);
    expect(p.width).toBe(320);
    expect(p.height).toBe(200);
    expect(p.ticks.map((t) => t.label)).toEqual(["0%", "50%", "100%"]);
    const [ours, lux] = p.lines;
    expect([ours.name, ours.tone, lux.name]).toEqual(["Savlon Soap", "focus", "Lux"]);
    // plot area x 40 to 308, y 12 to 172
    expect(ours.dots.map((d) => [d.x, d.y])).toEqual([[40, 172], [174, 76], [308, 132]]);
    expect(ours.points).toBe("40,172 174,76 308,132");
    expect(ours.dots[1].title).toBe("Savlon Soap · Sep'26: 60.0%");
    expect(p.labels).toEqual([{ x: 40, label: "Aug'26" }, { x: 174, label: "Sep'26" }, { x: 308, label: "Oct'26" }]);
  });
  it("a low top stays at least 10%; one month sits in the middle; many months widen the plot", () => {
    const one = sovPlot([{ name: "A", tone: "focus", points: [{ label: "Oct'26", sov: 0.034 }] }]);
    expect(one.top).toBe(0.1);
    expect(one.ticks.map((t) => t.label)).toEqual(["0%", "5%", "10%"]);
    expect(one.lines[0].dots[0]).toMatchObject({ x: 174, y: 117.6 });
    const many = sovPlot([{ name: "A", tone: "focus", points: Array.from({ length: 16 }, (_, i) => ({ label: `m${i}`, sov: 0.42 })) }]);
    expect(many.top).toBe(0.5);
    expect(many.width).toBe(16 * 48);
  });
  it("draws at its natural width only: no shrunk minimum, so its text stays full size", () => {
    expect(sovPlot(detail().sovLines)).not.toHaveProperty("minWidth");
  });
  it("no points: an empty plot", () => {
    expect(sovPlot([{ name: "A", tone: "focus", points: [] }]).lines[0].points).toBe("");
  });
});

// ---- His 13 real files ---------------------------------------------------------------------------------------------

/** The category context his app implied, as the reader's own real-file test builds it. */
function hisContext(wb: Workbook): ReaderContext {
  const title = readAtlTitle(wb);
  const c = ATL_CATEGORIES.find((x) => x[1] === suggestAtlCategory(title)!.name)!;
  return { fileName: "x.xlsx", atlCategory: { slug: c[0], name: c[1], business: c[2], ownBrands: suggestOwnBrands(title, atlBrands(wb)) } };
}

const MON3 = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const p2 = (n: number) => String(n).padStart(2, "0");

/** His cells for one month, found the way the reader finds them: header row, month blocks, column names in the block. */
function hisMonth(wb: Workbook, month: string) {
  const ws = wb.visibleSheets()[0] ?? wb.sheet(0)!;
  let hr = 0, bc = 1, mr = 0;
  for (let r = 1; r <= 15 && !hr; r++) {
    if (/^brand name$/i.test(xstr(ws.v(r, 1)))) { hr = r + 1; bc = 1; mr = r; }
    else if (/^brand$/i.test(xstr(ws.v(r, 2)))) { hr = r; bc = 2; mr = r - 1; }
  }
  const blocks: { c: number; m: string }[] = [];
  let yr: number | null = null;
  for (let c = bc + 1; c <= ws.maxCol; c++) {
    const cl = ws.cell(mr, c);
    if (bc === 2) { const y = ws.v(mr - 1, c); if (typeof y === "number" && y > 2000 && y < 2100) yr = y; }
    let m: string | null = null;
    if (cl.date) m = `${cl.date.getUTCFullYear()}-${p2(cl.date.getUTCMonth() + 1)}`;
    else {
      const t = xstr(cl.v).toLowerCase();
      const mm = t.match(/^([a-z]{3})[a-z]*\s*[’']?\s*(\d{2,4})?$/);
      if (mm && MON3.includes(mm[1])) { let y = mm[2] ? Number(mm[2]) : yr; if (y && y < 100) y += 2000; if (y) m = `${y}-${p2(MON3.indexOf(mm[1]) + 1)}`; }
      else if (t) m = "skip";
    }
    if (m) blocks.push({ c, m });
  }
  let prev: string | null = null;
  for (const bk of blocks) { // his out-of-order month header, read as the next month (as the reader does)
    if (bk.m === "skip") continue;
    if (prev && bk.m <= prev) {
      let [y, mo] = prev.split("-").map(Number);
      mo++; if (mo > 12) { mo = 1; y++; }
      const nx = `${y}-${p2(mo)}`;
      if (nx.slice(5) === bk.m.slice(5)) bk.m = nx;
    }
    prev = bk.m;
  }
  const i = blocks.findIndex((b) => b.m === month);
  expect(i, `block for ${month}`).toBeGreaterThanOrEqual(0);
  const end = (blocks[i + 1] ?? { c: ws.maxCol + 1 }).c;
  const hd: Record<string, number> = {};
  for (let c = blocks[i].c; c < end; c++) {
    const h = xstr(ws.v(hr, c)).toLowerCase().replace(/\s+/g, " ").replace(/ %/, "%");
    if (h && !(h in hd)) hd[h] = c;
  }
  const num = (r: number, k: string) => { const v = hd[k] ? ws.v(r, hd[k]) : null; return typeof v === "number" ? v : 0; };
  const rows: { b: string; grp: number; ngrp: number; sp: number; sovCell: number }[] = [];
  for (let r = hr + 1; r <= ws.maxRow; r++) {
    const b = xstr(ws.v(r, bc)).replace(/\s+/g, " ");
    if (/^(total|note|source)/i.test(b)) break;
    if (!b) continue;
    const x = { b, grp: num(r, "grp"), ngrp: num(r, "ngrp"), sp: num(r, "spend") || num(r, "spend mn") * 1e6, sovCell: num(r, "sov%") };
    if (x.grp > 0 || x.sp > 0) rows.push(x);
  }
  return rows;
}

const add = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
const grpText = (n: number) => Math.round(n).toLocaleString("en-US");
const mnText = (bdt: number) => formatMn(bdt / 1e6);
const pctText = (f: number) => `${(f * 100).toFixed(1)}%`;

describe.skipIf(!hasClientFiles)("atlView with his 13 real TV files", () => {
  const files = hasClientFiles ? clientFiles().filter((f) => f.rel.startsWith("atl/")) : [];
  const read = files.map((f) => {
    const wb = openWorkbook(new Uint8Array(f.bytes));
    const r = readAtl(wb, hisContext(wb));
    return { wb, slug: r.datasetKey.replace(/^atl:/, ""), data: r.data, fileName: f.rel.slice(4) };
  });
  const bizSlug = (biz: string) => biz.toLowerCase();
  const businesses = [...new Set(ATL_CATEGORIES.map((c) => c[2]))].map((name) => ({ slug: bizSlug(name), name }));
  const catalog = {
    atl: read.map((x) => entry(x.slug, x.data.name, bizSlug(x.data.biz), x.data.own)),
    businesses,
    brandOf: () => null,
  };
  const sources: AtlSource[] = read.map((x) => ({ slug: x.slug, data: x.data, fileName: x.fileName }));
  const v = (params: Partial<AtlParams>) => atlView({ sources, catalog, business: null, params: P(params) });

  // Where his own SOV% cells for our brand differ (at 1 decimal) from the NGRP-based SOV the reader stores. The page
  // follows the reader (NGRP). Recorded from his cells on 29 Nov 2026:
  //   antiseptic Sep'26: Savlon is the only brand on air (GRP 365, NGRP > 0) with no spend; his SOV% cell is blank
  //   (0.0%), the NGRP-based SOV is 100.0%.
  const SOV_CELL_DIFFERS = ["antiseptic 2026-09"];

  it("has his 13 files, in business order then file number", () => {
    expect(files).toHaveLength(13);
    expect(v({}).overview.rows.map((r) => r.slug)).toEqual([
      "soap", "septex", "handwash", "antiseptic", "babysoft", "sbwipes", "freedom", "diaper", "twipes", "salt", "mustard", "rice", "spice",
    ]);
  });

  const latest = (x: (typeof read)[number], keep: (rows: AtlRow[]) => boolean) => {
    const own = new Set(x.data.own.map(normName));
    return Object.keys(x.data.months).sort().filter((m) => keep(x.data.months[m].filter((r) => own.has(normName(r.b))))).pop() ?? null;
  };
  // The latest month of each category (our brand is off air in 8 of them), then the latest month our brand is on air.
  it.each(read.map((x) => [x.slug, x, latest(x, () => true)!] as const))("%s: latest month GRP, spend, SOV and category spend equal his cells", (slug, x, m) => check(slug, x, m));
  // His files where our brand has no TV activity in any month (recorded 29 Nov 2026).
  const NEVER_ON_AIR = ["babysoft", "mustard", "rice"];
  it.each(read.map((x) => [x.slug, x, latest(x, (own) => own.length > 0)] as const))("%s: latest month on air, our GRP, spend and SOV equal his cells", (slug, x, m) => {
    expect(m === null, "our brand never on air").toBe(NEVER_ON_AIR.includes(slug));
    if (m) check(slug, x, m);
    else expect(v({ cat: slug }).detail!.grpSeries.every((p) => p.grp === 0)).toBe(true);
  });
  it("his SOV% cells differ from the NGRP-based SOV only where recorded", () => {
    // Its own pass over the same months as the checks above, so it holds when run alone.
    const differs = new Set<string>();
    for (const x of read) {
      for (const m of [latest(x, () => true), latest(x, (own) => own.length > 0)]) {
        if (!m) continue;
        const { ours, hisSov } = hisOwn(x, m);
        if (ours.length && pctText(add(ours.map((r) => r.sovCell))) !== pctText(hisSov)) differs.add(`${x.slug} ${m}`);
      }
    }
    expect([...differs].sort()).toEqual(SOV_CELL_DIFFERS);
  });

  describe("with his brand list, his file spellings show the official names", () => {
    // The catalog as the admin builds it from the upload's suggestions: each brand under his official name, matching the
    // file's spelling too (his BALIAS).
    const official = { ...catalog, brandOf: (n: string) => (businessOfBrand(n) ? { name: fullB(n) } : null) };
    const ov = (params: Partial<AtlParams>) => atlView({ sources, catalog: official, business: null, params: P(params) });
    const diaper = read.find((x) => x.slug === "diaper")!;

    it("diaper Jul'26: his top row is Savlon Twinkle Baby Diaper, the overview leader reads Twinkle Baby Diaper", () => {
      const his = hisMonth(diaper.wb, "2026-07");
      const top = his.reduce((a, b) => (b.ngrp > a.ngrp ? b : a));
      expect(top.b).toBe("Savlon Twinkle Baby Diaper");
      expect(ov({ month: "2026-07" }).overview.rows.find((r) => r.slug === "diaper")!.leader).toMatchObject({ name: "Twinkle Baby Diaper", ours: true });
    });
    it("diaper Oct'26 detail: the set, the ranking and the Focus select", () => {
      const his = hisMonth(diaper.wb, "2026-10").map((r) => r.b);
      expect(his).toContain("Savlon Twinkle Baby Diaper");
      const d = ov({ cat: "diaper", cmonth: "2026-10" }).detail!;
      for (const names of [d.set.map((s) => s.name), d.ranking.map((r) => r.name)]) {
        expect(names).toContain("Twinkle Baby Diaper");
        expect(names).not.toContain("Savlon Twinkle Baby Diaper");
      }
      expect(d.focusOptions).toContainEqual({ key: "Savlon Twinkle Baby Diaper", label: "Twinkle Baby Diaper" });
    });
    it("septex detail with Septex Antiseptic Bar in focus: Septex, keyed by his spelling", () => {
      const d = ov({ cat: "septex", focus: "Septex Antiseptic Bar" }).detail!;
      expect(d.focus).toMatchObject({ key: "Septex Antiseptic Bar", label: "Septex" });
      expect(d.sovLines[0].name).toBe("Septex");
    });
  });

  /** His rows on air that month, ours among them, and the NGRP-based SOV computed from his cells. */
  function hisOwn(x: (typeof read)[number], m: string) {
    const his = hisMonth(x.wb, m);
    const own = new Set(x.data.own.map(normName));
    const ours = his.filter((r) => own.has(normName(r.b)));
    const totNgrp = add(his.map((r) => r.ngrp));
    const hisSov = totNgrp ? add(ours.map((r) => r.ngrp)) / totNgrp : add(ours.map((r) => r.grp)) / add(his.map((r) => r.grp));
    return { his, ours, hisSov };
  }

  function check(slug: string, x: (typeof read)[number], m: string) {
    const { his, ours, hisSov } = hisOwn(x, m);
    expect(his.length, "his rows on air").toBe(x.data.months[m].length);
    const hisCatSp = add(his.map((r) => r.sp));

    const d = v({ cat: slug, cmonth: m }).detail!;
    const row = v({ month: m }).overview.rows.find((r) => r.slug === slug)!;
    expect([d.slug, d.month]).toEqual([slug, m]);
    expect(mnText(d.notOnAir?.categorySp ?? d.cards!.categorySp), "category spend").toBe(mnText(hisCatSp));
    expect(Math.abs(row.categorySp - hisCatSp), "category spend vs the sum of his spend cells").toBeLessThanOrEqual(his.length * 0.5);
    if (!ours.length) {
      expect(d.cards).toBeNull();
      expect(row.state).toBe("not-on-air");
      return;
    }
    for (const got of [d.cards!, row.own!]) {
      expect(grpText(got.grp), "GRP").toBe(grpText(add(ours.map((r) => r.grp))));
      expect(mnText(got.sp), "spend").toBe(mnText(add(ours.map((r) => r.sp))));
      expect(pctText(got.sov), "SOV").toBe(pctText(hisSov));
    }
  }
});
