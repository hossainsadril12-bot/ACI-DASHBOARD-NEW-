import { rowInScope, type BusinessScope } from "@/lib/business-scope";
import type { FyRow } from "@/lib/ingest/readers/fy";
import { fyMonthLabels, fyMonths, fyName, fyStartOfDate } from "@/lib/fy";
import { formatTaka } from "@/lib/money";
import { isIsoDate } from "@/lib/month";
import { brandParts, siteBrand } from "@/lib/ooh/business";
import { canSpread, fyCost, fyStartsOf, isLive, monthCost, perMonth, siteStatus, type SiteStatus } from "@/lib/ooh/cost";
import { DIVISIONS, divisionOf, type DivisionName } from "@/lib/ooh/divisions";
import { normName } from "@/lib/names-normal";
import { project } from "@/lib/ooh/map-geometry";
import { hasPin, type OohSite } from "@/lib/ooh/site";
import { fySpendView, type FySpendInput } from "@/lib/pages/fy-spend";
import { mnText } from "@/lib/pages/mn-format";
import { DASH, NO_DATES } from "@/lib/pages/ooh-texts";
import { r6, sum } from "@/lib/pages/numbers";
import type { Catalog } from "@/store/catalog";

// 2.3 OOH Media Performance: the billboard sites (and the FY report's OOH rows) as the page's figures and texts.
// Pure; the page only renders this. Builders keep full precision (r6 for BDT Mn); display rounding happens here.

export type OohMetric = "sites" | "cost";
export type OohParams = { fy: number | null; metric: OohMetric };

export function parseOohParams(sp: Record<string, string | string[] | undefined>): OohParams {
  const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
  const fyText = first(sp.fy);
  const fy = typeof fyText === "string" && /^\d{4}$/.test(fyText) ? Number(fyText) : null;
  return { fy: fy !== null && fy >= 2020 && fy <= 2099 ? fy : null, metric: first(sp.metric) === "cost" ? "cost" : "sites" };
}

export type OohInput = {
  sites: OohSite[];
  catalog: Pick<Catalog, "brandOf" | "businessOf" | "businesses">;
  /** The Business filter; null = All businesses, else one business or a set (a person's businesses; a row of an unknown business is hidden). */
  business: BusinessScope;
  /** The active FY report; null without one. */
  fy: { rows: FyRow[]; fyStart: number } | null;
  params: OohParams;
  /** "YYYY-MM-DD", Dhaka. */
  today: string;
};

