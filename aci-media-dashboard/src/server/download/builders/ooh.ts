import type { Report, ReportChart, ReportColumn, ReportKey, ReportRow, ReportTable } from "@/lib/export/report";
import type { FyRow } from "@/lib/ingest/readers/fy";
import { fyStartOf } from "@/lib/manual/rules";
import { canSpread, fyCost, perMonth } from "@/lib/ooh/cost";
import { isIsoDate } from "@/lib/month";
import { OOH_SITES_KEY, type OohSite } from "@/lib/ooh/site";
import { oohView, parseOohParams, type OohView } from "@/lib/pages/ooh";
import { OOH_NAME, OOH_SUBTITLE } from "@/lib/pages/ooh-texts";
import { getCatalog } from "@/store/catalog";
import { getActiveData } from "@/store/datasets";
import { queryToSearchParams, type ReportBuilder } from "../pages";

// 2.3 OOH Media Performance as a report: the same recipe as the page (sites, catalog, FY report, the page's own filters),
// so the figures are the page's. Money in BDT is whole taka; BDT Mn figures keep the builder's precision.

const STATUS = { live: "Live", upcoming: "Upcoming", ended: "Ended", nodates: "No dates" } as const;
const col = (heading: string, kind: ReportColumn["kind"] = "text"): ReportColumn => ({ heading, kind });
const date = (s: string) => (isIsoDate(s) ? s : null);

/** The page shows its Download menu exactly when the builder returns a report: there is at least one site. */
export const oohHasReport = (sites: { data: unknown[] } | null | undefined): boolean => !!sites && sites.data.length > 0;

function keys(view: OohView): ReportKey[] {
  return view.kpis.map((k) => ({
    label: k.label, value: k.raw, unit: k.unit ?? "",
    kind: k.id === "share" ? "pct" : k.id === "sites" || k.id === "live" ? "int" : "dec",
  }));
}

function divisionTable(view: OohView): ReportTable {
  const t = view.total;
  const share = (fyMn: number) => (t.fyMn && fyMn ? fyMn / t.fyMn : null);
  // The page's seven columns, in BDT Mn like the page.
  const rows: ReportRow[] = view.divisions.map((d) => ({ cells: [d.name, d.sites, d.live, d.contractMn, d.fyMn, share(d.fyMn), d.brands] }));
  const n = view.notOnMap;
  if (n) rows.push({ cells: ["Not on map", n.sites, n.live, n.contractMn, n.fyMn, share(n.fyMn), ""] });
  rows.push({ cells: ["Total", t.sites, t.live, t.contractMn, t.fyMn, t.fyMn ? 1 : null, ""], total: true });
  return {
    title: "Sites by division",
    columns: [col("Division"), col("Sites", "int"), col("Live", "int"), col("Contract (BDT Mn)", "dec"), col(`${view.fyLabel} (BDT Mn)`, "dec"), col("Share", "pct"), col("Brands")],
    rows,
  };
}

function costByMonthTable(view: OohView): ReportTable {
  const c = view.costByMonth;
  const rows: ReportRow[] = c.columns.map((m) => ({ cells: [m.label, ...c.series.map((s) => m.values[s.key] ?? 0), m.total] }));
  rows.push({ cells: ["Total", ...c.businesses.map((b) => b.mn), c.totalMn], total: true });
  return {
    title: "Cost by month",
    columns: [col("Month"), ...c.series.map((s) => col(`${s.label} (BDT Mn)`, "dec")), col("Total (BDT Mn)", "dec")],
    rows,
  };
}

