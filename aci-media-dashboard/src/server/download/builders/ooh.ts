import type { Report, ReportColumn, ReportKey, ReportRow, ReportTable } from "@/lib/export/report";
import type { FyRow } from "@/lib/ingest/readers/fy";
import { fyStartOf } from "@/lib/manual/rules";
import { canSpread, fyCost, perMonth } from "@/lib/ooh/cost";
import { isIsoDate } from "@/lib/month";
import { OOH_SITES_KEY, type OohSite } from "@/lib/ooh/site";
import { oohView, parseOohParams, type OohView } from "@/lib/pages/ooh";
import { NO_DATES, OOH_NAME, OOH_SUBTITLE } from "@/lib/pages/ooh-texts";
import { getCatalog } from "@/store/catalog";
import { getActiveData } from "@/store/datasets";
import type { ReportBuilder } from "../pages";

// 2.3 OOH Media Performance as a report: the same recipe as the page (sites, catalog, FY report, the page's own filters),
// so the figures are the page's. Money in BDT is whole taka; BDT Mn figures keep the builder's precision.

const STATUS = { live: "Live", upcoming: "Upcoming", ended: "Ended", nodates: "No dates" } as const;
const col = (heading: string, kind: ReportColumn["kind"] = "text"): ReportColumn => ({ heading, kind });
const taka = (mn: number) => Math.round(mn * 1e6);
const date = (s: string) => (isIsoDate(s) ? s : null);

/** The query as the page's search params: every value of a repeated key, so the first one wins as it does there. */
const searchParams = (q: URLSearchParams) => Object.fromEntries([...new Set(q.keys())].map((k) => [k, q.getAll(k)]));

function keys(view: OohView): ReportKey[] {
  return view.kpis.map((k) => ({
    label: k.label, value: k.raw, unit: k.unit ?? "",
    kind: k.id === "share" ? "pct" : k.id === "sites" || k.id === "live" ? "int" : "dec",
  }));
}

function divisionTable(view: OohView): ReportTable {
  const t = view.total;
  const share = (fyMn: number) => (t.fyMn && fyMn ? fyMn / t.fyMn : null);
  const rows: ReportRow[] = view.divisions.map((d) => ({ cells: [d.name, d.sites, taka(d.fyMn), share(d.fyMn)] }));
  if (view.notOnMap) rows.push({ cells: ["Not on map", view.notOnMap.sites, taka(view.notOnMap.fyMn), share(view.notOnMap.fyMn)] });
  rows.push({ cells: ["Total", t.sites, taka(t.fyMn), t.fyMn ? 1 : null], total: true });
  return { title: "Sites by division", columns: [col("Division"), col("Sites", "int"), col("Cost (BDT)", "int"), col("Share", "pct")], rows };
}

function costByMonthTable(view: OohView): ReportTable {
  const c = view.costByMonth;
  const rows: ReportRow[] = c.columns.map((m) => ({ cells: [m.label, ...c.series.map((s) => taka(m.values[s.key] ?? 0)), taka(m.total)] }));
  rows.push({ cells: ["Total", ...c.businesses.map((b) => taka(b.mn)), taka(c.totalMn)], total: true });
  return {
    title: "Cost by month",
    columns: [col("Month"), ...c.series.map((s) => col(`${s.label} (BDT)`, "int")), col("Total (BDT)", "int")],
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
        spreads ? Math.round(perMonth(raw)!) : s.perMonthText === NO_DATES ? NO_DATES : null,
        spreads ? Math.round(fyCost(raw, fyStart)) : null,
        s.pin?.lat ?? null, s.pin?.lng ?? null,
      ],
    };
  });
  return {
    title: "All billboard sites",
    columns: [
      col("SL", "int"), col("Location"), col("City"), col("Division"), col("Brand"), col("Size / format"), col("Vendor"), col("Business"), col("Status"),
      col("Start", "date"), col("End", "date"), col("Contract cost (BDT)", "int"), col("Per month (BDT)", "int"), col(`FY ${view.fyShort} (BDT)`, "int"),
      col("Latitude", "dec"), col("Longitude", "dec"),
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

export const oohReport: ReportBuilder = async ({ store, business, query, today }) => {
  const [sites, fy, catalog] = await Promise.all([getActiveData<OohSite[]>(store, OOH_SITES_KEY), getActiveData<FyRow[]>(store, "fy"), getCatalog(store)]);
  if (!sites || sites.data.length === 0) return null;
  const view = oohView({
    sites: sites.data, catalog, business, fy: fy ? { rows: fy.data, fyStart: fyStartOf(fy, new Date()) } : null,
    params: parseOohParams(searchParams(query)), today,
  });
  const byId = new Map(sites.data.map((s) => [s.id, s]));
  const report: Report = {
    title: OOH_NAME,
    subtitle: OOH_SUBTITLE,
    business: business?.name ?? null,
    filters: [`Business: ${business?.name ?? "All"}`, view.fyLabel],
    downloadedOn: today,
    keys: keys(view),
    tables: [divisionTable(view), ...(view.costByMonth.empty ? [] : [costByMonthTable(view)]), sitesTable(view, byId), spendTable(view)].filter((t): t is ReportTable => t !== null),
  };
  return report;
};