/** `raw` is the figure the text shows, unrounded: a count, BDT Mn, or a fraction for the share; null when the text is a dash. */
export type OohKpi = { id: "sites" | "live" | "fycost" | "spend" | "share"; label: string; value: string; raw: number | null; unit: "BDT Mn" | null; note: string };
export type OohSiteView = {
  id: string; sl: string; location: string; city: string; brand: string; size: string; vendor: string;
  /** Business name, or "–". */
  business: string;
  division: DivisionName | null;
  /** period: "2026-05-04 → 2027-05-03", or "–". */
  start: string; end: string; period: string;
  live: boolean;
  status: SiteStatus;
  /** Whole BDT ("3,26,094"), or "" when no cost. */
  costText: string;
  /** Whole BDT, NO_DATES (cost without valid dates), or "". */
  perMonthText: string;
  /** Whole BDT share in the chosen FY, or "". */
  fyText: string;
  pin: { lat: number; lng: number } | null;
  /** "24.5826, 90.3948", or "". */
  pinText: string;
  /** Latitude and longitude, 4 decimals, or "". */
  latText: string; lngText: string;
  photos: string[];
};
export type OohDivisionRow = {
  name: DivisionName; color: string; sites: number; live: number; contractMn: number; fyMn: number;
  /** "34%", or "–". */
  share: string;
  /** The two brands with most sites, joined " · ", or "–". */
  brands: string;
  /** "5 sites" / "1 site" / "1.23 Mn" / "–". */
  metricText: string;
  /** Up to 4, for the tooltip. */
  topBrands: { brand: string; sites: number }[];
};
/** BDT Mn. */
export type OohStack = { label: string; values: Record<string, number>; total: number };
export type OohPin = {
  id: string; x: number; y: number; division: DivisionName; location: string; brand: string; size: string; vendor: string;
  period: string; costText: string; live: boolean; photo: string | null;
};
export type OohView = {
  /** No sites in the view (after the Business filter). */
  empty: boolean;
  /** fyLabel "FY 2026-27", fyShort "2026-27". */
  fyStart: number; fyLabel: string; fyShort: string;
  /** Newest first. */
  fyOptions: { value: number; label: string }[];
  metric: OohMetric;
  kpis: OohKpi[];
  /** All 8, sorted by the metric (largest first, ties by sites, then name). */
  divisions: OohDivisionRow[];
  total: { sites: number; live: number; contractMn: number; fyMn: number };
  /** The sites with no usable pin (none, or outside Bangladesh), as one row before Total so the rows add up; null when all are on the map. */
  notOnMap: { sites: number; live: number; contractMn: number; fyMn: number; share: string } | null;
  /** Footnote part; text "" when count 0. */
  noPin: { count: number; text: string };
  pins: OohPin[];
  costByMonth: {
    /** Business keys in list order, then "none" ("No business") if any. */
    series: { key: string; label: string; index: number }[];
    /** Jul..Jun of the chosen FY. */
    columns: OohStack[];
    /** In series order; key is the series key. */
    businesses: { key: string; label: string; mn: number; share: string }[];
    totalMn: number;
    /** Footnote, "" when none. */
    unspread: string;
    empty: boolean;
  };
  /** By SL (blank last), then location. */
  sites: OohSiteView[];
  /** null without an FY report. */
  spend: null | {
    /** "FY 2026-27" and "FY 2025-26", as the top-level fyLabel. */
    fyLabel: string; lastFyLabel: string;
    /** Reported months only; series = top 3 OOH brands + "Other brands". */
    monthly: OohStack[];
    series: string[];
    /** OOH brands with FY-to-date spend, largest first. */
    bars: { name: string; value: number; py: number }[];
    /** "Includes credits of 1.25 Mn not shown as bars.", or "" when no line is negative. */
    creditNote: string;
  };
};

export { DASH, NO_DATES };
/** The cost-by-month series key for sites with no business. */
export const NONE = "none";
/** The FY spend series that groups the brands past the top 3. */
export const OTHER = "Other brands";
const TOP_SPEND = 3;
const LISTED = 3;

type Placed = { s: OohSite; biz: { slug: string; name: string } | null; brandId: number | null; division: DivisionName | null };

const mn = (taka: number) => r6(taka / 1e6);
const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);
const period = (s: OohSite) => (isIsoDate(s.start) && isIsoDate(s.end) && s.end >= s.start ? `${s.start} → ${s.end}` : DASH);
const costText = (s: OohSite) => (s.cost === null ? "" : formatTaka(s.cost));

/** "A, B, C +2 more". */
function listed(names: string[]): string {
  const more = names.length - LISTED;
  return `${names.slice(0, LISTED).join(", ")}${more > 0 ? ` +${more} more` : ""}`;
}

