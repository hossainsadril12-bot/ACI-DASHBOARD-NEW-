import { describe, expect, it } from "vitest";
import { readDigital } from "@/lib/ingest/readers/digital";
import { readFileSync } from "node:fs";
import path from "node:path";
import { DEFAULT_USD_RATE } from "@/lib/usd-rate";
import { DEFAULT_USD_RATE as SETTINGS_RATE } from "@/store/settings";
import { clientFile, hasClientFiles } from "@/lib/ingest/test-workbooks";
import { openWorkbook } from "@/lib/ingest/workbook";
import type { DigitalSource, Platform, PlatformChoice } from "./digital";
import { SOURCES, T, ad, brandOf, data } from "./digital-test-data";
import { INFLUENCER_NOTE, NO_POSTS, influencerCardText, influencerHref, influencerMonthText, influencerSubline, influencerView, isInfluencer, postCells } from "./influencer";

/** A card as it reads: the figure, then its unit when it has one. */
const shown = (c: { value: string; unit: string | null }) => (c.unit ? `${c.value} ${c.unit}` : c.value);

const view = (platform: PlatformChoice = "all", more: Partial<Parameters<typeof influencerView>[0]> = {}) =>
  influencerView({ sources: SOURCES, brandOf, business: null, platform, rate: 123, ...more });

describe("isInfluencer", () => {
  it("matches Content Type mentioning influenc, any case", () => {
    for (const c of ["Influencer Reel", "INFLUENCER static", "Reel influencer", "Influence content"]) expect(isInfluencer({ content: c }), c).toBe(true);
    for (const c of ["Static", "Video", "", undefined]) expect(isInfluencer({ content: c }), String(c)).toBe(false);
  });
});

describe("influencerView: cards", () => {
  it("adds the influencer posts in BDT Mn at the rate, CPV from the rows with views only", () => {
    const c = view().cards;
    // 22,000 USD on 4 posts; 20,000 of it on the 3 with views (10,000 views); 29,000 impressions; 70 clicks; 300 engagements.
    expect(c.posts).toBe(4);
    expect(c.spendMn).toBeCloseTo((22000 * 123) / 1e6, 12);
    expect(c.cpv).toBeCloseTo((20000 * 123) / 10000, 9);
    expect(c.cpm).toBeCloseTo(((22000 * 123) / 29000) * 1000, 9);
    expect(c.ctr).toBeCloseTo(70 / 29000, 12);
    expect(influencerCardText(c)).toEqual([
      { id: "spend", label: "Spend", value: "2.71", unit: "BDT Mn", sub: "4 influencer posts boosted" },
      { id: "views", label: "Video views", value: "10.0K", unit: null, sub: "CPV ৳246.00" },
      { id: "imp", label: "Impressions", value: "29.0K", unit: null, sub: "CPM ৳93,310.34" },
      { id: "eng", label: "Engagements", value: "300", unit: null, sub: "Meta post engagements" },
      { id: "clicks", label: "Clicks", value: "70", unit: null, sub: "CTR 0.24%" },
    ]);
  });
  it("converts at the stored rate", () => {
    expect(shown(influencerCardText(view("all", { rate: 110 }).cards)[0])).toBe("2.42 BDT Mn");
    expect(influencerSubline(["Toiletries", "Hygiene"], 110)).toBe("Paid boosting of influencer content · Toiletries and Hygiene · Meta, YouTube, TikTok · spend in BDT Mn (at BDT 110 per USD)");
    expect(influencerSubline(["Toiletries", "Hygiene", "Salt"], 123.5)).toBe("Paid boosting of influencer content · Toiletries, Hygiene and Salt · Meta, YouTube, TikTok · spend in BDT Mn (at BDT 123.5 per USD)");
  });
  it("falls back to the default rate when the stored one is not a positive number", () => {
    for (const bad of [0, -5, Number.NaN, Number.POSITIVE_INFINITY]) {
      const v = view("all", { rate: bad });
      expect(v.rate, String(bad)).toBe(DEFAULT_USD_RATE);
      expect(shown(influencerCardText(v.cards)[0]), String(bad)).toBe("2.71 BDT Mn");
    }
    expect(view("all", { rate: 110 }).rate).toBe(110); // positive control: a good rate is kept
  });
  it("narrows by platform; Engagements is the dash without Meta rows", () => {
    expect(influencerCardText(view("Meta").cards).map((x) => `${shown(x)} | ${x.sub}`)).toEqual([
      "1.48 BDT Mn | 2 influencer posts boosted", "2.0K | CPV ৳615.00", "13.0K | CPM ৳113,538.46", "300 | Meta post engagements", "56 | CTR 0.43%",
    ]);
    expect(influencerCardText(view("YouTube").cards)[3].value).toBe("–");
    expect(influencerCardText(view("TikTok").cards)[4].sub).toBe("CTR 0.00%");
  });
  it("shows zeros and dashes with no posts", () => {
    const v = view("all", { business: { slug: "hygiene", name: "Hygiene" } });
    expect(v.empty).toBeNull();
    expect(v.posts).toEqual([]);
    expect(influencerCardText(v.cards).map((x) => `${shown(x)} | ${x.sub}`)).toEqual([
      "0.00 BDT Mn | 0 influencer posts boosted", "0 | CPV –", "0 | CPM –", "– | Meta post engagements", "0 | CTR –",
    ]);
    expect(NO_POSTS).toBe("No influencer posts for these filters.");
  });
});

