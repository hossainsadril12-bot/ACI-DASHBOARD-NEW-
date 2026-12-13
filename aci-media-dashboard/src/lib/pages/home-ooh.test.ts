// src/lib/pages/home-ooh.test.ts
import { beforeAll, describe, expect, it } from "vitest";
import { answerKey, hasClientFiles } from "@/lib/ingest/test-workbooks";
import type { OohSite } from "@/lib/ooh/site";
import { oohSnapshot, type HomeOohInput } from "./home-ooh";
import { oohView } from "./ooh";

const site = (o: Partial<OohSite> & { id: string }): OohSite => ({
  sl: null, location: o.id, city: "", brand: "", size: "", start: "", end: "", cost: null, vendor: "", lat: null, lng: null, photos: [], ...o,
});
const BIZ = [
  { slug: "toiletries", name: "Toiletries", hidden: false, names: [] },
  { slug: "salt", name: "Salt", hidden: false, names: [] },
  { slug: "hygiene", name: "Hygiene", hidden: false, names: [] },
];
const BRANDS: Record<string, string> = { "aci pure salt": "salt", "savlon soap": "toiletries" };
const catalog: HomeOohInput["catalog"] = {
  businesses: BIZ,
  brandOf: (n) => (BRANDS[n.trim().toLowerCase()] ? { id: 1, name: n, businessSlug: BRANDS[n.trim().toLowerCase()], hidden: false, names: [] } : null),
  businessOf: (n) => BIZ.find((b) => b.name.toLowerCase() === n.trim().toLowerCase()) ?? null,
};
const TODAY = "2026-12-03";
const input = (sites: OohSite[] | null, over: Partial<HomeOohInput> = {}): HomeOohInput => ({ sites, catalog, business: null, today: TODAY, ...over });

// Worked out by hand for 3 Dec 2026 (FY 2026-27, Jul 2026 to Jun 2027; Dec'26 has 31 days):
// a: 4 Nov to 23 Dec 2026 = 50 days, 5,00,000 = 10,000 a day. Live. Ends in 20 days. Dec'26: 23 days = 2,30,000. FY: 5,00,000.
// b: 4 May 2026 to 3 May 2027 = 365 days, 3,65,000 = 1,000 a day. Live. Ends in 151 days. Dec'26: 31,000. FY: 1 Jul to 3 May = 307 days = 3,07,000.
// c: 1 Oct 2026 to 31 Jan 2027, no cost, no pin. Live. Ends in 59 days.
// d: 1 Jan to 2 Dec 2026 = 336 days, 3,36,000 = 1,000 a day. Ended yesterday: not live, not ending. FY: 1 Jul to 2 Dec = 155 days = 1,55,000.
// e: 3 Dec 2026, one day, 1,000. Live. Ends today. Dec'26 and FY: 1,000.
// f: 1 Jan to 1 Feb 2027, cost 0. Not live. Ends in exactly 60 days (counted).
// g: ends 2 Feb 2027, 61 days away (not counted).
const a = site({ id: "a", location: "Gulshan 1", brand: "ACI Pure Salt", start: "2026-11-04", end: "2026-12-23", cost: 500000, lat: 23.79, lng: 90.41 });
const b = site({ id: "b", location: "Trishal", brand: "Savlon Soap", start: "2026-05-04", end: "2027-05-03", cost: 365000, lat: 24.5826, lng: 90.3948 });
const c = site({ id: "c", location: "Comilla Road", brand: "Mystery", start: "2026-10-01", end: "2027-01-31" });
const d = site({ id: "d", location: "Banani", brand: "ACI Pure Salt", start: "2026-01-01", end: "2026-12-02", cost: 336000, lat: 23.79, lng: 90.40 });
const e = site({ id: "e", location: "Mirpur 10", brand: "ACI Pure Salt", start: "2026-12-03", end: "2026-12-03", cost: 1000 });
const f = site({ id: "f", location: "Uttara", brand: "Savlon Soap", start: "2027-01-01", end: "2027-02-01", cost: 0 });
const g = site({ id: "g", location: "Bogura", brand: "Mystery", start: "2027-01-01", end: "2027-02-02" });
const ALL = [a, b, c, d, e, f, g];