export function oohView(input: OohInput): OohView {
  const { catalog, params, today } = input;
  const placed: Placed[] = input.sites
    .map((s) => {
      const own = siteBrand(s.brand, catalog);
      return { s, biz: own?.business ?? null, brandId: own?.id ?? null, division: divisionOf(s.lat, s.lng) };
    })
    .filter((p) => rowInScope(input.business, p.biz?.slug, p.brandId));
  const shown = placed.map((p) => p.s);

  const current = fyStartOfDate(today);
  const starts = [...new Set([current, ...shown.flatMap(fyStartsOf)])].sort((a, b) => b - a);
  const fyStart = params.fy !== null && starts.includes(params.fy) ? params.fy : current;
  const fyShort = fyName(fyStart);

  const total = {
    sites: shown.length,
    live: shown.filter((s) => isLive(s, today)).length,
    contractMn: mn(sum(shown.map((s) => s.cost ?? 0))),
    fyMn: mn(sum(shown.map((s) => fyCost(s, fyStart)))),
  };

  // No pin = no usable coordinates; "outside" = coordinates that fall outside Bangladesh. Both stay off the map.
  const noPinNames = placed.filter((p) => !p.division && !hasPin(p.s)).map((p) => p.s.location);
  const outsideNames = placed.filter((p) => !p.division && hasPin(p.s)).map((p) => p.s.location);
  const noPin = {
    count: noPinNames.length + outsideNames.length,
    text: [
      noPinNames.length ? `${noPinNames.length} ${plural(noPinNames.length, "site has", "sites have")} no map pin yet: ${listed(noPinNames)}` : "",
      outsideNames.length ? `${outsideNames.length} ${plural(outsideNames.length, "site has a map pin", "sites have map pins")} outside Bangladesh: ${listed(outsideNames)}` : "",
    ].filter(Boolean).join("; "),
  };

  const pins: OohPin[] = placed.flatMap(({ s, division }) => {
    if (!division || !hasPin(s)) return [];
    const [x, y] = project(s.lng, s.lat);
    return [{
      id: s.id, x, y, division, location: s.location, brand: s.brand, size: s.size, vendor: s.vendor,
      period: period(s), costText: costText(s), live: isLive(s, today), photo: s.photos[0] ?? null,
    }];
  });

  const spendPart = input.fy ? spend(input, input.fy) : null;
  const pinned = placed.length - noPin.count;
  const kpis: OohKpi[] = [
    { id: "sites", label: "Billboard sites", value: String(total.sites), raw: total.sites, unit: null, note: `${pinned} on the map` },
    { id: "live", label: "Live today", value: String(total.live), raw: total.live, unit: null, note: "period covers today" },
    { id: "fycost", label: `Billboard cost FY ${fyShort}`, value: mnText(total.fyMn), raw: total.fyMn, unit: "BDT Mn", note: "contracts spread by day" },
    // Without an FY report both FY-report cards show a dash and the same note.
    ...(spendPart?.kpis ?? [
      { id: "spend" as const, label: "OOH spend to date", value: DASH, raw: null, unit: "BDT Mn" as const, note: "No FY spend report yet" },
      { id: "share" as const, label: "Share of total spend", value: DASH, raw: null, unit: null, note: "No FY spend report yet" },
    ]),
  ];

  return {
    empty: shown.length === 0,
    fyStart,
    fyLabel: `FY ${fyShort}`,
    fyShort,
    fyOptions: starts.map((value) => ({ value, label: `FY ${fyName(value)}` })),
    metric: params.metric,
    kpis,
    divisions: divisionRows(placed, fyStart, today, total.fyMn, params.metric),
    total,
    notOnMap: notOnMapRow(placed, fyStart, today, total.fyMn),
    noPin,
    pins,
    costByMonth: costByMonth(placed, catalog.businesses, fyStart),
    sites: siteRows(placed, fyStart, today),
    spend: spendPart?.view ?? null,
  };
}