function sitesTable(view: OohView, byId: Map<string, OohSite>): ReportTable {
  const fyStart = view.fyStart;
  const rows: ReportRow[] = view.sites.map((s) => {
    const raw = byId.get(s.id)!;
    const spreads = canSpread(raw);
    return {
      cells: [
        raw.sl, s.location, s.city, s.division ?? "", s.brand, s.size, s.vendor, s.business === "–" ? "" : s.business, STATUS[s.status],
        date(s.start), date(s.end), raw.cost === null ? null : Math.round(raw.cost),
        spreads ? Math.round(perMonth(raw)!) : null,
        spreads ? Math.round(fyCost(raw, fyStart)) : null,
        s.pin?.lat ?? null, s.pin?.lng ?? null,
      ],
    };
  });
  return {
    title: "All billboard sites",
    main: ["SL", "Location", "Division", "Brand", "Vendor", "Status", "Start", "End", "Contract cost (BDT)", `FY ${view.fyShort} (BDT)`],
    columns: [
      col("SL", "serial"), col("Location"), col("City"), col("Division"), col("Brand"), col("Size / format"), col("Vendor"), col("Business"), col("Status"),
      col("Start", "date"), col("End", "date"), col("Contract cost (BDT)", "int"), col("Per month (BDT)", "int"), col(`FY ${view.fyShort} (BDT)`, "int"),
      col("Latitude", "dec4"), col("Longitude", "dec4"),
    ],
    rows,
  };
}

function spendTable(view: OohView): ReportTable | null {
  const sp = view.spend;
  if (!sp) return null;
  return {
    title: "FY spend by month",
    columns: [col("Month"), ...sp.series.map((n) => col(`${n} (BDT Mn)`, "dec")), col("Total (BDT Mn)", "dec")],
    rows: sp.monthly.map((m) => ({ cells: [m.label, ...sp.series.map((n) => m.values[n] ?? 0), m.total] })),
  };
}

/** The page's OOH spend by brand chart (FY to date); null without bars. */
function brandTable(view: OohView): ReportTable | null {
  const sp = view.spend;
  if (!sp || !sp.bars.length) return null;
  return {
    title: `OOH spend by brand · ${sp.fyLabel}`,
    columns: [col("Brand"), col("FY to date (BDT Mn)", "dec"), col(`${sp.lastFyLabel} full year (BDT Mn)`, "dec")],
    rows: sp.bars.map((b) => ({ cells: [b.name, b.value, b.py] })),
  };
}

export const oohReport: ReportBuilder = async ({ store, business, query, today }) => {
  const [sites, fy, catalog] = await Promise.all([getActiveData<OohSite[]>(store, OOH_SITES_KEY), getActiveData<FyRow[]>(store, "fy"), getCatalog(store)]);
  if (!sites || !oohHasReport(sites)) return null;
  const view = oohView({
    sites: sites.data, catalog, business, fy: fy ? { rows: fy.data, fyStart: fyStartOf(fy, new Date()) } : null,
    params: parseOohParams(queryToSearchParams(query)), today,
  });
  const byId = new Map(sites.data.map((s) => [s.id, s]));
  const cost = view.costByMonth.empty ? null : costByMonthTable(view);
  const spend = spendTable(view);
  const brand = brandTable(view);
  const tables = [divisionTable(view), cost, sitesTable(view, byId), spend, brand].filter((t): t is ReportTable => t !== null);
  // The page's charts: cost by month by business (the business columns, never Total), then with the FY report the
  // monthly OOH spend and the spend by brand.
  const charts: ReportChart[] = [];
  if (cost && cost.rows.length > 1) {
    charts.push({ title: `Billboard cost by month · ${view.fyLabel}`, unit: "BDT Mn", kind: "columns", table: tables.indexOf(cost), label: 0, series: cost.columns.slice(1, -1).map((_, i) => i + 1) });
  }
  if (spend && brand && view.spend && spend.rows.length) {
    charts.push({ title: `Monthly OOH spend · ${view.spend.fyLabel}`, unit: "BDT Mn", kind: "columns", table: tables.indexOf(spend), label: 0, series: spend.columns.slice(1, -1).map((_, i) => i + 1) });
    charts.push({ title: `OOH spend by brand · ${view.spend.fyLabel}`, unit: "BDT Mn", kind: "bars", table: tables.indexOf(brand), label: 0, series: [1] });
  }
  const report: Report = {
    title: OOH_NAME,
    subtitle: OOH_SUBTITLE,
    business: business?.name ?? null,
    filters: [`Business: ${business?.name ?? "All"}`, view.fyLabel],
    downloadedOn: today,
    keys: keys(view),
    tables,
    ...(charts.length ? { charts } : {}),
  };
  return report;
};
