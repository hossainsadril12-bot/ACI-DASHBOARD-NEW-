import type { Report, ReportChart, ReportColumn, ReportKey, ReportTable } from "@/lib/export/report";
import { atlSubtitle, atlView, parseAtlParams, type AtlView } from "@/lib/pages/atl";
import { getCatalog } from "@/store/catalog";
import { listActiveVersions } from "@/store/datasets";
import { queryToSearchParams, type ReportBuilder } from "../pages";
import { loadAtlSources } from "./loaders";

// 2.1 ATL Media Performance as a report: the same recipe as the page (the category files, catalog, the page's own
// filters). Spend is BDT Mn (stored whole BDT / 1e6), shares are fractions.

const col = (heading: string, kind: ReportColumn["kind"] = "text"): ReportColumn => ({ heading, kind });
const mn = (bdt: number) => bdt / 1e6;

type Detail = NonNullable<AtlView["detail"]>;

/** The page shows its Download menu exactly when the builder returns a report: a category is in view. */
export const atlHasReport = (view: Pick<AtlView, "empty" | "detail">): boolean => view.empty === null && view.detail !== null;

function keys(d: Detail): ReportKey[] {
  const c = d.cards;
  if (!c) return [];
  return [
    { label: "GRP", value: c.grp, unit: "", kind: "int" },
    { label: "Spend", value: mn(c.sp), unit: "BDT Mn", kind: "dec" },
    { label: "Share of voice", value: c.sov, unit: "", kind: "pct" },
    { label: "Share of spend (SOE)", value: c.soe, unit: "", kind: "pct" },
    { label: "1+ reach", value: c.reach, unit: "", kind: "pct" },
    { label: "CPRP", value: c.cprp, unit: "BDT", kind: "int" },
  ];
}

function categories(view: AtlView): ReportTable {
  return {
    title: "Categories",
    columns: [
      col("Category (our brand)"), col("Business"), col("Status"), col("GRP", "int"), col("Spend (BDT Mn)", "dec"), col("SOV", "pct"), col("SOE", "pct"),
      col("SOV rank", "int"), col("Brands on air", "int"), col("Category leader"), col("Leader SOV", "pct"), col("Category spend (BDT Mn)", "dec"),
    ],
    rows: view.overview.rows.map((r) => {
      const status = r.state === "on-air" ? "On air" : r.state === "not-on-air" ? "Not on air" : "No data";
      const o = r.state === "on-air" ? r.own : null;
      return {
        cells: [
          r.own?.name ?? r.name, r.business, status,
          o ? o.grp : null, o ? mn(o.sp) : null, o ? o.sov : null, o ? o.soe : null, o ? r.rank : null, o ? r.onAir : null,
          r.leader?.name ?? "", r.leader?.sov ?? null, r.state === "no-data" ? null : mn(r.categorySp),
        ],
      };
    }),
  };
}

function detailTables(d: Detail): ReportTable[] {
  const t = d.title;
  const out: ReportTable[] = [];
  out.push({
    title: `${t} GRP by month`,
    columns: [col("Month"), col("GRP", "int")],
    rows: d.grpSeries.map((p) => ({ cells: [p.label, p.grp] })),
  });
  const first = d.sovLines[0];
  out.push({
    title: `${t} SOV by month`,
    columns: [col("Month"), ...d.sovLines.map((l) => col(`${l.name} SOV`, "pct"))],
    rows: (first?.points ?? []).map((p, i) => ({ cells: [p.label, ...d.sovLines.map((l) => l.points[i]?.sov ?? null)] })),
  });
  if (d.set.length) {
    const s = d.setTotal;
    out.push({
      title: `${t} competitive set`,
      columns: [col("Brand"), col("ACI"), col("GRP", "int"), col("ACD (s)", "dec"), col("Spend (BDT Mn)", "dec"), col("SOV", "pct"), col("SOE", "pct"), col("1+ reach", "pct"), col("Spots", "int"), col("CPRP (BDT)", "int")],
      rows: [
        ...d.set.map((b) => ({ cells: [b.name, b.tag === "ours" ? "Ours" : b.tag === "aci" ? "ACI" : "", b.grp, b.acd, mn(b.sp), b.sov, b.soe, b.reach, b.spots, b.cprp] })),
        { cells: ["Total", "", s.grp, null, mn(s.sp), 1, 1, null, s.spots, null], total: true },
      ],
    });
  }
  if (d.ranking.length) {
    out.push({
      title: `${t} ranking`,
      columns: [col("Rank", "int"), col("Brand"), col("SOV", "pct"), col("GRP", "int"), col("Spend (BDT Mn)", "dec")],
      // The real SOV rank (hidden competitors counted, our variants as one), as the Categories table's SOV rank.
      rows: d.ranking.map((r) => ({ cells: [r.rank, r.name, r.sov, r.grp, mn(r.sp)] })),
    });
  }
  return out;
}

/** The page's two detail charts, over the GRP and SOV by month tables (tables 1 and 2). A chart with no months is left out. */
function charts(d: Detail, tables: ReportTable[]): ReportChart[] {
  const out: ReportChart[] = [];
  if (tables[1]?.rows.length) out.push({ title: `${d.focus.label} · GRP by month`, unit: "GRP", kind: "columns", table: 1, label: 0, series: [1] });
  if (tables[2]?.rows.length && d.sovLines.length) {
    out.push({ title: "Share of voice vs top spenders", unit: "% of category NGRP", kind: "lines", table: 2, label: 0, series: d.sovLines.map((_, i) => i + 1) });
  }
  return out;
}

export const atlReport: ReportBuilder = async ({ store, business, query, today }) => {
  const [versions, catalog] = await Promise.all([listActiveVersions(store), getCatalog(store)]);
  const sources = await loadAtlSources(store, versions);
  const view = atlView({ sources, catalog, business, params: parseAtlParams(queryToSearchParams(query)) });
  if (!atlHasReport(view) || !view.detail) return null;
  const d = view.detail;
  const tables = [categories(view), ...detailTables(d)];
  const chartList = charts(d, tables);
  const report: Report = {
    title: "ATL Media Performance",
    subtitle: atlSubtitle(view.categoryCount),
    business: business?.name ?? null,
    filters: [
      `Business: ${business?.name ?? "All"}`, `Overview month: ${view.overview.monthLabel}`, `Category: ${d.title}`,
      ...(d.monthLabel ? [`Detail month: ${d.monthLabel}`] : []), `Focus brand: ${d.focus.label}`,
    ],
    downloadedOn: today,
    keys: keys(d),
    tables,
    ...(chartList.length ? { charts: chartList } : {}),
  };
  return report;
};
