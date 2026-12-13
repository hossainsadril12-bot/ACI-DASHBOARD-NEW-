import { beforeAll, describe, expect, it } from "vitest";
import { answerKey, clientFile, hasClientFiles } from "@/lib/ingest/test-workbooks";
import { openWorkbook } from "@/lib/ingest/workbook";
import { readFy } from "@/lib/ingest/readers/fy";
import type { OohSite } from "@/lib/ooh/site";
import type { FyRow } from "@/lib/ingest/readers/fy";
import { DASH, NO_DATES, NONE, OTHER, oohView, parseOohParams, type OohInput } from "./ooh";

const site = (o: Partial<OohSite> & { id: string }): OohSite => ({
  sl: null, location: o.id, city: "", brand: "", size: "", start: "", end: "", cost: null, vendor: "", lat: null, lng: null, photos: [], ...o,
});
const BRANDS: Record<string, string> = { "aci pure salt": "salt", "savlon soap": "toiletries" };
const catalog: OohInput["catalog"] = {
  businesses: [{ slug: "toiletries", name: "Toiletries", hidden: false, names: [] }, { slug: "salt", name: "Salt", hidden: false, names: [] }],
  brandOf: (n) => (BRANDS[n.trim().toLowerCase()] ? { id: 1, name: n, businessSlug: BRANDS[n.trim().toLowerCase()], hidden: false, names: [] } : null),
  businessOf: (n) => [{ slug: "toiletries", name: "Toiletries", hidden: false, names: [] }, { slug: "salt", name: "Salt", hidden: false, names: [] }].find((b) => b.name.toLowerCase() === n.trim().toLowerCase()) ?? null,
};
const base = (sites: OohSite[], extra: Partial<OohInput> = {}): OohInput => ({
  sites, catalog, business: null, fy: null, params: { fy: null, metric: "sites" }, today: "2026-12-02", ...extra,
});

describe("parseOohParams", () => {
  it("allows only known values", () => {
    expect(parseOohParams({ fy: "2025", metric: "cost" })).toEqual({ fy: 2025, metric: "cost" });
    expect(parseOohParams({ fy: "abc", metric: "x" })).toEqual({ fy: null, metric: "sites" });
    expect(parseOohParams({ fy: ["2026", "2025"] })).toEqual({ fy: 2026, metric: "sites" });
    expect(parseOohParams({ fy: "1999" })).toEqual({ fy: null, metric: "sites" }); // outside 2020–2099
  });
});