describe("influencerView: charts", () => {
  it("monthly: the months with influencer posts, BDT Mn per platform", () => {
    const m = view().monthly;
    expect(m.map((x) => x.label)).toEqual(["Jul'26", "Aug'26", "Sep'26"]);
    expect(m[0].values.Meta).toBeCloseTo(1.23, 12);
    expect(m[0].values.YouTube).toBeCloseTo(0.861, 12);
    expect(m[0].values.TikTok).toBe(0);
    expect(m[0].total).toBeCloseTo(2.091, 12);
    expect(m[1].total).toBeCloseTo(0.246, 12);
    expect(m[2].values.TikTok).toBeCloseTo(0.369, 12);
    // Platform narrows the values, not the months
    expect(view("TikTok").monthly.map((x) => [x.label, x.total])).toEqual([["Jul'26", 0], ["Aug'26", 0], ["Sep'26", expect.closeTo(0.369, 12)]]);
  });
  it("reads a column for a screen reader in BDT Mn", () => {
    const [jul, , sep] = view().monthly;
    expect(influencerMonthText(jul)).toBe("Jul'26: Meta 1.23, YouTube 0.86, total 2.09 BDT Mn");
    expect(influencerMonthText(view("YouTube").monthly[2])).toBe("Sep'26: total 0.00 BDT Mn");
    expect(sep.label).toBe("Sep'26");
  });
  it("brands: full names, biggest first", () => {
    const b = view().brands;
    expect(b.map((x) => x.name)).toEqual(["SkinZen Shower Gel", "Savlon Soap"]);
    expect(b[0].value).toBeCloseTo((17000 * 123) / 1e6, 12);
    expect(b[1].value).toBeCloseTo((5000 * 123) / 1e6, 12);
    expect(view("YouTube").brands.map((x) => x.name)).toEqual(["SkinZen Shower Gel"]);
  });
});

describe("influencerView: posts", () => {
  it("lists every influencer post sorted by spend, with its platform split and safe link", () => {
    const v = view();
    expect(v.posts.map(postCells)).toEqual([
      { brand: "SkinZen Shower Gel", platform: "Facebook", month: "Jul'26", content: "Influencer Reel", spend: "1.23", reach: "1.0K", views: "2.0K", cpv: "৳615.00", ctr: "0.50%" },
      { brand: "SkinZen Shower Gel", platform: "YouTube", month: "Jul'26", content: "Influencer Content 11 Sec", spend: "0.86", reach: "700", views: "3.5K", cpv: "৳246.00", ctr: "0.20%" },
      { brand: "Savlon Soap", platform: "TikTok", month: "Sep'26", content: "Reel influencer", spend: "0.37", reach: "900", views: "4.5K", cpv: "৳82.00", ctr: "0.00%" },
      { brand: "Savlon Soap", platform: "Instagram", month: "Aug'26", content: "INFLUENCER static", spend: "0.25", reach: "300", views: "–", cpv: "–", ctr: "0.20%" },
    ]);
    expect(v.posts.map((p) => p.href)).toEqual(["https://www.facebook.com/reel/1", "https://www.youtube.com/watch?v=a", null, "https://www.instagram.com/p/4"]);
    expect(v.posts.map((p) => p.business)).toEqual([T, T, T, T]);
    expect(INFLUENCER_NOTE).toBe("Influencer fees (content creation, talent payments) aren't in the digital file yet; add them to show full cost per influencer.");
  });
  it("shows the dash for a row's CTR with no impressions or no clicks cell, and never links a non-web address", () => {
    const odd = data([
      ad("Meta", T, { b: "A", m: "2026-07", content: "Influencer", link: "javascript:alert(1)", imp: 1000, spend: 5 }),
      ad("Meta", T, { b: "A", m: "2026-07", content: "Influencer", clicks: 3, spend: 4 }),
    ]);
    const v = influencerView({ sources: [{ slug: "t", name: "T", data: odd }], brandOf, business: null, platform: "all", rate: 100 });
    expect(v.posts.map((p) => [postCells(p).ctr, p.href])).toEqual([["–", null], ["–", null]]);
    expect(v.posts.map((p) => p.platform)).toEqual(["Meta", "Meta"]); // a Meta link naming neither: the reader's own "Meta"
  });
  it("keeps the file order on equal spend", () => {
    const tie = data(["First", "Second", "Third"].map((b) => ad("TikTok", T, { b, m: "2026-07", content: "influencer", spend: 1 })));
    const v = influencerView({ sources: [{ slug: "t", name: "T", data: tie }], brandOf, business: null, platform: "all", rate: 100 });
    expect(v.posts.map((p) => p.brand)).toEqual(["First", "Second", "Third"]);
  });
});

