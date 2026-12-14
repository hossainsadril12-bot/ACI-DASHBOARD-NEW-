import { describe, expect, it } from "vitest";
import type { AtlCategory, AtlRow } from "@/lib/ingest/readers/atl";
import { applyCompetitors, categoryCompetitors, type CompetitorRule } from "./atl-competitors";

const row = (b: string, o: Partial<AtlRow> = {}): AtlRow => ({ b, grp: 0, acd: 0, ngrp: 0, sp: 0, sov: 0, soe: 0, reach: 0, spots: 0, cprp: 0, ...o });
const data = (brands: string[], months: Record<string, AtlRow[]>): AtlCategory =>
  ({ name: "Soap", biz: "", title: "Soap", category: "", tg: "", pop: 0, own: ["Savlon Soap"], brands, months });
const rule = (name: string, names: string[], o: Partial<CompetitorRule> = {}): CompetitorRule =>
  ({ atlSlug: "soap", name, hidden: false, skippedAt: null, names: [name, ...names], ...o });
const OWN = new Set(["savlon soap"]);

const SOAP = data(["Savlon Soap", "Lux", "LUX Soap", "Junk Row"], {
  "2026-10": [
    row("Savlon Soap", { grp: 100, ngrp: 100, sp: 2_000_000, sov: 0.25 }),
    row("Lux", { grp: 30, ngrp: 20, sp: 600_000, sov: 0.1, soe: 0.15, acd: 10, reach: 0.4, spots: 10, cprp: 1 }),
    row("Junk Row", { grp: 5, ngrp: 5, sp: 50_000, sov: 0.05 }),
    row("LUX Soap", { grp: 10, ngrp: 30, sp: 400_000, sov: 0.2, soe: 0.05, acd: 30, reach: 0.6, spots: 5, cprp: 2 }),
  ],
});

describe("applyCompetitors", () => {
  it("no rules: the data is returned as is", () => {
    const out = applyCompetitors(SOAP, OWN, []);
    expect(out.data).toBe(SOAP);
    expect([...out.hidden]).toEqual([]);
  });

  it("a skipped competitor's rows are gone, by any spelling, from every month and from brands", () => {
    const out = applyCompetitors(SOAP, OWN, [rule("Junk", ["junk row"], { skippedAt: new Date("2026-12-01") })]);
    expect(out.data.months["2026-10"].map((r) => r.b)).toEqual(["Savlon Soap", "Lux", "LUX Soap"]);
    expect(out.data.brands).toEqual(["Savlon Soap", "Lux", "LUX Soap"]);
  });

  it("a renamed competitor is shown under its shown name; the old spelling still matches", () => {
    const out = applyCompetitors(SOAP, OWN, [rule("Junk Fixed", ["Junk Row"])]);
    expect(out.data.months["2026-10"].map((r) => r.b)).toEqual(["Savlon Soap", "Lux", "Junk Fixed", "LUX Soap"]);
    expect(out.data.brands).toEqual(["Savlon Soap", "Lux", "LUX Soap", "Junk Fixed"]);
    expect(out.data.months["2026-10"][2]).toEqual(row("Junk Fixed", { grp: 5, ngrp: 5, sp: 50_000, sov: 0.05 }));
  });

  it("two spellings in one month become one row at the first one's place: sums, largest reach, GRP-weighted ACD, CPRP = spend / NGRP", () => {
    const out = applyCompetitors(SOAP, OWN, [rule("Lux", ["lux soap"])]);
    const rows = out.data.months["2026-10"];
    expect(rows.map((r) => r.b)).toEqual(["Savlon Soap", "Lux", "Junk Row"]);
    expect(rows[1]).toEqual({ b: "Lux", grp: 40, ngrp: 50, sp: 1_000_000, sov: 0.3, soe: 0.2, spots: 15, reach: 0.6, acd: 15, cprp: 20_000 });
    expect(out.data.brands).toEqual(["Savlon Soap", "Lux", "Junk Row"]);
  });

  it("a merged row with no NGRP has CPRP 0 and with no GRP has ACD 0", () => {
    const d = data(["A", "B"], { "2026-10": [row("A", { sp: 10, acd: 5 }), row("B", { sp: 20, acd: 7 })] });
    expect(applyCompetitors(d, OWN, [rule("A", ["B"])]).data.months["2026-10"]).toEqual([row("A", { sp: 30 })]);
  });

  it("our own brand with the same spelling is never touched", () => {
    const out = applyCompetitors(SOAP, OWN, [rule("Other Name", ["savlon soap"], { skippedAt: new Date(), hidden: true })]);
    expect(out.data.months["2026-10"][0]).toEqual(SOAP.months["2026-10"][0]);
    expect(out.data.brands).toContain("Savlon Soap");
    expect(out.data.own).toEqual(["Savlon Soap"]);
    const named = applyCompetitors(SOAP, OWN, [rule("Savlon Soap", [], { hidden: true })]);
    expect([...named.hidden]).toEqual([]);
  });

  it("a competitor whose shown name is one of our brands keeps its file spelling: never merged into ours", () => {
    const d = data(["Savlon Soap", "Savlon Sop"], {
      "2026-10": [row("Savlon Soap", { grp: 100, sov: 0.6 }), row("Savlon Sop", { grp: 10, sov: 0.4 })],
    });
    const out = applyCompetitors(d, OWN, [rule("Savlon Soap", ["Savlon Sop"])]);
    expect(out.data.months["2026-10"]).toEqual([row("Savlon Soap", { grp: 100, sov: 0.6 }), row("Savlon Sop", { grp: 10, sov: 0.4 })]);
    expect(out.data.brands).toEqual(["Savlon Soap", "Savlon Sop"]);
  });

  it("hidden competitors: their shown names (normName) come back; rows stay; skipped ones are not listed", () => {
    const out = applyCompetitors(SOAP, OWN, [rule("LUX", ["lux soap"], { hidden: true }), rule("Junk", ["Junk Row"], { hidden: true, skippedAt: new Date() })]);
    expect([...out.hidden]).toEqual(["lux"]);
    expect(out.data.months["2026-10"].map((r) => r.b)).toEqual(["Savlon Soap", "LUX"]);
  });

  it("does not change the data it was given", () => {
    const before = JSON.stringify(SOAP);
    applyCompetitors(SOAP, OWN, [rule("Lux", ["lux soap"]), rule("Junk", ["Junk Row"], { skippedAt: new Date() })]);
    expect(JSON.stringify(SOAP)).toBe(before);
  });
});

describe("categoryCompetitors", () => {
  const all = [
    { ...rule("Lux", ["LUX Soap"]), id: 1 },
    { ...rule("Savlon  soap", []), id: 2 }, // later renamed onto our brand (the Change dialog added it to ours)
    // Only that spelling's rows turn ours; its own rows stay on the ATL page, so the admin must still manage it here.
    { ...rule("Dettol", ["savlon fresh"]), id: 3 },
    { ...rule("Junk", [], { skippedAt: new Date() }), id: 4 },
    { ...rule("Lifebuoy", []), atlSlug: "spice", id: 5 },
  ];
  it("the category's live competitors: not skipped, not another category's, none whose shown name is ours", () => {
    expect(categoryCompetitors(all, "soap", ["Savlon Soap", " Savlon FRESH "]).map((c) => c.id)).toEqual([1, 3]);
    expect(categoryCompetitors(all, "soap", ["Other"]).map((c) => c.id)).toEqual([1, 2, 3]); // positive control
  });
});
