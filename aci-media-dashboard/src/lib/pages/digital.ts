import { hasBrandLimit, inScope, isOneBusiness, rowInScope, scopeText, type BusinessScope } from "@/lib/business-scope";
import { DCOLS, xnum, type DigitalAd, type DigitalData, type DigitalRawRow } from "@/lib/ingest/readers/digital";
import { monthLabel } from "@/lib/ingest/cells";
import { isMonth } from "@/lib/month";
import { normName } from "@/lib/names-normal";
import { r6, sum, tidy } from "@/lib/pages/numbers";

// 2.2 Digital Media Performance: his Digital files (one per business) as the page's numbers, in USD as uploaded.
// Pure; the page only renders this. Values stay unrounded; rounding happens in the text helpers below.

export const PLATFORMS = ["Meta", "YouTube", "TikTok"] as const;
export type Platform = (typeof PLATFORMS)[number];
export type PlatformChoice = Platform | "all";
/** One `digital:<slug>` dataset with its business's name. */
export type DigitalSource = { slug: string; name: string; data: DigitalData };
export type BrandOf = (name: string) => { id?: number; name: string } | null;
export type Business = BusinessScope;
export type DigitalParams = { platform: PlatformChoice; brand: string | null; month: string | null; tab: Platform | null; all: boolean };

/** The single-character marker for a value that cannot be worked out. */
export const ZERO = "–";
export const PAGE_ROWS = 50;
const MAX_BRAND = 120;
const LINK_CHARS = 28;

// ---- Address parameters --------------------------------------------------------------------------------------------

type SearchParams = Record<string, string | string[] | undefined>;
const str = (sp: SearchParams, k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : "");

/** Exactly "Meta", "YouTube" or "TikTok"; anything else is All. */
export function parsePlatform(v: unknown): PlatformChoice {
  return (PLATFORMS as readonly unknown[]).includes(v) ? (v as Platform) : "all";
}

/** The 2.2 address parameters, allowlisted by shape: strings only; anything else falls back. The view then checks
 *  that the brand and month are in view. */
export function parseDigitalParams(sp: SearchParams): DigitalParams {
  const brand = tidy(str(sp, "brand"));
  const month = str(sp, "month");
  const tab = parsePlatform(sp.tab);
  return {
    platform: parsePlatform(sp.platform),
    brand: brand && brand.length <= MAX_BRAND ? brand : null,
    month: isMonth(month) ? month : null,
    tab: tab === "all" ? null : tab,
    all: str(sp, "all") === "1",
  };
}

/** The /digital-performance address: the set pairs in a fixed order, defaults left out, values encoded. */
export function digitalHref(p: DigitalParams): string {
  const pairs: [string, string][] = [];
  if (p.platform !== "all") pairs.push(["platform", p.platform]);
  if (p.brand) pairs.push(["brand", p.brand]);
  if (p.month) pairs.push(["month", p.month]);
  if (p.tab) pairs.push(["tab", p.tab]);
  if (p.all) pairs.push(["all", "1"]);
  return `/digital-performance${pairs.length ? `?${pairs.map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join("&")}` : ""}`;
}

// ---- Shared with 2.4 -----------------------------------------------------------------------------------------------

/** "none-shown": Digital files exist, but every one belongs to a business that is hidden or not in the catalog. */
export type Empty = "no-data" | "none-shown" | "no-business" | null;

const KEY = "digital:";

/** The active `digital:<slug>` datasets as sources, named as the catalog names the business. A file whose business is
 *  hidden or not in the catalog is left out, as ATL leaves it out (an upload always creates the catalog business). */
export function digitalSources(loaded: { key: string; data: DigitalData }[], businesses: { slug: string; name: string; hidden: boolean }[]): DigitalSource[] {
  return loaded.flatMap(({ key, data }) => {
    if (!key.startsWith(KEY)) return [];
    const slug = key.slice(KEY.length);
    const biz = businesses.find((b) => b.slug === slug);
    if (!biz || biz.hidden) return [];
    return [{ slug, name: biz.name, data }];
  });
}

type Stack = { values: Record<Platform, number>; total: number };
/** The stacked chart's geometry: each column's height as a % of the biggest month total, each platform's % of its column. */
export function stackScale(monthly: Stack[]): { height: number; parts: Record<Platform, number> }[] {
  const max = Math.max(0, ...monthly.map((m) => m.total));
  return monthly.map((m) => ({
    height: max ? r6((m.total / max) * 100) : 0,
    parts: Object.fromEntries(PLATFORMS.map((p) => [p, m.total ? r6((m.values[p] / m.total) * 100) : 0])) as Record<Platform, number>,
  }));
}