describe("influencerView: empty states and links", () => {
  it("a set of businesses keeps only the set's datasets; a business outside it is hidden", () => {
    const tOnly = view("all", { business: { slugs: ["toiletries-biz"], name: "Your businesses" } });
    expect(tOnly.businesses).toEqual(["Toiletries"]);
    expect(tOnly.cards.posts).toBe(4);
    const hOnly = view("all", { business: { slugs: ["hygiene"], name: "Your businesses" } });
    expect(hOnly.businesses).toEqual(["Hygiene"]);
    expect(hOnly.posts).toEqual([]);
    expect(view("all", { business: { slugs: ["salt"], name: "Your businesses" } }).empty).toBe("no-business");
  });
  it("no Digital data, or none for the chosen business", () => {
    expect(influencerView({ sources: [], brandOf, business: null, platform: "all", rate: 123 }).empty).toBe("no-data");
    expect(view("all", { business: { slug: "salt", name: "Salt" } }).empty).toBe("no-business");
    expect(view().businesses).toEqual(["Toiletries", "Hygiene"]);
  });
  it("is none-shown when Digital files exist but every one is left out", () => {
    expect(influencerView({ sources: [], files: 1, brandOf, business: null, platform: "all", rate: 123 }).empty).toBe("none-shown");
    expect(influencerView({ sources: [], files: 0, brandOf, business: null, platform: "all", rate: 123 }).empty).toBe("no-data");
  });
  it("does not import the store module (a pure builder)", () => {
    const src = readFileSync(path.join(__dirname, "influencer.ts"), "utf8");
    expect(src).not.toMatch(/from\s+["']@\/store\//);
    expect(DEFAULT_USD_RATE).toBe(SETTINGS_RATE);
  });
  it("links the platform choice", () => {
    expect(influencerHref("all")).toBe("/influencer");
    expect((["Meta", "YouTube", "TikTok"] as Platform[]).map(influencerHref)).toEqual(["/influencer?platform=Meta", "/influencer?platform=YouTube", "/influencer?platform=TikTok"]);
  });
  it("has no em or en dash in its copy", () => {
    const v = view();
    for (const t of [INFLUENCER_NOTE, NO_POSTS, influencerSubline(["A", "B"], 123), ...influencerCardText(v.cards).flatMap((c) => [c.label, c.value, c.sub])]) {
      expect(t, t).not.toMatch(/[–—]/);
    }
  });
});

// ---- His three real files ----------------------------------------------------------------------------------------

const FILES = [
  ["Toiletries_Business_Digital_Media_Data_FY_26-27.xlsx", "toiletries", "Toiletries"],
  ["Hygiene_Business.xlsx", "hygiene", "Hygiene"],
  ["Salt_Business.xlsx", "salt", "Salt"],
] as const;

/** His rows whose Content Type cell mentions "influenc", with the spend cell beside each, straight from his sheets. */
function influencerCells(file: string): number[] {
  const wb = openWorkbook(new Uint8Array(clientFile(file)));
  const out: number[] = [];
  for (const p of ["Meta", "YouTube", "TikTok"]) {
    const ws = wb.sheet(p);
    if (!ws) continue;
    const head = (re: RegExp) => { for (let c = 1; c <= ws.maxCol; c++) if (re.test(String(ws.v(1, c) ?? "").trim())) return c; return 0; };
    const ct = head(/^content type$/i), sp = head(/^(spent \(usd\)|cost)$/i);
    for (let r = 2; r <= ws.maxRow; r++) {
      if (/influenc/i.test(String(ws.v(r, ct) ?? ""))) { const v = ws.v(r, sp); out.push(typeof v === "number" ? v : 0); }
    }
  }
  return out;
}

describe.skipIf(!hasClientFiles)("influencerView with his 3 real Digital files", () => {
  const sources: DigitalSource[] = hasClientFiles
    ? FILES.map(([file, slug, name]) => ({ slug, name, data: readDigital(openWorkbook(new Uint8Array(clientFile(file))), { fileName: file, business: { slug, name }, now: new Date("2026-11-29T06:00:00Z") }).data }))
    : [];
  it("lists every row whose Content Type mentions influenc, its spend at the rate, sorted by spend", () => {
    const his = FILES.flatMap(([file]) => influencerCells(file));
    expect(his.length).toBeGreaterThan(0); // positive control: his cells were read
    const v = influencerView({ sources, brandOf: () => null, business: null, platform: "all", rate: 123 });
    expect(v.posts).toHaveLength(his.length);
    expect(v.cards.spendMn).toBeCloseTo((his.reduce((a, b) => a + b, 0) * 123) / 1e6, 9);
    expect(v.posts.map((p) => p.usd)).toEqual([...his].sort((a, b) => b - a));
  });
});
