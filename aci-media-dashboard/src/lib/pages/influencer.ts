import type { DigitalAd } from "@/lib/ingest/readers/digital";
import { monthLabel } from "@/lib/ingest/cells";
import { formatMn } from "@/lib/pages/fy-spend";
import { r6, sum } from "@/lib/pages/numbers";
import { DEFAULT_USD_RATE } from "@/lib/usd-rate";
import {
  PLATFORMS, ZERO, adTotals, barsOf, fullName, listNames, monthText, pct2, safeLink, shortCount, sourcesInView,
  type BrandOf, type Business, type DigitalSource, type Empty, type Platform, type PlatformChoice,
} from "./digital";

// 2.4 Influencer Campaign Performance: the Digital ad rows whose Content Type mentions "influenc", in BDT Mn at the
// admin's USD rate. Pure; the page only renders this. Values stay unrounded; rounding happens in the text helpers.

/** An influencer post: its Content Type mentions "influenc", any case. */
export const isInfluencer = (o: Pick<DigitalAd, "content">) => /influenc/i.test(o.content ?? "");

export type InfluencerPost = {
  brand: string; business: string; platform: string; month: string | null; content: string; href: string | null;
  /** Spend in USD as uploaded, and in BDT Mn at the rate. */
  usd: number; spendMn: number;
  reach: number; views: number;
  /** BDT per view; null without views. */
  cpv: number | null;
  /** null without impressions or without a clicks cell. */
  ctr: number | null;
};
export type InfluencerView = {
  empty: Empty;
  /** BDT per USD used: the stored rate, or the default when that is not a positive number. */
  rate: number;
  businesses: string[];
  cards: { spendMn: number; posts: number; views: number; cpv: number | null; imp: number; cpm: number | null; eng: number; clicks: number; ctr: number | null };
  /** The months with influencer posts, BDT Mn per platform under the Platform choice. */
  monthly: { month: string; label: string; values: Record<Platform, number>; total: number }[];
  /** BDT Mn by brand, biggest first. */
  brands: { name: string; value: number }[];
  /** Sorted by spend, biggest first; equal spend keeps file order. */
  posts: InfluencerPost[];
};
export type InfluencerInput = {
  sources: DigitalSource[]; brandOf: BrandOf; business: Business; platform: PlatformChoice; rate: number;
  /** Active Digital files before the catalog left any out; defaults to the sources. */
  files?: number;
};

export function influencerView(input: InfluencerInput): InfluencerView {
  const { empty, sources } = sourcesInView(input.sources, input.business, input.files);
  const { platform } = input;
  const rate = Number.isFinite(input.rate) && input.rate > 0 ? input.rate : DEFAULT_USD_RATE;
  const name = fullName(input.brandOf);
  const mn = (usd: number) => (usd * rate) / 1e6;
  const all = sources.flatMap((s) => s.data.dig.filter(isInfluencer).map((o) => ({ o, biz: s.name, brand: name(o.b) })));
  const rows = all.filter((x) => platform === "all" || x.o.p === platform);
  const t = adTotals(rows.map((x) => x.o));

  const months = [...new Set(all.map((x) => x.o.m).filter((m): m is string => !!m))].sort();
  const monthly = months.map((m) => {
    const values = Object.fromEntries(PLATFORMS.map((p) => [p, mn(r6(sum(rows.filter((x) => x.o.m === m && x.o.p === p).map((x) => x.o.spend ?? 0))))])) as Record<Platform, number>;
    return { month: m, label: monthLabel(m), values, total: sum(PLATFORMS.map((p) => values[p])) };
  });

  const posts = rows.map(({ o, biz, brand }): InfluencerPost => {
    const usd = o.spend ?? 0, imp = o.imp ?? 0, views = o.views ?? 0;
    return {
      brand, business: biz, platform: o.p2, month: o.m, content: o.content ?? "", href: safeLink(o.link),
      usd, spendMn: mn(usd), reach: o.reach ?? 0, views,
      cpv: views > 0 ? (usd * rate) / views : null,
      ctr: imp > 0 && o.clicks !== undefined ? o.clicks / imp : null,
    };
  }).sort((a, b) => b.usd - a.usd);

  return {
    empty,
    rate,
    businesses: sources.map((s) => s.name),
    cards: {
      spendMn: mn(t.spend), posts: rows.length, views: t.views, imp: t.imp, eng: t.eng, clicks: t.clicks, ctr: t.ctr,
      cpv: t.cpv === null ? null : t.cpv * rate,
      cpm: t.cpm === null ? null : t.cpm * rate,
    },
    monthly,
    brands: barsOf(rows, (x) => x.brand, (x) => x.o.spend ?? 0).map((b) => ({ name: b.name, value: mn(b.value) })),
    posts,
  };
}

