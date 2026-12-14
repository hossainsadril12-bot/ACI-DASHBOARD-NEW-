import { describe, expect, it } from "vitest";
import { YOUR_BUSINESSES, type BusinessScope } from "@/lib/business-scope";
import type { FyRow } from "@/lib/ingest/readers/fy";
import { siteBrand } from "@/lib/ooh/business";
import type { OohSite } from "@/lib/ooh/site";
import { digitalView, type DigitalParams } from "./digital";
import { SOURCES } from "./digital-test-data";
import { homeView } from "./home";
import { oohSnapshot } from "./home-ooh";
import { influencerView } from "./influencer";
import { oohView, type OohInput } from "./ooh";

// ---- 2.2 Digital and 2.4 Influencer: SOURCES has Toiletries (slug "toiletries-biz": SkinZen, Savlon Soap) and Hygiene (Freedom).
const IDS: Record<string, { id: number; name: string }> = {
  skinzen: { id: 11, name: "SkinZen Shower Gel" }, "savlon soap": { id: 12, name: "Savlon Soap" }, freedom: { id: 21, name: "Freedom Sanitary Napkin" },
};
const brandOf = (b: string) => IDS[b.trim().toLowerCase()] ?? null;
const SKINZEN: BusinessScope = { slugs: ["toiletries-biz", "hygiene"], name: YOUR_BUSINESSES, brands: { "toiletries-biz": [11] } };
const BOTH: BusinessScope = { slugs: ["toiletries-biz", "hygiene"], name: YOUR_BUSINESSES };
const PARAMS: DigitalParams = { platform: "all", brand: null, month: null, tab: null, all: false };

describe("2.2 Digital with a brand limit", () => {
  it("lists, adds and tabulates only their brands; the Brand filter offers only theirs", () => {
    const v = digitalView({ sources: SOURCES, brandOf, business: SKINZEN, params: PARAMS });
    expect(v.brands).toEqual(["Freedom Sanitary Napkin", "SkinZen Shower Gel"]);
    expect(v.cards.spend).toBe(41000);
    expect(v.tables.find((t) => t.platform === "TikTok")!.count).toBe(0);
    expect(v.tables.flatMap((t) => t.rows.map((r) => r.cells[0].text))).not.toContain("Savlon Soap");
    // Asking for another brand through the address is dropped.
    expect(digitalView({ sources: SOURCES, brandOf, business: SKINZEN, params: { ...PARAMS, brand: "Savlon Soap" } }).params.brand).toBeNull();
  });
  it("positive control: without a limit Savlon Soap shows", () => {
    const v = digitalView({ sources: SOURCES, brandOf, business: BOTH, params: PARAMS });
    expect(v.brands).toContain("Savlon Soap");
    expect(v.cards.spend).toBe(52000);
  });
});

describe("2.4 Influencer with a brand limit", () => {
  it("shows only their brands' posts", () => {
    const v = influencerView({ sources: SOURCES, brandOf, business: SKINZEN, platform: "all", rate: 120 });
    expect(v.posts.map((p) => p.brand)).toEqual(["SkinZen Shower Gel", "SkinZen Shower Gel"]);
    expect(v.brands.map((b) => b.name)).toEqual(["SkinZen Shower Gel"]);
    expect(influencerView({ sources: SOURCES, brandOf, business: BOTH, platform: "all", rate: 120 }).posts).toHaveLength(4);
  });
});

describe("1 Home digital snapshot with a brand limit", () => {
  it("counts only their ads in their latest month", () => {
    const h = homeView({ fy: null, atl: [], digital: SOURCES, catalog: { businesses: [], atl: [], businessOf: () => null, brandOf }, business: SKINZEN, rate: 120 });
    const fig = (label: string) => h.digital.figures!.find((f) => f.label === label)!.raw;
    expect(h.digital.title).toContain("Aug'26");
    expect(fig("Ads live")).toBe(1);
    expect(fig("Spend")).toBeCloseTo((4000 * 120) / 1e6);
  });
});

// ---- 2.3 OOH: Savlon (1) and Lux (2) are Toiletries brands, Angel (3) is Hygiene's.
const BUSINESSES = [{ slug: "toiletries", name: "Toiletries", hidden: false, names: [] }, { slug: "hygiene", name: "Hygiene", hidden: false, names: [] }];
const CAT_BRANDS = [
  { id: 1, name: "Savlon", businessSlug: "toiletries", hidden: false, names: ["Savlon"] },
  { id: 2, name: "Lux", businessSlug: "toiletries", hidden: false, names: ["Lux"] },
  { id: 3, name: "Angel", businessSlug: "hygiene", hidden: false, names: ["Angel"] },
];
const catalog: OohInput["catalog"] = {
  businesses: BUSINESSES,
  brandOf: (n) => CAT_BRANDS.find((b) => b.name.toLowerCase() === n.trim().toLowerCase()) ?? null,
  businessOf: (n) => BUSINESSES.find((b) => b.name.toLowerCase() === n.trim().toLowerCase()) ?? null,
};
const site = (id: string, brand: string, cost: number): OohSite => ({
  id, sl: null, location: id, city: "", brand, size: "", start: "2026-07-01", end: "2027-06-30", cost, vendor: "", lat: null, lng: null, photos: [],
});
// "b": its first known brand is Lux, so it is Lux's site. "c": Mystery is on no list, so Savlon decides.
const SITES = [site("a", "Savlon", 1000), site("b", "Lux / Savlon", 2000), site("c", "Mystery / Savlon", 4000), site("d", "Angel", 8000)];
const SAVLON_ONLY: BusinessScope = { slugs: ["toiletries", "hygiene"], name: YOUR_BUSINESSES, brands: { toiletries: [1] } };
const z = (...v: number[]) => [...v, ...Array(12 - v.length).fill(0)];
const FY_OOH: FyRow[] = [
  { biz: "Toiletries", b: "Savlon", med: "OOH", m: z(1), py: 0 },
  { biz: "Toiletries", b: "Lux", med: "OOH", m: z(5), py: 0 },
  { biz: "Hygiene", b: "Angel", med: "OOH", m: z(2), py: 0 },
];
const ooh = (business: BusinessScope) =>
  oohView({ sites: SITES, catalog, business, fy: { rows: FY_OOH, fyStart: 2026 }, params: { fy: null, metric: "sites" }, today: "2026-12-02" });

describe("2.3 OOH with a brand limit", () => {
  it("a site's brand is the first known brand in its text", () => {
    expect(siteBrand("Mystery / Savlon", catalog)).toEqual({ id: 1, business: { slug: "toiletries", name: "Toiletries" } });
    expect(siteBrand("Mystery", catalog)).toBeNull();
  });
  it("shows only their brands' sites and their OOH spend; Home's OOH snapshot agrees", () => {
    const v = ooh(SAVLON_ONLY);
    expect(v.sites.map((s) => s.id).sort()).toEqual(["a", "c", "d"]);
    expect(v.spend!.bars.map((b) => b.name)).toEqual(["Angel", "Savlon"]);
    expect(oohSnapshot({ sites: SITES, catalog, business: SAVLON_ONLY, today: "2026-12-02" }).figures![0].raw).toBe(3);
  });
  it("positive control: without a limit every site and Lux show", () => {
    const v = ooh({ slugs: ["toiletries", "hygiene"], name: YOUR_BUSINESSES });
    expect(v.sites).toHaveLength(4);
    expect(v.spend!.bars[0].name).toBe("Lux");
  });
});
