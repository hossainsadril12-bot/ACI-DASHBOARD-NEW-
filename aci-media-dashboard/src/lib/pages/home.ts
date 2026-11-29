import type { FyRow } from "@/lib/ingest/readers/fy";
import { monthLabel } from "@/lib/ingest/cells";
import { FY_MEDIA } from "@/lib/manual/rules";
import { normName } from "@/lib/names-normal";
import { atlView, bdtText, grpText, pctText, wholePct, ZERO, type AtlInput, type AtlSource } from "@/lib/pages/atl";
import { digitalView, listNames, shortCount, sourcesInView, type DigitalSource } from "@/lib/pages/digital";
import { formatMn, fySpendView, type FyMedium, type FySpendInput, type FySpendView } from "@/lib/pages/fy-spend";
import { mnNum } from "@/lib/pages/influencer";
import { rateText, usableRate } from "@/lib/usd-rate";

// 1 Home: shapes the 3.2 (fySpendView), 2.1 (atlView) and 2.2 (digitalView) builders' output for the Home page, so
// Home's figures always agree with those pages. Pure; the page only renders this. The only Home number rules are the
// shares, the month change and the top-N; text is rounded here, at display.

type Business = { slug: string; name: string } | null;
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

export type HomeCard = { id: "spend" | "month" | "lastfy" | "tv"; label: string; value: string; sub: string };
export type HomeBrandRow = Record<FyMedium, string> & { brand: string; business: string; fytd: string; py: string; pct: string | null; isNew: boolean };
export type HomeFigure = { label: string; value: string; sub?: string };
/** A snapshot card: its figures, or a message in their place. */
export type HomeSnapshot = { title: string; sub: string; figures: HomeFigure[] | null; message: string | null };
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
    /** Reported months only, BDT Mn per medium (TV, Digital, Print, OOH) and the month's Grand total. */
    monthly: { label: string; values: Record<FyMedium, number>; total: number }[];
    bars: { title: string; sub: string; items: { name: string; value: number }[] };
    brands: HomeBrandRow[];
  } | null;
  atl: HomeSnapshot;
  digital: HomeSnapshot;
};

const TOP_BRANDS = 8;
const pct = (part: number, total: number) => `${Math.round((part / total) * 100)}%`;
/** A table cell in BDT Mn without the unit; a dash where it shows as 0.00. */
const cell = (n: number) => { const t = mnNum(n); return t === "0.00" ? ZERO : t; };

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
  const cards: HomeCard[] = [
    { id: "spend", label: "Spend to date", value: formatMn(gt.fytd), sub: `${range ?? "No months reported"} · ${reported} of 12 months of FY ${view.fyLabel}` },
    { id: "month", label: `${view.lastReportedLabel ?? "Latest month"} spend`, value: formatMn(last), sub: reported ? monthSub : "No months reported" },
    { id: "lastfy", label: `FY ${view.lastFyLabel} full year`, value: formatMn(gt.py), sub: gt.pct === null ? ZERO : `${gt.pct}% spent so far` },
    { id: "tv", label: "TV share of spend", value: share("TV"), sub: (["Digital", "Print", "OOH"] as const).map((m) => `${m} ${share(m)}`).join(" · ") },
  ];

  const monthly = monthLabels.slice(0, reported).map((label, i) => ({
    label,
    values: Object.fromEntries(FY_MEDIA.map((m) => [m, byMedium[m].grandTotal.m[i] ?? 0])) as Record<FyMedium, number>,
    total: gt.m[i] ?? 0,
  }));

  const lines = view.groups.flatMap((g) => g.lines.map((l) => ({ group: g.name, l })));
  const desc = <T extends { value: number }>(xs: T[]) => xs.filter((x) => x.value > 0).sort((a, b) => b.value - a.value);
  const bars = input.business
    ? { title: "Top brands", sub: "FY to date, BDT Mn", items: desc(lines.map(({ l }) => ({ name: l.name, value: l.fytd }))).slice(0, TOP_BRANDS) }
    : { title: "Spend by business", sub: "FY to date, BDT Mn", items: desc(view.groups.map((g) => ({ name: g.name, value: g.total.fytd }))) };

  // Each brand's FY to date per medium is that brand's line in the medium's 3.2 view (same group, same brand name).
  const mediumOf = (m: FyMedium, group: string, brand: string) =>
    byMedium[m].groups.find((g) => g.name === group)?.lines.find((x) => normName(x.name) === normName(brand))?.fytd ?? 0;
  const brands: HomeBrandRow[] = [...lines].sort((a, b) => b.l.fytd - a.l.fytd).map(({ group, l }) => ({
    brand: l.name,
    business: group,
    ...(Object.fromEntries(FY_MEDIA.map((m) => [m, cell(mediumOf(m, group, l.name))])) as Record<FyMedium, string>),
    fytd: cell(l.fytd),
    py: cell(l.py),
    pct: l.pct === null ? null : `${l.pct}%`,
    isNew: l.pct === null,
  }));

  return { view, part: { fyLabel: view.fyLabel, lastFyLabel: view.lastFyLabel, spendToDate: gt.fytd, media, cards, monthly, bars, brands } };
}