describe("oohSnapshot (hand-made sites)", () => {
  it("no OOH sites dataset: no data, nothing else", () => {
    expect(oohSnapshot(input(null))).toEqual({
      title: "OOH snapshot · FY 2026-27", sub: "Billboard sites · contracts spread by day, BDT Mn",
      hasData: false, message: null, figures: null, ending: null, endingAll: [], map: null,
    });
  });
  it("a dataset with no sites, and a business with none, give a message in place of the figures", () => {
    expect(oohSnapshot(input([]))).toMatchObject({ hasData: true, message: "No billboard sites yet.", figures: null, ending: null, map: null });
    expect(oohSnapshot(input(ALL, { business: { slug: "hygiene", name: "Hygiene" } })))
      .toMatchObject({ hasData: true, message: "No billboard sites for Hygiene.", figures: null, ending: null, map: null });
  });
  it("all businesses: the four figures by hand", () => {
    const s = oohSnapshot(input(ALL));
    expect(s.message).toBeNull();
    expect(s.figures).toEqual([
      { label: "Sites", value: "7", sub: "3 on the map", raw: 7 },
      // a 5,00,000 + b 3,07,000 + d 1,55,000 + e 1,000 = 9,63,000.
      { label: "FY 2026-27 cost", value: "0.96", unit: "BDT Mn", sub: "contracts spread by day", raw: 0.963 },
      // Live a, b, c, e: 2,30,000 + 31,000 + 0 + 1,000 = 2,62,000.
      { label: "Running cost per month", value: "0.26", unit: "BDT Mn", sub: "Dec'26 share, 4 live sites", raw: 0.262 },
      { label: "Ending in 60 days", value: "4", sub: "sites", warn: true, raw: 4 },
    ]);
  });
  it("ending: by end date, today as 'today', 60 days counted, 61 not", () => {
    expect(oohSnapshot(input(ALL)).ending).toEqual({
      rows: [
        { id: "e", location: "Mirpur 10", brand: "ACI Pure Salt", ends: "today" },
        { id: "a", location: "Gulshan 1", brand: "ACI Pure Salt", ends: "in 20 days" },
        { id: "c", location: "Comilla Road", brand: "Mystery", ends: "in 59 days" },
        { id: "f", location: "Uttara", brand: "Savlon Soap", ends: "in 60 days" },
      ],
      more: null,
    });
  });
  it("ending: 1 day is singular; the first 6 only, then '+n more on the OOH page'; same end date sorts by location", () => {
    const soon = ["H", "G", "F", "E", "D", "C", "B", "A"].map((x) => site({ id: x, location: `Site ${x}`, end: "2026-12-04" }));
    const s = oohSnapshot(input(soon));
    expect(s.ending!.rows.map((r) => r.location)).toEqual(["Site A", "Site B", "Site C", "Site D", "Site E", "Site F"]);
    expect(s.ending!.rows[0].ends).toBe("in 1 day");
    expect(s.ending!.more).toBe("+2 more on the OOH page");
    expect(s.endingAll).toHaveLength(8); // the card shows 6, the download lists them all
    expect(s.endingAll[0]).toEqual({ location: "Site A", brand: expect.any(String), end: "2026-12-04" });
    expect(s.figures![3]).toEqual({ label: "Ending in 60 days", value: "8", sub: "sites", warn: true, raw: 8 });
  });
  it("nothing ending: count 0, not amber, no table; one live site is singular", () => {
    const s = oohSnapshot(input([b]));
    expect(s.figures![3]).toEqual({ label: "Ending in 60 days", value: "0", sub: "sites", warn: false, raw: 0 });
    expect(s.figures![2].sub).toBe("Dec'26 share, 1 live site");
    expect(s.ending).toBeNull();
  });
  it("a Business filter narrows every figure, the table and the map (Salt: a, d, e)", () => {
    const s = oohSnapshot(input(ALL, { business: { slug: "salt", name: "Salt" } }));
    expect(s.figures!.map((x) => x.value)).toEqual(["3", "0.66", "0.23", "2"]); // 6,56,000; 2,31,000; e and a
    expect(s.figures![0].sub).toBe("2 on the map");
    expect(s.ending!.rows.map((r) => r.id)).toEqual(["e", "a"]);
    expect(s.map!.pins.map((p) => p.id).sort()).toEqual(["a", "d"]);
  });
  it("a set of businesses narrows like the one business; Mystery sites (no known business) are hidden", () => {
    const s = oohSnapshot(input(ALL, { business: { slugs: ["salt"], name: "Your businesses" } }));
    expect(s.figures!.map((x) => x.value)).toEqual(["3", "0.66", "0.23", "2"]);
    expect(s.ending!.rows.map((r) => r.id)).toEqual(["e", "a"]);
    const both = oohSnapshot(input(ALL, { business: { slugs: ["salt", "toiletries"], name: "Your businesses" } }));
    expect(both.figures![0].value).toBe("5"); // a, b, d, e, f; never c or g
    expect(both.endingAll.map((x) => x.location)).not.toContain("Comilla Road");
    expect(oohSnapshot(input(ALL, { business: { slugs: ["hygiene"], name: "Your businesses" } })).message).toBe("No billboard sites for Your businesses.");
  });
  it("map: one pin per 2.3 pin, at 2.3's spot, labelled by location and brand", () => {
    const s = oohSnapshot(input(ALL));
    const v = oohView({ sites: ALL, catalog, business: null, fy: null, params: { fy: null, metric: "sites" }, today: TODAY });
    expect(s.map!.pins).toEqual(v.pins.map((p) => ({ id: p.id, x: p.x, y: p.y, label: `${p.location}, ${p.brand}` })));
    expect(s.map!.label).toBe("Map of 3 billboard sites by division. Opens OOH Media Performance.");
    const one = oohSnapshot(input([site({ id: "z", location: " Tejgaon ", brand: " ", lat: 23.76, lng: 90.39 })]));
    expect(one.map).toEqual({ pins: [expect.objectContaining({ id: "z", label: "Tejgaon" })], label: "Map of 1 billboard site by division. Opens OOH Media Performance." });
  });
  it("Sites and FY cost equal 2.3's cards for the same filter", () => {
    for (const business of [null, { slug: "salt", name: "Salt" }]) {
      const v = oohView({ sites: ALL, catalog, business, fy: null, params: { fy: null, metric: "sites" }, today: TODAY });
      const s = oohSnapshot(input(ALL, { business }));
      expect(s.figures![0].value).toBe(v.kpis.find((k) => k.id === "sites")!.value);
      expect(s.figures![1].value).toBe(v.kpis.find((k) => k.id === "fycost")!.value);
    }
  });
});