describe("oohView (hand-made sites)", () => {
  const a = site({ id: "a", sl: 2, location: "Trishal", brand: "ACI Pure Salt", start: "2026-05-04", end: "2027-05-03", cost: 326094, lat: 24.5826, lng: 90.3948 });
  const b = site({ id: "b", sl: 1, location: "Gulshan", brand: "Savlon Soap", start: "2026-12-01", end: "2026-12-31", cost: 31000, lat: 23.79, lng: 90.41 });
  const c = site({ id: "c", sl: null, location: "No pin", brand: "Mystery", cost: 5000 });
  const v = oohView(base([a, b, c]));

  it("defaults to the current FY and offers every FY the sites touch", () => {
    expect(v.fyStart).toBe(2026);
    expect(v.fyLabel).toBe("FY 2026-27");
    expect(v.fyOptions.map((o) => o.value)).toEqual([2026, 2025]);
  });
  it("KPIs: sites, live today, FY cost", () => {
    const k = Object.fromEntries(v.kpis.map((x) => [x.id, x]));
    expect(k.sites.value).toBe("3");
    expect(k.sites.note).toBe("2 on the map");
    expect(k.live.value).toBe("2"); // a and b cover 2026-12-02
    // FY 2026-27: a = 326094/365×307; b = all 31000 (31 days in Dec'26); c cannot spread.
    const fy = (326094 / 365) * 307 + 31000;
    expect(k.fycost.value).toBe((fy / 1e6).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
    expect(k.spend.value).toBe("–");
    expect(k.spend.note).toBe("No FY spend report yet");
  });
  it("every KPI carries the figure its text shows, unrounded (null for a dash)", () => {
    const k = Object.fromEntries(v.kpis.map((x) => [x.id, x]));
    expect([k.sites.raw, k.live.raw]).toEqual([3, 2]);
    expect(k.fycost.raw).toBeCloseTo(((326094 / 365) * 307 + 31000) / 1e6, 6);
    expect([k.spend.raw, k.share.raw]).toEqual([null, null]);
  });
  it("divisions: pins counted where they are; the site without a pin only in the total", () => {
    const mym = v.divisions.find((d) => d.name === "Mymensingh")!;
    const dhk = v.divisions.find((d) => d.name === "Dhaka")!;
    expect([mym.sites, dhk.sites]).toEqual([1, 1]);
    expect(v.total.sites).toBe(3);
    expect(v.noPin).toEqual({ count: 1, text: "1 site has no map pin yet: No pin" });
    expect(v.pins.map((p) => p.id).sort()).toEqual(["a", "b"]);
    expect(v.divisions[0].sites).toBeGreaterThanOrEqual(v.divisions[7].sites);
  });
  it("a pin outside Bangladesh is named separately from a site with no pin", () => {
    const out = site({ id: "o", location: "Kolkata", brand: "ACI Pure Salt", lat: 22.57, lng: 87.5 });
    const far = site({ id: "f", location: "Delhi", brand: "ACI Pure Salt", lat: 28.6, lng: 77.2 });
    const one = oohView(base([c, out]));
    expect(one.noPin).toEqual({ count: 2, text: "1 site has no map pin yet: No pin; 1 site has a map pin outside Bangladesh: Kolkata" });
    expect(one.pins).toEqual([]);
    const many = oohView(base([out, far, site({ id: "x", location: "Paris", lat: 48.8, lng: 2.3 }), site({ id: "y", location: "Rome", lat: 41.9, lng: 12.5 })]));
    expect(many.noPin.text).toBe("4 sites have map pins outside Bangladesh: Kolkata, Delhi, Paris +1 more");
  });
  it("cost by month: Dec'26 holds b's whole cost plus a's 31 days; site c is named in the footnote", () => {
    const dec = v.costByMonth.columns.find((col) => col.label === "Dec'26")!;
    expect(dec.total).toBeCloseTo(((326094 / 365) * 31 + 31000) / 1e6, 6);
    expect(dec.values.salt).toBeCloseTo((326094 / 365) * 31 / 1e6, 6);
    expect(dec.values.toiletries).toBeCloseTo(31000 / 1e6, 6);
    expect(v.costByMonth.unspread).toBe("1 site has a cost but no valid start and end date, so it can't be spread over months: No pin");
  });
  it("sites table: SL order with blank last; whole BDT; Live pill; Not on map", () => {
    expect(v.sites.map((s) => s.id)).toEqual(["b", "a", "c"]);
    const ra = v.sites.find((s) => s.id === "a")!;
    expect(ra.costText).toBe("3,26,094"); // whole taka, en-IN lakh grouping (formatTaka), as 5.4
    expect(ra.perMonthText).toBe(Math.round(326094 / 12).toLocaleString("en-IN"));
    expect(ra.period).toBe("2026-05-04 → 2027-05-03");
    expect(ra.live).toBe(true);
    expect(ra.business).toBe("Salt");
    expect(ra.division).toBe("Mymensingh");
    const rc = v.sites.find((s) => s.id === "c")!;
    expect([rc.business, rc.division, rc.perMonthText, rc.pinText]).toEqual(["–", null, "no dates", ""]);
  });
  it("latitude and longitude texts come from the builder: 4 decimals, empty without a pin", () => {
    const ra = v.sites.find((s) => s.id === "a")!;
    expect(ra.latText).toBe(ra.pinText.split(", ")[0]);
    expect(ra.lngText).toBe(ra.pinText.split(", ")[1]);
    expect(ra.latText).toMatch(/^\d+\.\d{4}$/);
    const rc = v.sites.find((s) => s.id === "c")!;
    expect([rc.latText, rc.lngText]).toEqual(["", ""]);
  });
  it("exports the dash and no-dates texts the table compares against", () => {
    expect(DASH).toBe("–");
    expect(NO_DATES).toBe("no dates");
    expect(v.sites.find((s) => s.id === "c")!.perMonthText).toBe(NO_DATES);
  });
  it("the Business filter keeps only that business's sites", () => {
    const s = oohView(base([a, b, c], { business: { slug: "salt", name: "Salt" } }));
    expect(s.sites.map((x) => x.id)).toEqual(["a"]);
    expect(s.total.sites).toBe(1);
  });
  it("a set of businesses keeps only the set's sites; a site with no known business (c) is hidden", () => {
    const s = oohView(base([a, b, c], { business: { slugs: ["salt", "toiletries"], name: "Your businesses" } }));
    expect(s.sites.map((x) => x.id)).toEqual(["b", "a"]);
    expect(s.total.sites).toBe(2);
    expect(s.costByMonth.series.map((x) => x.key)).not.toContain(NONE);
    expect(oohView(base([a, b, c], { business: { slugs: ["salt"], name: "Your businesses" } })).sites.map((x) => x.id)).toEqual(["a"]);
  });
  it("an FY outside the options falls back to the current FY", () => {
    expect(oohView(base([a], { params: { fy: 2031, metric: "cost" } })).fyStart).toBe(2026);
  });
  it("empty", () => {
    const e = oohView(base([]));
    expect(e.empty).toBe(true);
    expect(e.sites).toEqual([]);
  });
});

describe("oohView site status", () => {
  it("is live, upcoming, ended or nodates by the period against today", () => {
    const v = oohView(base([
      site({ id: "l", start: "2026-05-04", end: "2027-05-03" }),
      site({ id: "u", start: "2027-01-01", end: "2027-06-30" }),
      site({ id: "e", start: "2026-01-01", end: "2026-06-30" }),
      site({ id: "n" }),
    ]));
    const by = Object.fromEntries(v.sites.map((s) => [s.id, s.status]));
    expect(by).toEqual({ l: "live", u: "upcoming", e: "ended", n: "nodates" });
  });
});

describe("oohView texts and rules (hand-made)", () => {
  const dec = { start: "2026-12-01", end: "2026-12-31" };
  const DHAKA = { lat: 23.79, lng: 90.41 };
  const CTG = { lat: 22.3569, lng: 91.7832 };

  it("footnotes use the plural and name three sites then +n more", () => {
    const five = ["p1", "p2", "p3", "p4", "p5"].map((id) => site({ id, cost: 1000 }));
    const v = oohView(base(five));
    expect(v.noPin).toEqual({ count: 5, text: "5 sites have no map pin yet: p1, p2, p3 +2 more" });
    expect(v.costByMonth.unspread).toBe("5 sites have a cost but no valid start and end date, so they can't be spread over months: p1, p2, p3 +2 more");
    const four = oohView(base(five.slice(0, 4)));
    expect(four.noPin.text).toBe("4 sites have no map pin yet: p1, p2, p3 +1 more");
  });

  describe("divisions", () => {
    const a = site({ id: "a", location: "Trishal", brand: "ACI Pure Salt", start: "2026-05-04", end: "2027-05-03", cost: 326094, lat: 24.5826, lng: 90.3948 });
    const b = site({ id: "b", location: "Gulshan", brand: "Savlon Soap", ...dec, cost: 31000, ...DHAKA });
    const d = site({ id: "d", location: "Banani", brand: "Savlon Soap", ...dec, cost: 2000000, ...DHAKA });
    const e = site({ id: "e", location: "Agrabad", brand: "Leona", ...CTG });
    const byCost = oohView(base([a, b, d, e], { params: { fy: null, metric: "cost" } }));
    const bySites = oohView(base([a, b, d, e], { params: { fy: null, metric: "sites" } }));
    const rest = ["Barishal", "Khulna", "Rajshahi", "Rangpur", "Sylhet"];

    it("cost metric: largest FY cost first, then sites, then name; text in Mn or a dash", () => {
      expect(byCost.divisions.map((x) => x.name)).toEqual(["Dhaka", "Mymensingh", "Chattogram", ...rest]);
      expect(byCost.divisions.map((x) => x.metricText)).toEqual(["2.03 Mn", "0.27 Mn", "–", "–", "–", "–", "–", "–"]);
      expect(byCost.divisions[0].fyMn).toBeCloseTo(2.031, 6);
    });
    it("sites metric: most sites first, ties by name; '1 site' / 'N sites' / a dash", () => {
      expect(bySites.divisions.map((x) => x.name)).toEqual(["Dhaka", "Chattogram", "Mymensingh", ...rest]);
      expect(bySites.divisions.map((x) => x.metricText)).toEqual(["2 sites", "1 site", "1 site", "–", "–", "–", "–", "–"]);
    });
    it("share is the whole-percent part of the FY cost, or a dash", () => {
      const sh = Object.fromEntries(byCost.divisions.map((x) => [x.name, x.share]));
      // Dhaka 2.031 of 2.305276 Mn = 88.1%; Mymensingh 11.9%; Chattogram has no cost.
      expect([sh.Dhaka, sh.Mymensingh, sh.Chattogram, sh.Sylhet]).toEqual(["88%", "12%", "–", "–"]);
    });
    it("brands: two most-sited joined, ties by name; topBrands up to 4; counts ignore case and spacing", () => {
      const mk = (id: string, brand: string) => site({ id, brand, ...DHAKA });
      const v = oohView(base([
        mk("1", "savlon soap"), mk("2", "Savlon  Soap"), mk("3", "SAVLON SOAP"), mk("4", "ACI Pure Salt / Leona"), mk("5", "ACI Pure Salt"),
        mk("6", "Zeta"), mk("7", "Alpha"),
      ]));
      const dhk = v.divisions.find((x) => x.name === "Dhaka")!;
      expect(dhk.topBrands).toEqual([
        { brand: "savlon soap", sites: 3 }, { brand: "ACI Pure Salt", sites: 2 }, { brand: "Alpha", sites: 1 }, { brand: "Leona", sites: 1 },
      ]);
      expect(dhk.brands).toBe("savlon soap · ACI Pure Salt");
      expect(v.divisions.find((x) => x.name === "Sylhet")!.brands).toBe("–");
    });
  });

  describe("sites table and cost by month", () => {
    const a = site({ id: "a", sl: 2, location: "Trishal", brand: "ACI Pure Salt", start: "2026-05-04", end: "2027-05-03", cost: 326094, lat: 24.5826, lng: 90.3948 });
    const b = site({ id: "b", sl: 1, location: "Gulshan", brand: "Savlon Soap", ...dec, cost: 31000, ...DHAKA });
    const c = site({ id: "c", location: "No pin", brand: "Mystery", cost: 5000 });

    it("fyText is the whole-BDT share in the chosen FY; empty when it cannot spread", () => {
      const v = oohView(base([a, b, c]));
      const t = Object.fromEntries(v.sites.map((s) => [s.id, s.fyText]));
      expect(t).toEqual({ a: "2,74,276", b: "31,000", c: "" }); // a = 326094/365×307 = 274276.3
    });
    it("business rows carry label, Mn and whole-percent share; 'No business' appears only when a site has none", () => {
      const v = oohView(base([a, b, c]));
      expect(v.costByMonth.series).toEqual([
        { key: "toiletries", label: "Toiletries", index: 0 }, { key: "salt", label: "Salt", index: 1 }, { key: "none", label: "No business", index: 2 },
      ]);
      const rows = v.costByMonth.businesses;
      expect(rows.map((r) => [r.key, r.label, r.share])).toEqual([["toiletries", "Toiletries", "10%"], ["salt", "Salt", "90%"], [NONE, "No business", "0%"]]);
      expect(NONE).toBe("none");
      expect(rows[0].mn).toBeCloseTo(0.031, 6);
      expect(rows[1].mn).toBeCloseTo(0.274276, 6);
      expect(rows[2].mn).toBe(0);
      expect(v.costByMonth.totalMn).toBeCloseTo(0.305276, 6);
      const without = oohView(base([a, b]));
      expect(without.costByMonth.series.map((x) => x.key)).toEqual(["toiletries", "salt"]);
    });
  });

  describe("FY spend part (hand-made FY rows)", () => {
    const row = (biz: string, b: string, med: string, m: number[], py = 0): FyRow => ({ biz, b, med, m: [...m, ...Array(12 - m.length).fill(0)], py });
    const rows: FyRow[] = [
      row("Salt", "ACI Pure Salt", "OOH", [1, 2], 3),
      row("Toiletries", "Savlon Soap", "OOH", [0.5, 0.5], 1),
      row("Toiletries", "Leona", "OOH", [0.25, 0.25]),
      row("Salt", "Brand D", "OOH", [0.1, 0.1]),
      row("Salt", "Brand E", "OOH", [0.05, 0.05]),
      row("Salt", "ACI Pure Salt", "TV", [6, 6]),
    ];
    const site1 = site({ id: "s", brand: "ACI Pure Salt", ...DHAKA });
    const v = oohView(base([site1], { fy: { rows, fyStart: 2026 } }));
    const k = Object.fromEntries(v.kpis.map((x) => [x.id, x]));

    it("spend and share KPI texts", () => {
      expect(k.spend.value).toBe("4.80");
      expect(k.spend.note).toBe("Jul–Aug'26 · FY media spend report");
      expect(k.share.value).toBe("28.6%"); // 4.8 of 16.8
      expect(k.share.note).toBe("FY 2025-26 OOH: 4.00 Mn");
    });
    it("FY labels are in one form with the page's own", () => {
      expect(v.fyLabel).toBe("FY 2026-27");
      expect(v.spend!.fyLabel).toBe("FY 2026-27");
      expect(v.spend!.lastFyLabel).toBe("FY 2025-26");
    });
    it("bars largest first; monthly stacks cover reported months, the 4th and later brands join 'Other brands'", () => {
      expect(v.spend!.bars.map((x) => [x.name, x.value, x.py])).toEqual([
        ["ACI Pure Salt", 3, 3], ["Savlon Soap", 1, 1], ["Leona", 0.5, 0], ["Brand D", 0.2, 0], ["Brand E", 0.1, 0],
      ]);
      expect(v.spend!.series).toEqual(["ACI Pure Salt", "Savlon Soap", "Leona", OTHER]);
      expect(OTHER).toBe("Other brands");
      expect(v.spend!.monthly).toEqual([
        { label: "Jul'26", values: { "ACI Pure Salt": 1, "Savlon Soap": 0.5, Leona: 0.25, "Other brands": 0.15 }, total: 1.9 },
        { label: "Aug'26", values: { "ACI Pure Salt": 2, "Savlon Soap": 0.5, Leona: 0.25, "Other brands": 0.15 }, total: 2.9 },
      ]);
    });
    it("with up to 3 OOH brands there is no 'Other brands'; the Business filter limits spend and share", () => {
      const f = oohView(base([site1], { business: { slug: "toiletries", name: "Toiletries" }, fy: { rows, fyStart: 2026 } }));
      const fk = Object.fromEntries(f.kpis.map((x) => [x.id, x]));
      expect(fk.spend.value).toBe("1.50");
      expect(fk.share.value).toBe("100.0%");
      expect(f.spend!.series).toEqual(["Savlon Soap", "Leona"]);
      expect(f.spend!.bars.reduce((s, x) => s + x.value, 0)).toBeCloseTo(1.5, 6);
    });
  });
});

describe("oohView carry-overs (hand-made)", () => {
  const DHAKA = { lat: 23.79, lng: 90.41 };
  const dec = { start: "2026-12-01", end: "2026-12-31" };

  describe("Not on map row", () => {
    // Dhaka 31,000 (all Dec'26 days, in FY 2026-27); Mymensingh 326,094 (307 of 365 days in FY 2026-27);
    // no pin 5,000 with Dec'26 dates (all 31 days); outside Bangladesh (Kolkata) 62,000 with Dec'26 dates.
    const dhaka = site({ id: "d", brand: "Savlon Soap", ...dec, cost: 31000, ...DHAKA });
    const mym = site({ id: "m", brand: "ACI Pure Salt", start: "2026-05-04", end: "2027-05-03", cost: 326094, lat: 24.5826, lng: 90.3948 });
    const nopin = site({ id: "n", location: "No pin", ...dec, cost: 5000 });
    const kolkata = site({ id: "k", location: "Kolkata", ...dec, cost: 62000, lat: 22.57, lng: 87.5 });
    const v = oohView(base([dhaka, mym, nopin, kolkata]));
    // FY 2026-27 cost of all four: 31,000 + 326,094/365*307 + 5,000 + 62,000.
    const fyAll = 31000 + (326094 / 365) * 307 + 5000 + 62000;

    it("holds the sites with no pin and the pins outside Bangladesh, with their live, contract and FY figures", () => {
      expect(v.notOnMap).toEqual({ sites: 2, live: 2, contractMn: 0.067, fyMn: 0.067, share: `${Math.round((67000 / fyAll) * 100)}%` });
      expect(v.notOnMap!.share).toBe("18%"); // 67,000 / 372,277 = 17.997
    });
    it("the 8 division rows plus Not on map add up to the Total for sites, contract and FY", () => {
      const rows = v.divisions;
      expect(rows).toHaveLength(8);
      const add = (f: (r: { sites: number; contractMn: number; fyMn: number }) => number) => [...rows, v.notOnMap!].reduce((a, r) => a + f(r), 0);
      expect(add((r) => r.sites)).toBe(4);
      expect(add((r) => r.sites)).toBe(v.total.sites);
      expect(add((r) => r.contractMn)).toBeCloseTo((31000 + 326094 + 5000 + 62000) / 1e6, 6);
      expect(add((r) => r.contractMn)).toBeCloseTo(v.total.contractMn, 6);
      expect(add((r) => r.fyMn)).toBeCloseTo(fyAll / 1e6, 6);
      expect(add((r) => r.fyMn)).toBeCloseTo(v.total.fyMn, 6);
    });
    it("is null when every site is on the map", () => {
      expect(oohView(base([dhaka, mym])).notOnMap).toBeNull();
      expect(oohView(base([])).notOnMap).toBeNull();
    });
    it("without any cost in the FY the share is a dash", () => {
      expect(oohView(base([site({ id: "z" })])).notOnMap).toEqual({ sites: 1, live: 0, contractMn: 0, fyMn: 0, share: DASH });
    });
    it("follows the Business filter like every other row", () => {
      const salt = oohView(base([dhaka, mym, site({ id: "q", brand: "ACI Pure Salt", cost: 100 })], { business: { slug: "salt", name: "Salt" } }));
      expect(salt.notOnMap).toEqual({ sites: 1, live: 0, contractMn: 0.0001, fyMn: 0, share: DASH });
    });
  });

  describe("Task 1 gaps", () => {
    it("hasPin: a site with a pin is on the map and a site missing either coordinate is not", () => {
      const v = oohView(base([
        site({ id: "p", ...DHAKA }),
        site({ id: "half", lat: 23.79, lng: null }),
        site({ id: "none" }),
      ]));
      expect(v.sites.find((s) => s.id === "p")!.pin).toEqual({ lat: 23.79, lng: 90.41 });
      expect(v.sites.find((s) => s.id === "half")!.pin).toBeNull();
      expect(v.sites.find((s) => s.id === "none")!.pin).toBeNull();
      expect(v.pins.map((x) => x.id)).toEqual(["p"]);
      expect(v.noPin.count).toBe(2);
    });
    it("city passes through to the site row", () => {
      const v = oohView(base([site({ id: "c1", city: "Sylhet", ...DHAKA })]));
      expect(v.sites[0].city).toBe("Sylhet");
    });
    it("a leap-day contract: 2028-02-28 to 2028-03-02 is 4 days, 2 in Feb'28 (28 and 29) and 2 in Mar'28", () => {
      // 400,000 / 4 days = 100,000 a day; Feb'28 = 200,000, Mar'28 = 200,000; all inside FY 2027-28.
      const leap = site({ id: "l", brand: "ACI Pure Salt", start: "2028-02-28", end: "2028-03-02", cost: 400000, ...DHAKA });
      const v = oohView(base([leap], { params: { fy: 2027, metric: "sites" }, today: "2028-02-29" }));
      expect(v.fyStart).toBe(2027);
      const col = (label: string) => v.costByMonth.columns.find((c) => c.label === label)!;
      expect(col("Feb'28").total).toBeCloseTo(0.2, 6);
      expect(col("Mar'28").total).toBeCloseTo(0.2, 6);
      expect(v.total.fyMn).toBeCloseTo(0.4, 6);
      expect(v.sites[0].live).toBe(true); // 2028-02-29 is inside the period
      expect(v.sites[0].fyText).toBe("4,00,000");
    });
    it("zero or negative cost is not spread: no per-month figure, no FY share, no month column value", () => {
      const zero = site({ id: "z", ...dec, cost: 0, ...DHAKA });
      const neg = site({ id: "g", ...dec, cost: -1000, ...DHAKA });
      const v = oohView(base([zero, neg]));
      for (const id of ["z", "g"]) {
        const r = v.sites.find((s) => s.id === id)!;
        expect([r.perMonthText, r.fyText]).toEqual(["", ""]);
      }
      expect(v.total.fyMn).toBe(0);
      expect(v.costByMonth.empty).toBe(true);
      expect(v.costByMonth.unspread).toBe("");
    });
  });

  describe("credit note", () => {
    const row = (b: string, m: number[]): FyRow => ({ biz: "Salt", b, med: "OOH", m: [...m, ...Array(12 - m.length).fill(0)], py: 0 });
    const s1 = site({ id: "s", brand: "ACI Pure Salt", ...DHAKA });
    const withRows = (rows: FyRow[]) => oohView(base([s1], { fy: { rows, fyStart: 2026 } })).spend!;

    it("bars keep only lines above 0; hand-made negative lines are counted in the note", () => {
      // Brand A +2.00 (1.5 + 0.5); Brand B -0.75 (-1 + 0.25); Brand C -0.5 (-0.5 + 0). Credits: 0.75 + 0.5 = 1.25.
      const sp = withRows([row("Brand A", [1.5, 0.5]), row("Brand B", [-1, 0.25]), row("Brand C", [-0.5, 0])]);
      expect(sp.bars.map((b) => b.name)).toEqual(["Brand A"]);
      expect(sp.creditNote).toBe("Includes credits of 1.25 Mn not shown as bars.");
    });
    it("no note when no line is negative", () => {
      expect(withRows([row("Brand A", [1, 1])]).creditNote).toBe("");
    });
    it("a line that nets to exactly 0 is neither a bar nor a credit", () => {
      // Last year's figure keeps the line in the FY report's OOH lines, so it reaches the bars and credits here.
      const sp = withRows([row("Brand A", [1, 1]), { ...row("Brand Z", [0.5, -0.5]), py: 2 }]);
      expect(sp.bars.map((b) => b.name)).toEqual(["Brand A"]);
      expect(sp.creditNote).toBe("");
    });
    it("a credit that rounds to 0.00 Mn has no note", () => {
      expect(withRows([row("Brand A", [1, 1]), row("Brand Y", [-0.004])]).creditNote).toBe("");
      // Positive control: 0.005 rounds to 0.01.
      expect(withRows([row("Brand A", [1, 1]), row("Brand Y", [-0.005])]).creditNote).toBe("Includes credits of 0.01 Mn not shown as bars.");
    });
    it("when every line is a credit there are no bars, and the note still says how much", () => {
      const sp = withRows([row("Brand B", [-1, 0.25]), row("Brand C", [-0.5])]);
      expect(sp.bars).toEqual([]);
      expect(sp.creditNote).toBe("Includes credits of 1.25 Mn not shown as bars.");
    });
  });
});

describe.skipIf(!hasClientFiles)("oohView on his master sheet and FY report", () => {
  // His 40 sites from the answer key (= the master sheet, see readers/ooh-sites.test.ts), and his FY report. Read in
  // beforeAll, which a skipped block never runs: the describe body itself runs at collection even when skipped.
  let key: Record<string, unknown>[] = [];
  let sites: OohSite[] = [];
  let fyRows: FyRow[] = [];
  beforeAll(() => {
    key = Object.values(answerKey<Record<string, Record<string, unknown>>>("sites.json"));
    sites = key.map((k, i) => site({
      id: `k${i}`, sl: k.sl === "" ? null : Number(k.sl), location: String(k.location), brand: String(k.brand), start: String(k.start), end: String(k.end),
      cost: k.cost === "" ? null : Number(k.cost), lat: k.lat === "" ? null : Number(k.lat), lng: k.lng === "" ? null : Number(k.lng),
    }));
    const fyFile = "CB_media_Spent_Report_2026-27_V4_-_Oct_26_Updated_27.10.26.xlsx";
    fyRows = readFy(openWorkbook(new Uint8Array(clientFile(fyFile))), { fileName: fyFile }).data;
  });

  it("counts his 40 sites and the contract total is the sum of his amounts", () => {
    const v = oohView(base(sites, { fy: { rows: fyRows, fyStart: 2026 } }));
    expect(v.total.sites).toBe(40);
    const contract = key.reduce((a, k) => a + (k.cost === "" ? 0 : Number(k.cost)), 0) / 1e6;
    expect(v.total.contractMn).toBeCloseTo(contract, 6);
    // Every pinned site lands in a division (his pins are all inside Bangladesh).
    const pinned = key.filter((k) => k.lat !== "" && k.lng !== "").length;
    expect(v.pins.length).toBe(pinned);
  });
  it("OOH spend to date equals the sum of his FY report's OOH rows, Jul to the last reported month", () => {
    const v = oohView(base(sites, { fy: { rows: fyRows, fyStart: 2026 } }));
    const ooh = fyRows.filter((r) => r.med === "OOH");
    const reported = Math.max(...fyRows.map((r) => r.m.reduce((last, x, i) => (x ? i + 1 : last), 0)));
    const toDate = ooh.reduce((a, r) => a + r.m.slice(0, reported).reduce((s, x) => s + x, 0), 0);
    const k = v.kpis.find((x) => x.id === "spend")!;
    expect(k.value).toBe(toDate.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
    expect(v.spend!.bars.reduce((a, b) => a + b.value, 0)).toBeCloseTo(toDate, 6);
  });
  it("with a Business filter, OOH spend and the bars equal that business's OOH rows, Jul to the last reported month", () => {
    const names = ["Toiletries", "Hygiene", "Salt", "Foods", "Electrolyte"]; // the business names his FY file carries
    const businesses = names.map((name) => ({ slug: name.toLowerCase(), name, hidden: false, names: [] }));
    const cat: OohInput["catalog"] = {
      businesses,
      brandOf: () => null,
      businessOf: (n) => businesses.find((b) => b.name.toLowerCase() === n.trim().toLowerCase()) ?? null,
    };
    const reported = Math.max(...fyRows.map((r) => r.m.reduce((last, x, i) => (x ? i + 1 : last), 0)));
    const sumOf = (biz: string) => fyRows.filter((r) => r.med === "OOH" && r.biz === biz)
      .reduce((a, r) => a + r.m.slice(0, reported).reduce((s, x) => s + x, 0), 0);
    const hygiene = sumOf("Hygiene");
    expect(hygiene).toBeGreaterThan(0);
    expect(hygiene).toBeLessThan(sumOf("Toiletries") + hygiene + sumOf("Salt")); // the filter really narrows
    const v = oohView(base(sites, { catalog: cat, business: { slug: "hygiene", name: "Hygiene" }, fy: { rows: fyRows, fyStart: 2026 } }));
    const k = v.kpis.find((x) => x.id === "spend")!;
    expect(k.value).toBe(hygiene.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
    expect(v.spend!.bars.reduce((a, b) => a + b.value, 0)).toBeCloseTo(hygiene, 6);
  });
});