/** One chart column read out: each platform with spend, then the total ("Jul'26: Meta $30,000, total $30,000"). */
export function monthText(m: Stack & { label: string }, text: (n: number) => string, unit = ""): string {
  const parts = PLATFORMS.flatMap((p) => (m.values[p] > 0 ? [`${p} ${text(m.values[p])}`] : []));
  return `${m.label}: ${[...parts, `total ${text(m.total)}`].join(", ")}${unit}`;
}
export const digitalMonthText = (m: DigitalView["monthly"][number]) => monthText(m, (n) => usd(n, 0));

/** One source with only the rows a person limited to some of its business's brands may see (dig and the raw tables). */
function onlyTheirBrands(s: DigitalSource, business: Business, brandOf: BrandOf): DigitalSource {
  const mine = (b: unknown) => rowInScope(business, s.slug, brandOf(String(b ?? ""))?.id);
  const raw = Object.fromEntries(PLATFORMS.map((p) => [p, s.data.raw[p].filter((r) => mine(r.r[0]))])) as DigitalData["raw"];
  return { ...s, data: { dig: s.data.dig.filter((o) => mine(o.b)), raw } };
}

/** The datasets the Business filter keeps, each with only the rows of the person's brands, and why the page is empty
 *  when none. `files` counts the active Digital files before digitalSources left any out. */
export function sourcesInView(sources: DigitalSource[], business: Business, brandOf: BrandOf, files = sources.length): { empty: Empty; sources: DigitalSource[] } {
  if (!sources.length) return { empty: files > 0 ? "none-shown" : "no-data", sources: [] };
  const kept = sources.filter((s) => inScope(business, s.slug)).map((s) => (hasBrandLimit(business, s.slug) ? onlyTheirBrands(s, business, brandOf) : s));
  return { empty: kept.length ? null : "no-business", sources: kept };
}

/** A brand by its catalog full name, else as the file names it. */
export const fullName = (brandOf: BrandOf) => (b: string) => brandOf(b)?.name ?? b;

/** Sums and rates over ads. CPV is the spend of the rows with views ÷ all views. A rate is null when its denominator is 0. */
export function adTotals(ads: DigitalAd[]) {
  const add = (f: (o: DigitalAd) => number | undefined) => r6(sum(ads.map((o) => f(o) ?? 0)));
  const spend = add((o) => o.spend), imp = add((o) => o.imp), views = add((o) => o.views), clicks = add((o) => o.clicks);
  const viewSpend = r6(sum(ads.filter((o) => (o.views ?? 0) > 0).map((o) => o.spend ?? 0)));
  return {
    spend, imp, views, clicks,
    reach: add((o) => o.reach),
    eng: add((o) => o.eng),
    cpm: imp ? (spend * 1000) / imp : null,
    cpv: views ? viewSpend / views : null,
    ctr: imp ? clicks / imp : null,
    cpc: clicks ? spend / clicks : null,
  };
}

/** Grouped sums, biggest first (equal values keep first-seen order), only those above 0. */
export function barsOf<T>(items: T[], key: (x: T) => string, value: (x: T) => number): { name: string; value: number }[] {
  const m = new Map<string, number>();
  for (const x of items) m.set(key(x), (m.get(key(x)) ?? 0) + value(x));
  return [...m].map(([name, v]) => ({ name, value: r6(v) })).filter((b) => b.value > 0).sort((a, b) => b.value - a.value);
}