describe.skipIf(!hasClientFiles)("oohSnapshot on his master sheet", () => {
  // His 40 sites from the answer key (= the master sheet). Read in beforeAll, which a skipped block never runs.
  let sites: OohSite[] = [];
  beforeAll(() => {
    const key = Object.values(answerKey<Record<string, Record<string, unknown>>>("sites.json"));
    sites = key.map((k, i) => site({
      id: `k${i}`, sl: k.sl === "" ? null : Number(k.sl), location: String(k.location), brand: String(k.brand), start: String(k.start), end: String(k.end),
      cost: k.cost === "" ? null : Number(k.cost), lat: k.lat === "" ? null : Number(k.lat), lng: k.lng === "" ? null : Number(k.lng),
    }));
  });

  // The cost rule, by hand.
  const DAY = 86_400_000;
  const utc = (x: string) => { const [y, m, dd] = x.split("-").map(Number); return Date.UTC(y, m - 1, dd); };
  const span = (from: string, to: string) => Math.round((utc(to) - utc(from)) / DAY) + 1; // both dates count
  const iso = /^\d{4}-\d{2}-\d{2}$/;
  const ok = (s: OohSite) => iso.test(s.start) && iso.test(s.end) && s.end >= s.start;
  const perDay = (s: OohSite) => (ok(s) && s.cost !== null && s.cost > 0 ? s.cost / span(s.start, s.end) : 0);
  const inside = (s: OohSite, lo: string, hi: string) => { const x = s.start > lo ? s.start : lo, y = s.end < hi ? s.end : hi; return ok(s) && y >= x ? span(x, y) : 0; };
  const mn2 = (taka: number) => (taka / 1e6).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  it("Sites, FY 2026-27 cost, Dec'26 running cost and the ending count, by hand on 3 Dec 2026", () => {
    const s = oohSnapshot(input(sites));
    const fy = sites.reduce((t, x) => t + perDay(x) * inside(x, "2026-07-01", "2027-06-30"), 0);
    const live = sites.filter((x) => ok(x) && x.start <= TODAY && TODAY <= x.end);
    const run = live.reduce((t, x) => t + perDay(x) * inside(x, "2026-12-01", "2026-12-31"), 0);
    const ending = sites.filter((x) => iso.test(x.end) && x.end >= TODAY && span(TODAY, x.end) - 1 <= 60);
    expect(s.figures!.map((x) => x.value)).toEqual(["40", mn2(fy), mn2(run), String(ending.length)]);
    expect(s.figures![2].sub).toBe(`Dec'26 share, ${live.length} live ${live.length === 1 ? "site" : "sites"}`);
    const pinned = sites.filter((x) => x.lat !== null && x.lng !== null).length; // his pins are all inside Bangladesh
    expect(s.figures![0].sub).toBe(`${pinned} on the map`);
    expect(s.map!.pins).toHaveLength(pinned);
    expect(s.ending?.rows.length ?? 0).toBe(Math.min(6, ending.length));
  });
});
