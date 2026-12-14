import { describe, expect, it } from "vitest";
import { YOUR_BUSINESSES, type BusinessScope } from "@/lib/business-scope";
import type { AtlCategory, AtlRow } from "@/lib/ingest/readers/atl";
import { atlView, type AtlInput, type AtlParams, type AtlSource } from "./atl";
import { homeView } from "./home";

const row = (b: string, o: Partial<AtlRow> = {}): AtlRow => ({ b, grp: 0, acd: 0, ngrp: 0, sp: 0, sov: 0, soe: 0, reach: 0, spots: 0, cprp: 0, ...o });
const cat = (name: string, own: string[], brands: string[], months: Record<string, AtlRow[]>): AtlCategory =>
  ({ name, biz: "", title: name, category: "", tg: "", pop: 0, own, brands, months });
const on = (sov: number) => ({ grp: sov * 100, ngrp: sov * 100, sp: sov * 1e7, sov, soe: sov });

// Handwash: ours are Savlon Handwash (1) and Hexisol (2); Lifebuoy is the market. Savlon Soap category: ours is Savlon Soap (3).
const WASH = cat("Handwash", ["Savlon Handwash", "Hexisol"], ["Lifebuoy", "Savlon Handwash", "Hexisol"], {
  "2026-10": [row("Lifebuoy", on(0.4)), row("Savlon Handwash", on(0.35)), row("Hexisol", on(0.25))],
});
const SOAP = cat("Savlon Soap", ["Savlon Soap"], ["Lux", "Savlon Soap"], { "2026-10": [row("Lux", on(0.6)), row("Savlon Soap", on(0.4))] });
const FREEDOM = cat("Freedom", ["Freedom"], ["Freedom"], { "2026-10": [row("Freedom", on(1))] });
const SOURCES: AtlSource[] = [
  { slug: "wash", data: WASH, fileName: "1._Wash.xlsx" },
  { slug: "soap", data: SOAP, fileName: "2._Soap.xlsx" },
  { slug: "freedom", data: FREEDOM, fileName: "3._Freedom.xlsx" },
];
const IDS: Record<string, number> = { "savlon handwash": 1, hexisol: 2, "savlon soap": 3, freedom: 4 };
const entry = (slug: string, name: string, businessSlug: string, ownBrands: string[]) => ({ slug, name, businessSlug, ownBrands, hidden: false });
const CATALOG: AtlInput["catalog"] = {
  atl: [entry("wash", "Handwash", "toiletries", ["Savlon Handwash", "Hexisol"]), entry("soap", "Savlon Soap", "toiletries", ["Savlon Soap"]), entry("freedom", "Freedom", "hygiene", ["Freedom"])],
  businesses: [{ slug: "toiletries", name: "Toiletries" }, { slug: "hygiene", name: "Hygiene" }],
  brandOf: (n) => { const id = IDS[n.trim().toLowerCase()]; return id ? { id, name: n.trim() } : null; },
};
const P: AtlParams = { month: null, cat: null, cmonth: null, focus: null, from: null };
/** Toiletries limited to Savlon Handwash; Hygiene with all its brands. */
const SAVLON_HW: BusinessScope = { slugs: ["toiletries", "hygiene"], name: YOUR_BUSINESSES, brands: { toiletries: [1] } };
const view = (business: BusinessScope) => atlView({ sources: SOURCES, catalog: CATALOG, business, params: P });

describe("2.1 ATL with a brand limit", () => {
  it("shows only the categories that hold one of their brands", () => {
    expect(view(SAVLON_HW).overview.rows.map((r) => r.slug)).toEqual(["wash", "freedom"]);
    expect(view(SAVLON_HW).detail!.categories).toEqual([
      { business: "Toiletries", items: [{ slug: "wash", name: "Handwash" }] },
      { business: "Hygiene", items: [{ slug: "freedom", name: "Freedom" }] },
    ]);
    expect(view({ slug: "toiletries", name: "Toiletries", brands: { toiletries: [1] } }).overview.rows.map((r) => r.slug)).toEqual(["wash"]);
  });

  it("ours, rank and on-air count use only their brands; every other line stays, the other own brand as ACI", () => {
    const v = view(SAVLON_HW);
    const wash = v.overview.rows[0];
    expect(wash.own!.sov).toBe(0.35);
    expect(wash.rank).toBe(2);
    expect(wash.onAir).toBe(3);
    expect(wash.leader).toEqual({ name: "Lifebuoy", sov: 0.4, ours: false });
    expect(v.detail!.set.map((s) => [s.name, s.tag])).toEqual([["Lifebuoy", null], ["Savlon Handwash", "ours"], ["Hexisol", "aci"]]);
    expect(v.detail!.cards!.sov).toBe(0.35);
    expect(v.detail!.focusOptions.map((o) => o.key)).toEqual(["", "Lifebuoy", "Savlon Handwash", "Hexisol"]);
  });

  it("positive control: without a limit both own brands are ours and every category shows", () => {
    const v = view(null);
    expect(v.overview.rows.map((r) => r.slug)).toEqual(["wash", "soap", "freedom"]);
    expect(v.overview.rows[0].own!.sov).toBe(0.6);
    expect(v.overview.rows[0].rank).toBe(1);
    expect(v.overview.rows[0].onAir).toBe(2);
  });

  it("Home's ATL snapshot agrees", () => {
    const h = homeView({ fy: null, atl: SOURCES, digital: [], catalog: { ...CATALOG, businessOf: () => null }, business: SAVLON_HW, rate: 120 });
    expect(h.atl.figures!.find((f) => f.label === "SOV")!.sub).toBe("rank 2 of 3");
  });
});

describe("2.1 ATL competitor rules under a brand limit", () => {
  const rule = (name: string, names: string[], hidden = false) => ({ atlSlug: "wash", name, hidden, skippedAt: null, names });
  const withRules = (rules: ReturnType<typeof rule>[]) =>
    atlView({ sources: SOURCES, catalog: { ...CATALOG, competitors: rules }, business: SAVLON_HW, params: P });
  const cases: [string, ReturnType<typeof rule>[]][] = [
    ["a rule hides Hexisol", [rule("Hexisol", [], true)]],
    ["a rule gives Lifebuoy the extra spelling Hexisol", [rule("Lifebuoy", ["Hexisol"])]],
    ["a rule named Dettol takes the spelling Hexisol", [rule("Dettol", ["Hexisol"])]],
    ["a rule named Hexisol (an ACI brand they lack) takes the market spelling Lifebuoy", [rule("Hexisol", ["Lifebuoy"])]],
  ];
  it.each(cases)("%s: Hexisol stays ACI at 0.25, Lifebuoy stays a competitor at 0.4, the only ours is Savlon Handwash at 0.35", (_n, rules) => {
    const v = withRules(rules);
    const set = v.detail!.set;
    expect(set.find((s) => s.name === "Hexisol")?.tag).toBe("aci");
    // Name, tag and SOV together: a merge of another line into Hexisol would change its SOV or tag.
    const line = (n: string) => { const s = set.find((x) => x.name === n); return s ? [s.name, s.tag, s.sov] : null; };
    expect(line("Hexisol")).toEqual(["Hexisol", "aci", 0.25]);
    expect(line("Lifebuoy")).toEqual(["Lifebuoy", null, 0.4]);
    expect(set.filter((s) => s.tag === "ours").map((s) => s.name)).toEqual(["Savlon Handwash"]);
    expect(v.overview.rows[0].own!.sov).toBe(0.35);
    expect(v.detail!.cards!.sov).toBe(0.35);
  });
});
