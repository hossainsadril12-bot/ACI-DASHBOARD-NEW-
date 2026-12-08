import { monthLabel } from "@/lib/ingest/cells";
import type { ColumnKind, Report, ReportChart, ReportColumn, ReportKey, ReportRow, ReportTable } from "@/lib/export/report";
import { digitalSources, digitalSubline, digitalView, parseDigitalParams, PLATFORMS, type DigitalTable, type DigitalView, type Kind } from "@/lib/pages/digital";
import { getCatalog } from "@/store/catalog";
import { listActiveVersions } from "@/store/datasets";
import { queryToSearchParams, type ReportBuilder } from "../pages";
import { loadDigitalFiles } from "./loaders";

// 2.2 Digital Media Performance as a report: the same recipe as the page (the Digital files, catalog, the page's own
// filters) with every row of every table (the page cuts at 50 rows until Show all). Money is USD as uploaded.

const col = (heading: string, kind: ReportColumn["kind"] = "text"): ReportColumn => ({ heading, kind });

/** The page shows its Download menu exactly when the builder returns a report: the Digital files are in view. */
export const digitalHasReport = (view: Pick<DigitalView, "empty">): boolean => view.empty === null;

const KIND: Record<Kind, ColumnKind> = { text: "text", count: "int", usd2: "dec", spend: "dec", usd3: "dec4", usd4: "dec4", pct2: "pct", dec1: "dec", dec2: "dec" };
const IS_USD = new Set<Kind>(["usd2", "usd3", "usd4", "spend"]);

function keys(c: DigitalView["cards"]): ReportKey[] {
  return [
    { label: "Spend", value: c.spend, unit: "USD", kind: "dec" },
    { label: "Ads / placements", value: c.ads, unit: "", kind: "int" },
    { label: "Impressions", value: c.imp, unit: "", kind: "int" },
    { label: "CPM", value: c.cpm, unit: "USD", kind: "dec" },
    { label: "Reach", value: c.reach, unit: "", kind: "int" },
    { label: "Video views", value: c.views, unit: "", kind: "int" },
    { label: "CPV", value: c.cpv, unit: "USD", kind: "dec4" },
    { label: "Clicks", value: c.clicks, unit: "", kind: "int" },
    { label: "CTR", value: c.ctr, unit: "", kind: "pct" },
    { label: "CPC", value: c.cpc, unit: "USD", kind: "dec4" },
  ];
}

/** The columns the PDF shows of each platform's wide table (the Excel download has them all). */
const MAIN: Record<string, string[]> = {
  Meta: ["Brand", "Business", "Month", "Content Type", "Reach", "Impressions", "CPM (USD)", "Clicks", "CTR", "Spent (USD)"],
  YouTube: ["Brand", "Business", "Month", "Content Type", "Impressions", "CPM (USD)", "TrueView", "Clicks", "CTR", "Spent (USD)"],
  TikTok: ["Brand", "Business", "Month", "Content Type", "Reach", "Impressions", "CPM (USD)", "Clicks", "CTR", "Cost (USD)"],
};

/** One platform's ad table: his headings (the unit added where his heading has none), every row, then the Total row. */
function platformTable(t: DigitalTable, showBusiness: boolean): ReportTable {
  const head = (h: string, k: Kind) => (IS_USD.has(k) && !/USD/i.test(h) ? `${h} (USD)` : h);
  const columns = [
    col(t.columns[0]),
    ...(showBusiness ? [col("Business")] : []),
    ...t.columns.slice(1).map((h, i) => col(head(h, t.kinds[i + 1]), KIND[t.kinds[i + 1]])),
  ];
  const rows: ReportRow[] = t.rows.map((r) => ({ cells: [r.raw[0], ...(showBusiness ? [r.business] : []), ...r.raw.slice(1)] }));
  rows.push({ cells: ["Total", ...(showBusiness ? [""] : []), ...t.total.slice(1)], total: true });
  return { title: t.platform, columns, rows, main: MAIN[t.platform] };
}

export const digitalReport: ReportBuilder = async ({ store, business, query, today }) => {
  const [versions, catalog] = await Promise.all([listActiveVersions(store), getCatalog(store)]);
  const files = await loadDigitalFiles(store, versions);
  const sources = digitalSources(files, catalog.businesses);
  const asked = parseDigitalParams(queryToSearchParams(query));
  // The download lists every row, as the page does with Show all.
  const view = digitalView({ sources, files: files.length, brandOf: catalog.brandOf, business, params: { ...asked, all: true } });
  if (!digitalHasReport(view)) return null;

  const p = view.params;
  const monthly: ReportTable = {
    title: "Spend by month",
    columns: [col("Month"), ...PLATFORMS.map((n) => col(`${n} (USD)`, "dec")), col("Total (USD)", "dec")],
    rows: view.monthly.map((m) => ({ cells: [m.label, ...PLATFORMS.map((n) => m.values[n]), m.total] })),
  };
  const bars: ReportTable = {
    title: view.bars.title,
    columns: [col(view.showBusiness ? "Business" : "Brand"), col("Spend (USD)", "dec")],
    rows: view.bars.items.map((b) => ({ cells: [b.name, b.value] })),
  };
  const adTables = view.tables.filter((t) => t.count > 0 && (p.platform === "all" || t.platform === p.platform)).map((t) => platformTable(t, view.showBusiness));
  // The page's two charts: the platforms stacked by month (never the Total column), and spend by business or brand.
  const tables = [...(monthly.rows.length ? [monthly] : []), ...(bars.rows.length ? [bars] : []), ...adTables];
  const charts: ReportChart[] = [];
  if (monthly.rows.length) charts.push({ title: "Spend by month and platform", unit: "USD", kind: "columns", table: tables.indexOf(monthly), label: 0, series: PLATFORMS.map((_, i) => i + 1) });
  if (bars.rows.length) charts.push({ title: view.bars.title, unit: "USD", kind: "bars", table: tables.indexOf(bars), label: 0, series: [1] });
  const report: Report = {
    title: "Digital Media Performance",
    subtitle: digitalSubline(view.businesses),
    business: business?.name ?? null,
    filters: [
      `Business: ${business?.name ?? "All"}`, `Platform: ${p.platform === "all" ? "All" : p.platform}`,
      `Brand: ${p.brand ?? "All"}`, `Month: ${p.month ? monthLabel(p.month) : "All"}`,
    ],
    downloadedOn: today,
    keys: keys(view.cards),
    tables,
    ...(charts.length ? { charts } : {}),
  };
  return report;
};