function divisionRows(placed: Placed[], fyStart: number, today: string, totalFy: number, metric: OohMetric): OohDivisionRow[] {
  const rows = DIVISIONS.map((d): OohDivisionRow => {
    const mine = placed.filter((p) => p.division === d.name).map((p) => p.s);
    const fyMn = mn(sum(mine.map((s) => fyCost(s, fyStart))));
    // Counted ignoring case and spacing; shown as first spelt.
    const counts = new Map<string, { brand: string; sites: number }>();
    for (const s of mine) for (const b of brandParts(s.brand)) {
      const e = counts.get(normName(b)) ?? { brand: b, sites: 0 };
      e.sites++;
      counts.set(normName(b), e);
    }
    const topBrands = [...counts.values()]
      .sort((a, b) => b.sites - a.sites || a.brand.localeCompare(b.brand, "en"))
      .slice(0, 4);
    const sitesText = mine.length ? `${mine.length} ${plural(mine.length, "site", "sites")}` : DASH;
    return {
      name: d.name,
      color: d.color,
      sites: mine.length,
      live: mine.filter((s) => isLive(s, today)).length,
      contractMn: mn(sum(mine.map((s) => s.cost ?? 0))),
      fyMn,
      share: totalFy && fyMn ? `${Math.round((fyMn / totalFy) * 100)}%` : DASH,
      brands: topBrands.length ? topBrands.slice(0, 2).map((b) => b.brand).join(" · ") : DASH,
      metricText: metric === "sites" ? sitesText : fyMn ? `${mnText(fyMn)} Mn` : DASH,
      topBrands,
    };
  });
  const value = (r: OohDivisionRow) => (metric === "sites" ? r.sites : r.fyMn);
  return rows.sort((a, b) => value(b) - value(a) || b.sites - a.sites || a.name.localeCompare(b.name, "en"));
}

function notOnMapRow(placed: Placed[], fyStart: number, today: string, totalFy: number): OohView["notOnMap"] {
  const mine = placed.filter((p) => !p.division).map((p) => p.s);
  if (!mine.length) return null;
  const fyMn = mn(sum(mine.map((s) => fyCost(s, fyStart))));
  return {
    sites: mine.length,
    live: mine.filter((s) => isLive(s, today)).length,
    contractMn: mn(sum(mine.map((s) => s.cost ?? 0))),
    fyMn,
    share: totalFy && fyMn ? `${Math.round((fyMn / totalFy) * 100)}%` : DASH,
  };
}

function costByMonth(placed: Placed[], businesses: OohInput["catalog"]["businesses"], fyStart: number): OohView["costByMonth"] {
  const keyOf = (p: Placed) => p.biz?.slug ?? NONE;
  const listedBiz = businesses.filter((b) => placed.some((p) => p.biz?.slug === b.slug)).map((b) => ({ key: b.slug, label: b.name }));
  const keys = placed.some((p) => !p.biz) ? [...listedBiz, { key: NONE, label: "No business" }] : listedBiz;
  const series = keys.map((k, index) => ({ ...k, index }));

  const labels = fyMonthLabels(fyStart);
  const columns: OohStack[] = fyMonths(fyStart).map((month, i) => {
    const values = Object.fromEntries(series.map(({ key }) => [
      key, mn(sum(placed.filter((p) => keyOf(p) === key).map((p) => monthCost(p.s, month)))),
    ]));
    return { label: labels[i], values, total: r6(sum(Object.values(values))) };
  });

  const byBiz = series.map(({ key, label }) => ({ key, label, mn: mn(sum(placed.filter((p) => keyOf(p) === key).map((p) => fyCost(p.s, fyStart)))) }));
  const totalMn = r6(sum(byBiz.map((b) => b.mn)));
  const unspread = placed.filter((p) => (p.s.cost ?? 0) > 0 && !canSpread(p.s)).map((p) => p.s.location);
  return {
    series,
    columns,
    // A share is "–" when nothing spreads into this FY (total 0).
    businesses: byBiz.map((b) => ({ ...b, share: totalMn ? `${Math.round((b.mn / totalMn) * 100)}%` : DASH })),
    totalMn,
    unspread: unspread.length
      ? `${unspread.length} ${plural(unspread.length, "site has", "sites have")} a cost but no valid start and end date, so ${plural(unspread.length, "it", "they")} can't be spread over months: ${listed(unspread)}`
      : "",
    empty: totalMn === 0,
  };
}

