import type { AtlCategory, AtlRow } from "@/lib/ingest/readers/atl";
import { normName } from "@/lib/names-normal";
import { atlView, type AtlParams, type AtlSource } from "@/lib/pages/atl";

// A small view for the 2.1 render tests. The components only render it; the numbers are the builder's own tests' job.

const row = (b: string, o: Partial<AtlRow> = {}): AtlRow => ({ b, grp: 0, acd: 0, ngrp: 0, sp: 0, sov: 0, soe: 0, reach: 0, spots: 0, cprp: 0, ...o });
const cat = (name: string, own: string[], brands: string[], months: Record<string, AtlRow[]>, top: Partial<AtlCategory> = {}): AtlCategory =>
  ({ name, biz: "", title: name, category: "", tg: "", pop: 0, own, brands, months, ...top });

const SOAP = cat("Savlon Soap", ["Savlon Soap"], ["Lux", "Septex", "Savlon Soap", "Dove", "Dettol"], {
  "2026-08": [row("Lux", { grp: 50, ngrp: 50, sp: 1_000_000, sov: 1, soe: 1 })],
  "2026-09": [
    row("Lux", { grp: 40, ngrp: 40, sp: 1_000_000, sov: 0.4, soe: 0.5 }),
    row("Savlon Soap", { grp: 60, ngrp: 60, sp: 1_000_000, sov: 0.6, soe: 0.5, acd: 15, reach: 0.4, spots: 30, cprp: 16667 }),
  ],
  "2026-10": [
    row("Lux", { grp: 200, ngrp: 200, sp: 6_000_000, sov: 0.5, soe: 0.6, acd: 20, reach: 0.7, spots: 100, cprp: 30000 }),
    row("Septex", { grp: 100, ngrp: 100, sp: 2_000_000, sov: 0.25, soe: 0.2, acd: 10, reach: 0.3, spots: 40, cprp: 20000 }),
    row("Savlon Soap", { grp: 100, ngrp: 100, sp: 2_000_000, sov: 0.25, soe: 0.2, acd: 10, reach: 0.5, spots: 50, cprp: 20000 }),
    row("Dettol", { grp: 1, ngrp: 1, sp: 0, sov: 0, soe: 0 }),
  ],
}, { category: "Soap", tg: "Female 25+", pop: 60_498_000 });
const SEPTEX = cat("Septex Bar", ["Septex Bar"], ["Septex Bar"], { "2026-09": [row("Septex Bar", { grp: 10, ngrp: 10, sp: 100_000, sov: 1, soe: 1 })] });
const FREEDOM = cat("Freedom", ["Freedom"], ["Freedom", "Senora"], {
  "2026-10": [row("Freedom", { grp: 5, ngrp: 5, sp: 100_000, sov: 0.8, soe: 0.8 }), row("Senora", { grp: 1, ngrp: 1, sp: 25_000, sov: 0.2, soe: 0.2 })],
});
const DEAD = cat("Dead", ["Dead"], ["Dead"], { "2026-10": [] });

const ACI = new Set(["septex"]);
const entry = (slug: string, name: string, businessSlug: string, ownBrands: string[]) => ({ slug, name, businessSlug, ownBrands, hidden: false });
export const CATALOG = {
  atl: [entry("soap", "Savlon Soap", "toiletries", ["Savlon Soap"]), entry("septex", "Septex Bar", "toiletries", ["Septex Bar"]),
    entry("freedom", "Freedom", "hygiene", ["Freedom"]), entry("dead", "Dead", "hygiene", ["Dead"])],
  businesses: [{ slug: "toiletries", name: "Toiletries" }, { slug: "hygiene", name: "Hygiene" }],
  brandOf: (name: string) => (ACI.has(normName(name)) ? { name } : null),
};
export const SOURCES: AtlSource[] = [
  { slug: "soap", data: SOAP, fileName: "1._Soap.xlsx" },
  { slug: "septex", data: SEPTEX, fileName: "2._Septex.xlsx" },
  { slug: "freedom", data: FREEDOM, fileName: "3._Freedom.xlsx" },
  { slug: "dead", data: DEAD, fileName: "4._Dead.xlsx" },
];

export const P = (p: Partial<AtlParams> = {}): AtlParams => ({ month: null, cat: null, cmonth: null, focus: null, from: null, ...p });
export const testView = (p: Partial<AtlParams> = {}) => atlView({ sources: SOURCES, catalog: CATALOG, business: null, params: P(p) });

/** A category with n months of the given GRP for us (for the column cut and label rules). */
export function longView(n: number, grp = 10) {
  const months: Record<string, AtlRow[]> = {};
  for (let i = 0; i < n; i++) months[`${2025 + Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, "0")}`] = [row("Us", { grp, ngrp: grp, sov: 1, sp: 1 })];
  return atlView({
    sources: [{ slug: "long", data: cat("Long", ["Us"], ["Us"], months), fileName: null }],
    catalog: { ...CATALOG, atl: [entry("long", "Long", "toiletries", ["Us"])] }, business: null, params: P(),
  });
}

/** A category where two spellings in his file ("Lux", "LUX Soap") are one official brand, both on air. */
export function twoSpellingsView() {
  const months = {
    "2026-09": [row("Us", { grp: 10, ngrp: 10, sov: 0.5, sp: 3 }), row("Lux", { grp: 5, ngrp: 5, sov: 0.25, sp: 2 }), row("LUX Soap", { grp: 5, ngrp: 5, sov: 0.25, sp: 1 })],
  };
  const brandOf = (name: string) => (/^lux\b/i.test(name.trim()) ? { name: "Lux" } : CATALOG.brandOf(name));
  return atlView({
    sources: [{ slug: "two", data: cat("Two", ["Us"], ["Us", "Lux", "LUX Soap"], months), fileName: null }],
    catalog: { ...CATALOG, atl: [entry("two", "Two", "toiletries", ["Us"])], brandOf }, business: null, params: P(),
  });
}
