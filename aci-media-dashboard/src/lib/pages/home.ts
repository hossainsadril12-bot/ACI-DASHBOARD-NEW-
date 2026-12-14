import { isOneBusiness, scopeText, type BusinessScope } from "@/lib/business-scope";
import type { FyRow } from "@/lib/ingest/readers/fy";
import { monthLabel } from "@/lib/ingest/cells";
import { FY_MEDIA } from "@/lib/manual/rules";
import { normName } from "@/lib/names-normal";
import { atlView, bdtText, grpText, pctText, wholePct, ZERO, type AtlInput, type AtlSource } from "@/lib/pages/atl";
import { digitalView, emptyTitle, listNames, shortCount, sourcesInView, type DigitalSource } from "@/lib/pages/digital";
import { fySpendView, mnText, type FyMedium, type FySpendInput, type FySpendView } from "@/lib/pages/fy-spend";
import { r6, sum } from "@/lib/pages/numbers";
import { rateText, usableRate } from "@/lib/usd-rate";

// 1 Home: shapes the 3.2 (fySpendView), 2.1 (atlView) and 2.2 (digitalView) builders' output for the Home page, so
// Home's figures always agree with those pages. Pure; the page only renders this. The only Home number rules are the
// shares, the month change and the top-N; text is rounded here, at display.

type Business = BusinessScope;
export type HomeInput = {
  /** The active FY rows and the FY they are about; null without FY data. */
  fy: { rows: FyRow[]; fyStart: number } | null;
  atl: AtlSource[];
  digital: DigitalSource[];
  /** Active Digital files before the catalog left any out; defaults to the sources. */
  digitalFiles?: number;
  catalog: AtlInput["catalog"] & Pick<FySpendInput, "businessOf">;
  business: Business;
  /** BDT per USD as stored; the default is used when it is not a positive number. */
  rate: number;
};

/** A card's figure and its unit apart ("15.50" and "BDT Mn"; a share has no unit), so the page sets the unit apart. */
export type HomeCard = { id: "spend" | "month" | "lastfy" | "tv"; label: string; value: string; unit: "BDT Mn" | null; sub: string; /** The number behind `value`: BDT Mn unrounded, the share a fraction. For the downloads. */ raw: number };
/** The four media, then "Other" for any medium outside them (3.2 shows it as an "Other" card). */
export type HomeMedium = FyMedium | "Other";
export type MediaValues = Record<FyMedium, number> & { Other?: number };
/** "Other" is there only when the view has a medium outside the four. */
export type HomeBrandRow = Record<FyMedium, string> & { Other?: string; brand: string; business: string; fytd: string; py: string; pct: string | null; isNew: boolean;
  /** The numbers behind the text, BDT Mn unrounded; `pct` is the fraction of last FY, null when last FY is 0. For the downloads. */
  raw: { media: Record<FyMedium, number> & { Other?: number }; fytd: number; py: number; pct: number | null } };
export type HomeFigure = { label: string; value: string; unit?: "BDT Mn"; sub?: string; /** The number behind `value` (BDT Mn unrounded, a share a fraction). For the downloads. */ raw: number };
/** A snapshot card: its figures, or a message in their place. `hasData`: its data is in view (a category or businesses
 *  to name), even when that month has no activity; without FY data, Home shows only the snapshots that have data. */
export type HomeSnapshot = { title: string; sub: string; figures: HomeFigure[] | null; message: string | null; hasData: boolean };
export type HomeView = {
  subline: string;
  /** null without FY data. */
  fy: {
    fyLabel: string;
    lastFyLabel: string;
    /** The 3.2 Grand total FY to date and the 3.2 medium cards, for the agreement checks. */
    spendToDate: number;
    media: Record<FyMedium, number>;
    cards: HomeCard[];
    /** The chart segments and brand-table columns: the four media, then "Other" only when a medium outside them has
     *  spend this FY in the view. */
    shownMedia: HomeMedium[];
    /** Reported months only, BDT Mn per shown medium and the month's Grand total; the segments add up to the total. */
    monthly: { label: string; values: MediaValues; total: number }[];
    bars: { title: string; sub: string; items: { name: string; value: number }[] };
    brands: HomeBrandRow[];
  } | null;
  atl: HomeSnapshot;
  digital: HomeSnapshot;
};

const TOP_BRANDS = 8;
const pct = (part: number, total: number) => `${Math.round((part / total) * 100)}%`;
/** A table cell in BDT Mn without the unit; a dash where it shows as 0.00. */
const cell = (n: number) => { const t = mnText(n); return t === "0.00" ? ZERO : t; };
const NO_MONTHS = "No months reported yet";