function siteRows(placed: Placed[], fyStart: number, today: string): OohSiteView[] {
  const sorted = [...placed].sort((a, b) => {
    const sa = a.s.sl ?? Infinity, sb = b.s.sl ?? Infinity;
    return sa !== sb ? (sa < sb ? -1 : 1) : a.s.location.localeCompare(b.s.location, "en");
  });
  return sorted.map(({ s, biz, division }) => {
    const spreads = canSpread(s);
    return {
      id: s.id, sl: s.sl === null ? "" : String(s.sl), location: s.location, city: s.city, brand: s.brand, size: s.size, vendor: s.vendor,
      business: biz?.name ?? DASH,
      division,
      start: s.start, end: s.end, period: period(s),
      live: isLive(s, today),
      status: siteStatus(s, today),
      costText: costText(s),
      perMonthText: spreads ? formatTaka(Math.round(perMonth(s)!)) : (s.cost ?? 0) > 0 ? NO_DATES : "",
      fyText: spreads ? formatTaka(Math.round(fyCost(s, fyStart))) : "",
      pin: hasPin(s) ? { lat: s.lat, lng: s.lng } : null,
      pinText: hasPin(s) ? `${s.lat.toFixed(4)}, ${s.lng.toFixed(4)}` : "",
      latText: hasPin(s) ? s.lat.toFixed(4) : "",
      lngText: hasPin(s) ? s.lng.toFixed(4) : "",
      photos: s.photos,
    };
  });
}

/** The FY report's part: the spend and share KPIs, and the OOH brand bars and monthly stacks (BDT Mn). */
function spend(input: OohInput, fy: NonNullable<OohInput["fy"]>): { kpis: OohKpi[]; view: NonNullable<OohView["spend"]> } {
  const base: FySpendInput = {
    rows: fy.rows, fyStart: fy.fyStart, businessOf: input.catalog.businessOf, brandOf: input.catalog.brandOf, business: input.business, media: "All",
  };
  const all = fySpendView(base);
  const ooh = fySpendView({ ...base, media: "OOH" });
  const card = all.cards.find((c) => c.medium === "OOH");
  const toDate = card?.fytd ?? 0;
  const py = card?.py ?? 0;
  const allToDate = all.grandTotal.fytd;

  const allLines = ooh.groups.flatMap((g) => g.lines);
  const lines = allLines.filter((l) => l.fytd > 0).sort((a, b) => b.fytd - a.fytd);
  // Credits (negative lines) are in the KPI but not in the bars, so the page says how much.
  const credits = r6(sum(allLines.filter((l) => l.fytd < 0).map((l) => l.fytd)));
  const bars = lines.map((l) => ({ name: l.name, value: l.fytd, py: l.py }));
  const series = [...lines.slice(0, TOP_SPEND).map((l) => l.name), ...(lines.length > TOP_SPEND ? [OTHER] : [])];
  const monthly: OohStack[] = ooh.monthLabels.slice(0, ooh.reported).map((label, i) => {
    const values: Record<string, number> = {};
    lines.forEach((l, j) => {
      const key = j < TOP_SPEND ? l.name : OTHER;
      values[key] = r6((values[key] ?? 0) + (l.m[i] ?? 0));
    });
    return { label, values, total: r6(sum(Object.values(values))) };
  });

  // "Jul–Oct'26"; one month reported shows just its label; none says so.
  const months = !all.reported ? "No months reported yet" : all.reported === 1 ? all.lastReportedLabel! : `Jul–${all.lastReportedLabel}`;
  // Judged on the text shown, so a credit that rounds to 0.00 Mn gets no note.
  const creditText = mnText(-credits);
  const creditNote = creditText === mnText(0) ? "" : `Includes credits of ${creditText} Mn not shown as bars.`;
  const kpis: OohKpi[] = [
    { id: "spend", label: "OOH spend to date", value: mnText(toDate), raw: toDate, unit: "BDT Mn", note: `${months} · FY media spend report` },
    {
      id: "share", label: "Share of total spend", value: allToDate ? `${((toDate / allToDate) * 100).toFixed(1)}%` : DASH, raw: allToDate ? toDate / allToDate : null, unit: null,
      note: `FY ${all.lastFyLabel} OOH: ${mnText(py)} Mn`,
    },
  ];
  return { kpis, view: { fyLabel: `FY ${all.fyLabel}`, lastFyLabel: `FY ${all.lastFyLabel}`, monthly, series, bars, creditNote } };
}