/** "Toiletries, Hygiene and Salt". */
export const listNames = (names: string[]) => (names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`);

/** The address when it is http(s), normalised; anything else (javascript:, data:, "NA", a bare domain) is null. */
export function safeLink(url: unknown): string | null {
  if (typeof url !== "string" || !url.trim()) return null;
  try {
    const u = new URL(url.trim());
    return u.protocol === "http:" || u.protocol === "https:" ? u.href : null;
  } catch {
    return null;
  }
}

// ---- Column formats ------------------------------------------------------------------------------------------------

export type Kind = "text" | "count" | "usd2" | "usd3" | "usd4" | "pct2" | "dec1" | "dec2" | "spend";
const VP = (n: number, k: Kind): Kind[] => Array<Kind>(n).fill(k);
/** One kind per DCOLS heading, as his DFMT (template.html 467) formats them. */
const KINDS: Record<Platform, Kind[]> = {
  Meta: ["text", "text", "text", "text", "text", "count", "count", "usd2", "count", "usd3", ...VP(5, "count"), "count", "usd3", "count", "pct2", "usd2", "dec2", "pct2", "spend"],
  YouTube: ["text", "text", "text", "text", "text", "count", "usd2", "count", "usd4", ...VP(4, "pct2"), "count", "pct2", "usd2", "count", "dec1", "spend"],
  TikTok: ["text", "text", "text", "text", "text", "count", "count", "usd2", "count", "usd4", ...VP(4, "count"), "count", "pct2", "usd2", "dec2", "spend"],
};
/** Counts and spend are added in a table's Total row; rates are not. */
const ADDED = new Set<Kind>(["count", "spend"]);

const fixed = (n: number, d: number) => n.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
/** "$1,234.50": "$" with en-US grouping and `decimals`; never "-$0.00". */
export function usd(n: number, decimals: number): string {
  const t = fixed(Math.abs(n), decimals);
  return `${n < 0 && /[1-9]/.test(t) ? "-" : ""}$${t}`;
}

/** `n` in K, M or B; `wholeFromTen` drops the decimals from 10 of the unit up. Moves up a unit when rounding reaches 1000. */
function short(n: number, wholeFromTen: boolean): { sign: string; text: string } {
  const a = Math.abs(n), sign = n < 0 ? "-" : "";
  const units = [[1e3, 1, "K"], [1e6, 1, "M"], [1e9, 2, "B"]] as const;
  const places = (j: number) => (wholeFromTen && Number((a / units[j][0]).toFixed(units[j][1])) >= 10 ? 0 : units[j][1]);
  let i = a >= 1e9 ? 2 : a >= 1e6 ? 1 : a >= 1e3 ? 0 : -1;
  if (i < 0) { if (Math.round(a) < 1000) return { sign, text: `${Math.round(a)}` }; i = 0; }
  while (i < 2 && Number((a / units[i][0]).toFixed(places(i))) >= 1000) i++;
  return { sign, text: `${(a / units[i][0]).toFixed(places(i))}${units[i][2]}` };
}

/** "950", "1.2K", "3.4M", "1.05B" (his `sh`), moving up a unit when rounding reaches 1000. */
export function shortCount(n: number): string {
  const { sign, text } = short(n, false);
  return `${sign}${text}`;
}
/** A chart total in short form: "$1.2K" below 10 of its unit, "$12K" from there up. */
export function usdShort(n: number): string {
  const { sign, text } = short(n, true);
  return `${sign}$${text}`;
}
/** A fraction as a percent with 2 decimals: "0.26%". */
export const pct2 = (f: number) => `${fixed(f * 100, 2)}%`;
/** A whole number with en-US grouping. */
export const whole = (n: number) => fixed(n, 0);

/** One table cell as his sheet holds it: a blank cell blank, his text as written, a number in its column's format. */
export function cellFormat(platform: Platform, columnIndex: number, value: string | number | null): string {
  if (value === null) return "";
  if (typeof value === "string") return value;
  switch (KINDS[platform][columnIndex]) {
    case "count": return whole(value);
    case "usd2": case "spend": return usd(value, 2);
    case "usd3": return usd(value, 3);
    case "usd4": return usd(value, 4);
    case "pct2": return pct2(value);
    case "dec1": return fixed(value, 1);
    case "dec2": return fixed(value, 2);
    default: return String(value);
  }
}

// ---- The view ------------------------------------------------------------------------------------------------------

export type Cell = { text: string; href?: string | null; title?: string };
export type DigitalTable = {
  platform: Platform; title: string; columns: string[];
  /** Rows after Brand and Month, in file order; the first 50 unless all=1. */
  rows: { business: string; cells: Cell[]; /** The same cells as raw values (counts, USD and fractions as numbers), for the downloads. */ raw: (string | number | null)[] }[];
  /** One format kind per column, as the page formats it. */
  kinds: Kind[];
  /** Added counts and spend over every row (not only those shown); null where the column is a rate or text. */
  total: (number | null)[];
  totalCells: string[];
  count: number;
  cut: boolean;
};
export type DigitalView = {
  empty: Empty;
  /** The businesses in view, in source order. */
  businesses: string[];
  /** Business is All or a set of businesses: the tables name the business under each brand. */
  showBusiness: boolean;
  /** The parameters in force: a brand or month not in view is dropped. */
  params: DigitalParams;
  brands: string[];
  months: { key: string; label: string }[];
  cards: { spend: number; ads: number; imp: number; reach: number; views: number; clicks: number; cpm: number | null; cpv: number | null; ctr: number | null; cpc: number | null };
  /** Every month in the data, with USD per platform under the Business, Platform and Brand filters (not Month). */
  monthly: { month: string; label: string; values: Record<Platform, number>; total: number }[];
  bars: { title: string; sub: string; items: { name: string; value: number }[] };
  tables: DigitalTable[];
  /** The table shown: the chosen platform, else the asked tab, else the first with rows. */
  tab: Platform;
};
export type DigitalInput = {
  sources: DigitalSource[]; brandOf: BrandOf; business: Business; params: DigitalParams;
  /** Active Digital files before the catalog left any out; defaults to the sources. */
  files?: number;
};

const TITLES: Record<Platform, string> = { Meta: "Meta (Facebook & Instagram) · ads data", YouTube: "YouTube · ads data", TikTok: "TikTok · ads data" };

export function digitalView(input: DigitalInput): DigitalView {
  const { empty, sources } = sourcesInView(input.sources, input.business, input.brandOf, input.files);
  const name = fullName(input.brandOf);
  const ads = sources.flatMap((s) => s.data.dig.map((o) => ({ o, biz: s.name, brand: name(o.b) })));

  const brands = [...new Set(ads.map((a) => a.brand))].sort((a, b) => a.localeCompare(b, "en"));
  const monthKeys = [...new Set(ads.map((a) => a.o.m).filter((m): m is string => !!m))].sort();
  const asked = input.params;
  const brand = asked.brand ? brands.find((b) => normName(b) === normName(asked.brand!)) ?? null : null;
  const month = asked.month && monthKeys.includes(asked.month) ? asked.month : null;
  const { platform } = asked;

  const byBrandMonth = (b: string, m: string | null) => (!brand || b === brand) && (!month || m === month);
  // The chart shows every month (the spec: "all months even when a Month filter is set"), so it skips only that filter.
  const trend = ads.filter((a) => (platform === "all" || a.o.p === platform) && (!brand || a.brand === brand));
  const shown = trend.filter((a) => !month || a.o.m === month);
  const t = adTotals(shown.map((a) => a.o));

  const monthly = monthKeys.map((m) => {
    const values = Object.fromEntries(PLATFORMS.map((p) => [p, r6(sum(trend.filter((a) => a.o.m === m && a.o.p === p).map((a) => a.o.spend ?? 0)))])) as Record<Platform, number>;
    return { month: m, label: monthLabel(m), values, total: r6(sum(PLATFORMS.map((p) => values[p]))) };
  });

  const one = isOneBusiness(input.business);
  const bars = one
    ? { title: "Spend by brand", sub: "USD, current filters", items: barsOf(shown, (a) => a.brand, (a) => a.o.spend ?? 0) }
    : { title: "Spend by business", sub: "USD", items: barsOf(shown, (a) => a.biz, (a) => a.o.spend ?? 0) };

  const tables = PLATFORMS.map((p) => {
    const rows = sources.flatMap((s) => s.data.raw[p].map((r) => ({ r, biz: s.name, brand: name(String(r.r[0] ?? "")) })))
      .filter((x) => byBrandMonth(x.brand, x.r.m));
    return tableOf(p, rows, asked.all);
  });
  const tab = platform !== "all" ? platform : asked.tab ?? tables.find((x) => x.count > 0)?.platform ?? "Meta";

  return {
    empty,
    businesses: sources.map((s) => s.name),
    showBusiness: !one,
    params: { platform, brand, month, tab: asked.tab, all: asked.all },
    brands,
    months: monthKeys.map((m) => ({ key: m, label: monthLabel(m) })),
    cards: { spend: t.spend, ads: shown.length, imp: t.imp, reach: t.reach, views: t.views, clicks: t.clicks, cpm: t.cpm, cpv: t.cpv, ctr: t.ctr, cpc: t.cpc },
    monthly,
    bars,
    tables,
    tab,
  };
}

function tableOf(p: Platform, rows: { r: DigitalRawRow; biz: string; brand: string }[], all: boolean): DigitalTable {
  const columns = DCOLS[p];
  const kinds = KINDS[p];
  const link = columns.indexOf("Content Link");
  const cut = !all && rows.length > PAGE_ROWS;
  // A cell is added as the reader reads it for the cards (text "1,234" is 1234), so the totals and the cards agree.
  const total = columns.map((_, i) => (i > 0 && ADDED.has(kinds[i]) ? r6(sum(rows.map((x) => xnum(x.r.r[i]) ?? 0))) : null));
  return {
    platform: p,
    title: TITLES[p],
    columns,
    kinds,
    rows: (cut ? rows.slice(0, PAGE_ROWS) : rows).map(({ r, biz, brand }) => ({
      business: biz,
      // A numeric column's cell is read as the cards and the Total row read it (text "1,234" is 1234); text stays text.
      raw: columns.map((_, i): string | number | null => {
        if (i === 0) return brand;
        if (i === 1) return r.m ? monthLabel(r.m) : (r.r[i] as string | number | null);
        const v = r.r[i];
        if (!(i > 1 && kinds[i] !== "text" && typeof v === "string")) return v;
        const n = xnum(v);
        // A pct column holds fractions: his text "1.5%" is 0.015, not 1.5.
        return n === null ? v : kinds[i] === "pct2" && /%\s*$/.test(v) ? r6(n / 100) : n;
      }),
      cells: columns.map((_, i): Cell => {
        if (i === 0) return { text: brand };
        if (i === 1) return { text: r.m ? monthLabel(r.m) : cellFormat(p, i, r.r[i]) };
        if (i === link) {
          const text = cellFormat(p, i, r.r[i]);
          return { text: text.length > LINK_CHARS ? `${text.slice(0, LINK_CHARS)}…` : text, href: safeLink(r.r[i]), title: text };
        }
        return { text: cellFormat(p, i, r.r[i]) };
      }),
    })),
    total,
    totalCells: total.map((v, i) => (i === 0 ? "Total" : v === null ? "" : kinds[i] === "spend" ? usd(v, 2) : whole(v))),
    count: rows.length,
    cut,
  };
}

// ---- Page text: the copy the components print, kept here so it is tested once ---------------------------------------

/** "Toiletries, Hygiene and Salt business · Meta (Facebook, Instagram), YouTube and TikTok · spend in USD". */
export function digitalSubline(businesses: string[]): string {
  return `${listNames(businesses)} business · Meta (Facebook, Instagram), YouTube and TikTok · spend in USD`;
}

/** "No digital file for Salt yet." Takes a name, or the scope (read mid-sentence: "your businesses" for a set). */
export const noFileText = (business: string | BusinessScope) => `No digital file for ${typeof business === "string" ? business : scopeText(business)} yet.`;
const NONE_SHOWN = "No digital file for the businesses shown.";

/** The empty-state title on 2.2 and 2.4 when files exist but none is in view. */
export const emptyTitle = (empty: "none-shown" | "no-business", business: string | BusinessScope) => (empty === "none-shown" ? NONE_SHOWN : noFileText(business));

const rate = (prefix: string, v: number | null, text: (n: number) => string) => `${prefix} ${v === null ? ZERO : text(v)}`;

/** The five cards, in page order. */
export function digitalCardText(c: DigitalView["cards"]): { id: string; label: string; value: string; sub: string }[] {
  return [
    { id: "spend", label: "Spend", value: usd(c.spend, 0), sub: `${whole(c.ads)} ads / placements` },
    { id: "imp", label: "Impressions", value: shortCount(c.imp), sub: rate("CPM", c.cpm, (n) => usd(n, 2)) },
    { id: "reach", label: "Reach", value: shortCount(c.reach), sub: "added across ads, not de-duplicated" },
    { id: "views", label: "Video views", value: shortCount(c.views), sub: rate("CPV", c.cpv, (n) => usd(n, 4)) },
    { id: "clicks", label: "Clicks", value: shortCount(c.clicks), sub: `${rate("CTR", c.ctr, pct2)} · ${rate("CPC", c.cpc, (n) => usd(n, 3))}` },
  ];
}

/** "Same headings as the sheet · 50 of 51 rows · 23 columns, choose them with Columns". */
export function tableSub(t: DigitalTable): string {
  return `Same headings as the sheet · ${whole(t.rows.length)} of ${whole(t.count)} rows · ${t.columns.length} columns, choose them with Columns`;
}

/** The paging button: only when there are more than 50 rows. */
export function showToggle(t: DigitalTable, all: boolean): string | null {
  if (t.count <= PAGE_ROWS) return null;
  return all ? "Show first 50" : `Show all ${whole(t.count)} rows`;
}

export const tabLabel = (t: DigitalTable) => `${t.platform} (${whole(t.count)})`;
export const tableEmptyText = (p: Platform) => `No ${p} rows for these filters.`;
export const TOTAL_NOTE = "Total row adds spend and count columns only; rates (CPM, CPV, CTR, frequency) aren't added up.";