export function homeView(input: HomeInput): HomeView {
  const fy = input.fy ? fyPart(input, input.fy) : null;
  const scope = input.business?.name ?? "all businesses";
  const range = fy ? ` · FY ${fy.view.fyLabel}, ${reportedRange(fy.view) ?? "no months"} reported` : "";
  return {
    subline: `ACI Consumer Brands · ${scope}${range} · BDT Mn unless noted`,
    fy: fy?.part ?? null,
    atl: atlSnapshot(input),
    digital: digitalSnapshot(input),
  };
}

/** "Jul'26 to Oct'26", "Jul'26", or null when no month is reported. */
function reportedRange(v: Pick<FySpendView, "reported" | "monthLabels">): string | null {
  if (!v.reported) return null;
  return v.reported === 1 ? v.monthLabels[0] : `${v.monthLabels[0]} to ${v.monthLabels[v.reported - 1]}`;
}

function fyPart(input: HomeInput, fy: NonNullable<HomeInput["fy"]>) {
  const base: FySpendInput = { rows: fy.rows, fyStart: fy.fyStart, businessOf: input.catalog.businessOf, brandOf: input.catalog.brandOf, business: input.business, media: "All" };
  const view = fySpendView(base);
  const byMedium = Object.fromEntries(FY_MEDIA.map((m) => [m, fySpendView({ ...base, media: m })])) as Record<FyMedium, FySpendView>;
  const { reported, monthLabels, grandTotal: gt } = view;
  const media = Object.fromEntries(FY_MEDIA.map((m) => [m, view.cards.find((c) => c.medium === m)!.fytd])) as Record<FyMedium, number>;

  const range = reportedRange(view);
  const last = reported ? gt.m[reported - 1]! : 0;
  const prev = reported > 1 ? gt.m[reported - 2]! : 0;
  const change = prev ? Math.round((last / prev - 1) * 100) : null;
  const monthSub = change === null ? "Latest month" : `${change > 0 ? "▲ " : change < 0 ? "▼ " : ""}${Math.abs(change)}% vs ${monthLabels[reported - 2]}`;
  const share = (m: FyMedium) => (gt.fytd ? pct(media[m], gt.fytd) : ZERO);
  const mn = (n: number) => ({ value: mnText(n), unit: "BDT Mn" as const, raw: n });
  const cards: HomeCard[] = [
    { id: "spend", label: "Spend to date", ...mn(gt.fytd), sub: range ? `${range} · ${reported} of 12 months of FY ${view.fyLabel}` : NO_MONTHS },
    { id: "month", label: `${view.lastReportedLabel ?? "Latest month"} spend`, ...mn(last), sub: reported ? monthSub : NO_MONTHS },
    { id: "lastfy", label: `FY ${view.lastFyLabel} full year`, ...mn(gt.py), sub: gt.pct === null ? ZERO : `${gt.pct}% spent so far` },
    { id: "tv", label: "TV share of spend", value: share("TV"), unit: null, raw: gt.fytd ? media.TV / gt.fytd : 0, sub: (["Digital", "Print", "OOH"] as const).map((m) => `${m} ${share(m)}`).join(" · ") },
  ];

  // Other is what the four media leave of a total, so stacks and brand cells add up to the totals.
  const otherFytd = view.cards.find((c) => c.medium === "Other")?.fytd ?? 0;
  const hasOther = otherFytd !== 0;
  const shownMedia: HomeMedium[] = hasOther ? [...FY_MEDIA, "Other"] : [...FY_MEDIA];
  const rest = (total: number, parts: number[]) => r6(total - sum(parts));

  const monthly = monthLabels.slice(0, reported).map((label, i) => {
    const values = Object.fromEntries(FY_MEDIA.map((m) => [m, byMedium[m].grandTotal.m[i] ?? 0])) as MediaValues;
    const total = gt.m[i] ?? 0;
    if (hasOther) values.Other = rest(total, FY_MEDIA.map((m) => values[m]));
    return { label, values, total };
  });

  const lines = view.groups.flatMap((g) => g.lines.map((l) => ({ group: g.name, l })));
  const desc = <T extends { value: number }>(xs: T[]) => xs.filter((x) => x.value > 0).sort((a, b) => b.value - a.value);
  const bars = isOneBusiness(input.business)
    ? { title: "Top brands", sub: "FY to date, BDT Mn", items: desc(lines.map(({ l }) => ({ name: l.name, value: l.fytd }))).slice(0, TOP_BRANDS) }
    : { title: "Spend by business", sub: "FY to date, BDT Mn", items: desc(view.groups.map((g) => ({ name: g.name, value: g.total.fytd }))) };

  // Each brand's FY to date per medium is that brand's line in the medium's 3.2 view (same group, same brand name).
  const mediumOf = (m: FyMedium, group: string, brand: string) =>
    byMedium[m].groups.find((g) => g.name === group)?.lines.find((x) => normName(x.name) === normName(brand))?.fytd ?? 0;
  const brands: HomeBrandRow[] = [...lines].sort((a, b) => b.l.fytd - a.l.fytd).map(({ group, l }) => {
    const four = FY_MEDIA.map((m) => mediumOf(m, group, l.name));
    return {
      brand: l.name,
      business: group,
      ...(Object.fromEntries(FY_MEDIA.map((m, i) => [m, cell(four[i])])) as Record<FyMedium, string>),
      ...(hasOther ? { Other: cell(rest(l.fytd, four)) } : {}),
      fytd: cell(l.fytd),
      py: cell(l.py),
      pct: l.pct === null ? null : `${l.pct}%`,
      isNew: l.pct === null,
      raw: { media: { ...(Object.fromEntries(FY_MEDIA.map((m, i) => [m, four[i]])) as Record<FyMedium, number>), ...(hasOther ? { Other: rest(l.fytd, four) } : {}) }, fytd: l.fytd, py: l.py, pct: l.py ? r6(l.fytd / l.py) : null },
    };
  });

  return { view, part: { fyLabel: view.fyLabel, lastFyLabel: view.lastFyLabel, spendToDate: gt.fytd, media, cards, shownMedia, monthly, bars, brands } };
}

