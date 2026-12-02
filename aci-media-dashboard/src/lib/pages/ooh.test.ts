import { describe, expect, it } from "vitest";
import { answerKey, clientFile, hasClientFiles } from "@/lib/ingest/test-workbooks";
import { openWorkbook } from "@/lib/ingest/workbook";
import { readFy } from "@/lib/ingest/readers/fy";
import type { OohSite } from "@/lib/ooh/site";
import { oohView, parseOohParams, type OohInput } from "./ooh";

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
  it("divisions: pins counted where they are; the site without a pin only in the total", () => {
    const mym = v.divisions.find((d) => d.name === "Mymensingh")!;
    const dhk = v.divisions.find((d) => d.name === "Dhaka")!;
    expect([mym.sites, dhk.sites]).toEqual([1, 1]);
    expect(v.total.sites).toBe(3);
    expect(v.noPin).toEqual({ count: 1, text: "1 site has no map pin yet: No pin" });
    expect(v.pins.map((p) => p.id).sort()).toEqual(["a", "b"]);
    expect(v.divisions[0].sites).toBeGreaterThanOrEqual(v.divisions[7].sites);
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
  it("the Business filter keeps only that business's sites", () => {
    const s = oohView(base([a, b, c], { business: { slug: "salt", name: "Salt" } }));
    expect(s.sites.map((x) => x.id)).toEqual(["a"]);
    expect(s.total.sites).toBe(1);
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

describe.skipIf(!hasClientFiles)("oohView on his master sheet and FY report", () => {
  // His 40 sites from the answer key (= the master sheet, see readers/ooh-sites.test.ts), and his FY report.
  const key = Object.values(answerKey<Record<string, Record<string, unknown>>>("sites.json"));
  const sites: OohSite[] = key.map((k, i) => site({
    id: `k${i}`, sl: k.sl === "" ? null : Number(k.sl), location: String(k.location), brand: String(k.brand), start: String(k.start), end: String(k.end),
    cost: k.cost === "" ? null : Number(k.cost), lat: k.lat === "" ? null : Number(k.lat), lng: k.lng === "" ? null : Number(k.lng),
  }));
  const fyFile = "CB_media_Spent_Report_2026-27_V4_-_Oct_26_Updated_27.10.26.xlsx";
  const fyRows = readFy(openWorkbook(new Uint8Array(clientFile(fyFile))), { fileName: fyFile }).data;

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
});
