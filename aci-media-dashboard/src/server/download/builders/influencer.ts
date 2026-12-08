import type { Report, ReportChart, ReportColumn, ReportKey, ReportTable } from "@/lib/export/report";
import { monthLabel } from "@/lib/ingest/cells";
import { digitalSources, parsePlatform, PLATFORMS } from "@/lib/pages/digital";
import { influencerSubline, influencerView, type InfluencerView } from "@/lib/pages/influencer";
import { getCatalog } from "@/store/catalog";
import { listActiveVersions } from "@/store/datasets";
import { getUsdRate } from "@/store/settings";
import { rateText } from "@/lib/usd-rate";
import { queryToSearchParams, type ReportBuilder } from "../pages";
import { loadDigitalFiles } from "./loaders";

// 2.4 Influencer Campaign Performance as a report: the same recipe as the page (the Digital files, catalog, the stored
// USD rate, the Platform choice). Spend is BDT Mn at the rate, as on the page; the posts are every post.

const col = (heading: string, kind: ReportColumn["kind"] = "text"): ReportColumn => ({ heading, kind });

/** The page shows its Download menu exactly when the builder returns a report: the Digital files are in view. */
export const influencerHasReport = (view: Pick<InfluencerView, "empty">): boolean => view.empty === null;

function keys(c: InfluencerView["cards"]): ReportKey[] {
  return [
    { label: "Spend", value: c.spendMn, unit: "BDT Mn", kind: "dec" },
    { label: "Influencer posts boosted", value: c.posts, unit: "", kind: "int" },
    { label: "Video views", value: c.views, unit: "", kind: "int" },
    { label: "CPV", value: c.cpv, unit: "BDT", kind: "dec" },
    { label: "Impressions", value: c.imp, unit: "", kind: "int" },
    { label: "CPM", value: c.cpm, unit: "BDT", kind: "dec" },
    { label: "Engagements", value: c.eng, unit: "", kind: "int" },
    { label: "Clicks", value: c.clicks, unit: "", kind: "int" },
    { label: "CTR", value: c.ctr, unit: "", kind: "pct" },
  ];
}

export const influencerReport: ReportBuilder = async ({ store, business, query, today }) => {
  const [versions, catalog, rate] = await Promise.all([listActiveVersions(store), getCatalog(store), getUsdRate(store)]);
  const files = await loadDigitalFiles(store, versions);
  const sources = digitalSources(files, catalog.businesses);
  const platform = parsePlatform(queryToSearchParams(query).platform);
  const view = influencerView({ sources, files: files.length, brandOf: catalog.brandOf, business, platform, rate });
  if (!influencerHasReport(view)) return null;

  const monthly: ReportTable = {
    title: "Spend by month",
    columns: [col("Month"), ...PLATFORMS.map((n) => col(`${n} (BDT Mn)`, "dec")), col("Total (BDT Mn)", "dec")],
    rows: view.monthly.map((m) => ({ cells: [m.label, ...PLATFORMS.map((n) => m.values[n]), m.total] })),
  };
  const brands: ReportTable = {
    title: "Spend by brand",
    columns: [col("Brand"), col("Spend (BDT Mn)", "dec")],
    rows: view.brands.map((b) => ({ cells: [b.name, b.value] })),
  };
  const posts: ReportTable = {
    title: "Posts",
    columns: [
      col("Brand"), col("Platform"), col("Month"), col("Content"), col("Spend (BDT Mn)", "dec"), col("Reach", "int"), col("Views", "int"),
      col("CPV (BDT)", "dec4"), col("CTR", "pct"), col("Link"),
    ],
    rows: view.posts.map((p) => ({
      cells: [p.brand, p.platform, p.month ? monthLabel(p.month) : "", p.content, p.spendMn, p.reach, p.views, p.cpv, p.ctr, p.href ?? ""],
    })),
  };
  const tables = [monthly, brands, posts].filter((t) => t.rows.length > 0);
  const charts: ReportChart[] = [];
  if (monthly.rows.length) charts.push({ title: "Spend by month and platform", unit: "BDT Mn", kind: "columns", table: tables.indexOf(monthly), label: 0, series: PLATFORMS.map((_, i) => i + 1) });
  if (brands.rows.length) charts.push({ title: "Spend by brand", unit: "BDT Mn", kind: "bars", table: tables.indexOf(brands), label: 0, series: [1] });
  const report: Report = {
    title: "Influencer Campaign Performance",
    subtitle: influencerSubline(view.businesses, view.rate),
    business: business?.name ?? null,
    filters: [`Business: ${business?.name ?? "All"}`, `Platform: ${platform === "all" ? "All" : platform}`, `USD rate: BDT ${rateText(view.rate)} per USD`],
    downloadedOn: today,
    keys: keys(view.cards),
    tables,
    ...(charts.length ? { charts } : {}),
  };
  return report;
};