/** The first ATL category of the chosen business in the 2.1 order, in its latest month with data: 2.1's detail cards. */
function atlSnapshot(input: HomeInput): HomeSnapshot {
  const v = atlView({ sources: input.atl, catalog: input.catalog, business: input.business, params: { month: null, cat: null, cmonth: null, focus: null, from: null } });
  const d = v.detail;
  const none = (message: string): HomeSnapshot => ({ title: "ATL snapshot", sub: "", figures: null, message, hasData: false });
  if (v.empty === "no-business" && input.business) return none(`No ATL category for ${scopeText(input.business)}.`);
  if (v.empty || !d) return none("No ATL data yet.");
  const data = input.atl.find((s) => s.slug === d.slug)?.data;
  const sub = [data?.category ? `${data.category} category` : "", data?.tg ? `TG ${data.tg}` : ""].filter(Boolean).join(", ");
  const title = `ATL snapshot · ${d.title}${d.monthLabel ? `, ${d.monthLabel}` : ""}`;
  const c = d.cards;
  if (!d.monthLabel) return { title, sub, figures: null, message: `No ${d.title} activity yet.`, hasData: true };
  if (!c) return { title, sub, figures: null, message: `No ${d.title} activity this month.`, hasData: true };
  return {
    title,
    sub,
    figures: [
      { label: "GRP", value: grpText(c.grp), raw: c.grp },
      { label: "SOV", value: pctText(c.sov), sub: `rank ${c.rank} of ${c.onAir}`, raw: c.sov },
      { label: "1+ reach", value: c.reach > 0 ? wholePct(c.reach) : ZERO, raw: c.reach },
      { label: "CPRP", value: c.cprp > 0 ? bdtText(c.cprp) : ZERO, raw: c.cprp },
    ],
    message: null,
    hasData: true,
  };
}

/** The latest month in the Digital data of the businesses in view: 2.2's cards for that month, spend in BDT Mn at the
 *  rate as 2.4 converts it. Ads live: that month's ad rows with spend above 0. */
function digitalSnapshot(input: HomeInput): HomeSnapshot {
  const none: HomeSnapshot = { title: "Digital snapshot", sub: "", figures: null, message: "No digital data yet.", hasData: false };
  const base = { sources: input.digital, files: input.digitalFiles, brandOf: input.catalog.brandOf, business: input.business };
  const params = { platform: "all" as const, brand: null, month: null, tab: null, all: false };
  const all = digitalView({ ...base, params });
  const month = all.months[all.months.length - 1]?.key;
  // Files exist but none is for a business on the list: 2.2's words.
  if (all.empty === "none-shown") return { ...none, message: emptyTitle("none-shown", "") };
  if (all.empty === "no-business" && input.business) return { ...none, message: `No digital file for ${scopeText(input.business)}.` };
  if (all.empty || !month) return none;
  const c = digitalView({ ...base, params: { ...params, month } }).cards;
  const rate = usableRate(input.rate);
  const live = sourcesInView(input.digital, input.business, input.catalog.brandOf, input.digitalFiles).sources
    .flatMap((s) => s.data.dig)
    .filter((o) => o.m === month && (o.spend ?? 0) > 0).length;
  return {
    title: `Digital snapshot · ${listNames(all.businesses)}, ${monthLabel(month)}`,
    sub: `Meta, YouTube, TikTok · spend in BDT Mn (at BDT ${rateText(rate)} per USD)`,
    figures: [
      { label: "Spend", value: mnText((c.spend * rate) / 1e6), unit: "BDT Mn", raw: (c.spend * rate) / 1e6 },
      { label: "Impressions", value: shortCount(c.imp), raw: c.imp },
      { label: "Views", value: shortCount(c.views), raw: c.views },
      { label: "Ads live", value: live.toLocaleString("en-US"), raw: live },
    ],
    message: null,
    hasData: true,
  };
}