/** The first ATL category of the chosen business in the 2.1 order, in its latest month with data: 2.1's detail cards. */
function atlSnapshot(input: HomeInput): HomeSnapshot {
  const v = atlView({ sources: input.atl, catalog: input.catalog, business: input.business, params: { month: null, cat: null, cmonth: null, focus: null, from: null } });
  const d = v.detail;
  if (v.empty || !d) return { title: "ATL snapshot", sub: "", figures: null, message: "No ATL data yet." };
  const data = input.atl.find((s) => s.slug === d.slug)?.data;
  const sub = [data?.category ? `${data.category} category` : "", data?.tg ? `TG ${data.tg}` : ""].filter(Boolean).join(", ");
  const title = `ATL snapshot · ${d.title}${d.monthLabel ? `, ${d.monthLabel}` : ""}`;
  const c = d.cards;
  if (!c) return { title, sub, figures: null, message: `No ${d.title} activity this month.` };
  return {
    title,
    sub,
    figures: [
      { label: "GRP", value: grpText(c.grp) },
      { label: "SOV", value: pctText(c.sov), sub: `rank ${c.rank} of ${c.onAir}` },
      { label: "1+ reach", value: c.reach > 0 ? wholePct(c.reach) : ZERO },
      { label: "CPRP", value: c.cprp > 0 ? bdtText(c.cprp) : ZERO },
    ],
    message: null,
  };
}

/** The latest month in the Digital data of the businesses in view: 2.2's cards for that month, spend in BDT Mn at the
 *  rate as 2.4 converts it. Ads live: that month's ad rows with spend above 0. */
function digitalSnapshot(input: HomeInput): HomeSnapshot {
  const none: HomeSnapshot = { title: "Digital snapshot", sub: "", figures: null, message: "No digital data yet." };
  const base = { sources: input.digital, files: input.digitalFiles, brandOf: input.catalog.brandOf, business: input.business };
  const params = { platform: "all" as const, brand: null, month: null, tab: null, all: false };
  const all = digitalView({ ...base, params });
  const month = all.months[all.months.length - 1]?.key;
  if (all.empty || !month) return none;
  const c = digitalView({ ...base, params: { ...params, month } }).cards;
  const rate = usableRate(input.rate);
  const live = sourcesInView(input.digital, input.business, input.digitalFiles).sources
    .flatMap((s) => s.data.dig)
    .filter((o) => o.m === month && (o.spend ?? 0) > 0).length;
  return {
    title: `Digital snapshot · ${listNames(all.businesses)}, ${monthLabel(month)}`,
    sub: `Meta, YouTube, TikTok · spend in BDT Mn (at BDT ${rateText(rate)} per USD)`,
    figures: [
      { label: "Spend", value: formatMn((c.spend * rate) / 1e6) },
      { label: "Impressions", value: shortCount(c.imp) },
      { label: "Views", value: shortCount(c.views) },
      { label: "Ads live", value: live.toLocaleString("en-US") },
    ],
    message: null,
  };
}