// ---- Page text: the copy the components print, kept here so it is tested once ---------------------------------------

/** "৳93,310.34". */
const taka = (n: number) => `৳${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
/** A BDT Mn figure without the unit (the column names it). */
export const mnNum = (n: number) => formatMn(n).replace(/ BDT Mn$/, "");
const countOrZero = (n: number) => (n > 0 ? shortCount(n) : ZERO);

/** "Paid boosting of influencer content · Toiletries, Hygiene and Salt · Meta, YouTube, TikTok · spend in BDT Mn (at BDT 123 per USD)". */
export function influencerSubline(businesses: string[], rate: number): string {
  const r = rate.toLocaleString("en-US", { maximumFractionDigits: 2 });
  return `Paid boosting of influencer content · ${listNames(businesses)} · Meta, YouTube, TikTok · spend in BDT Mn (at BDT ${r} per USD)`;
}

/** The five cards, in page order. */
export function influencerCardText(c: InfluencerView["cards"]): { id: string; label: string; value: string; sub: string }[] {
  return [
    { id: "spend", label: "Spend", value: formatMn(c.spendMn), sub: `${c.posts.toLocaleString("en-US")} influencer posts boosted` },
    { id: "views", label: "Video views", value: shortCount(c.views), sub: `CPV ${c.cpv === null ? ZERO : taka(c.cpv)}` },
    { id: "imp", label: "Impressions", value: shortCount(c.imp), sub: `CPM ${c.cpm === null ? ZERO : taka(c.cpm)}` },
    { id: "eng", label: "Engagements", value: countOrZero(c.eng), sub: "Meta post engagements" },
    { id: "clicks", label: "Clicks", value: shortCount(c.clicks), sub: `CTR ${c.ctr === null ? ZERO : pct2(c.ctr)}` },
  ];
}

/** One "Influencer posts" row as printed; the Content cell links to `href` when there is one. */
export function postCells(p: InfluencerPost) {
  return {
    brand: p.brand,
    platform: p.platform,
    month: p.month ? monthLabel(p.month) : "",
    content: p.content,
    spend: mnNum(p.spendMn),
    reach: countOrZero(p.reach),
    views: countOrZero(p.views),
    cpv: p.cpv === null ? ZERO : taka(p.cpv),
    ctr: p.ctr === null ? ZERO : pct2(p.ctr),
  };
}

/** One chart column read out in BDT Mn: "Jul'26: Meta 1.23, YouTube 0.86, total 2.09 BDT Mn". */
export const influencerMonthText = (m: InfluencerView["monthly"][number]) => monthText(m, mnNum, " BDT Mn");

/** The /influencer address for a Platform choice. */
export const influencerHref = (p: PlatformChoice) => (p === "all" ? "/influencer" : `/influencer?platform=${p}`);

export const NO_POSTS = "No influencer posts for these filters.";
export const INFLUENCER_NOTE = "Influencer fees (content creation, talent payments) aren't in the digital file yet; add them to show full cost per influencer.";
