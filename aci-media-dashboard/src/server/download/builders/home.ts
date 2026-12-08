import type { Report, ReportChart, ReportColumn, ReportKey, ReportRow, ReportTable } from "@/lib/export/report";
import type { FyRow } from "@/lib/ingest/readers/fy";
import { fyStartOf } from "@/lib/manual/rules";
import { OOH_SITES_KEY, type OohSite } from "@/lib/ooh/site";
import { digitalSources } from "@/lib/pages/digital";
import { homeView, type HomeFigure, type HomeView } from "@/lib/pages/home";
import { oohSnapshot, type HomeOoh } from "@/lib/pages/home-ooh";
import { getCatalog } from "@/store/catalog";
import { getActiveData, listActiveVersions } from "@/store/datasets";
import { getUsdRate } from "@/store/settings";
import type { ReportBuilder } from "../pages";
import { loadAtlSources, loadDigitalFiles } from "./loaders";

// 1 Home as a report: the same recipe as the page (FY report, ATL and Digital files, OOH sites, catalog, USD rate,
// business), so the figures are the page's. BDT Mn figures keep the builder's precision; shares are fractions.

const col = (heading: string, kind: ReportColumn["kind"] = "text"): ReportColumn => ({ heading, kind });

/** The page shows its Download menu exactly when the builder returns a report: any of its four parts has data. */
export const homeHasReport = (view: Pick<HomeView, "fy" | "atl" | "digital">, ooh: Pick<HomeOoh, "hasData">): boolean =>
  view.fy !== null || view.atl.hasData || view.digital.hasData || ooh.hasData;

function keys(fy: NonNullable<HomeView["fy"]>): ReportKey[] {
  return fy.cards.map((c) => ({ label: c.label, value: c.raw, unit: c.unit ?? "", kind: c.id === "tv" ? "pct" : "dec" }));
}

function monthly(fy: NonNullable<HomeView["fy"]>): ReportTable {
  return {
    title: "FY spend by month",
    columns: [col("Month"), ...fy.shownMedia.map((m) => col(`${m} (BDT Mn)`, "dec")), col("Total (BDT Mn)", "dec")],
    rows: fy.monthly.map((m) => ({ cells: [m.label, ...fy.shownMedia.map((n) => m.values[n] ?? 0), m.total] })),
  };
}

/** The page's second chart: spend by business, or the top brands when one business is chosen (FY to date). */
function barsTable(fy: NonNullable<HomeView["fy"]>): ReportTable {
  return {
    title: fy.bars.title,
    columns: [col(fy.bars.title === "Top brands" ? "Brand" : "Business"), col("FY to date (BDT Mn)", "dec")],
    rows: fy.bars.items.map((b) => ({ cells: [b.name, b.value] })),
  };
}

function brands(fy: NonNullable<HomeView["fy"]>): ReportTable {
  return {
    title: "Spend by brand",
    columns: [
      col("Brand"), col("Business"), ...fy.shownMedia.map((m) => col(`${m} (BDT Mn)`, "dec")),
      col("FY to date (BDT Mn)", "dec"), col(`FY ${fy.lastFyLabel} full year (BDT Mn)`, "dec"), col(`% of FY ${fy.lastFyLabel}`, "pct"),
    ],
    rows: fy.brands.map((b) => ({ cells: [b.brand, b.business, ...fy.shownMedia.map((m) => b.raw.media[m] ?? 0), b.raw.fytd, b.raw.py, b.raw.pct] })),
  };
}

type Fig = { label: string; unit?: string; raw: number | null };
/** Figure and Value, the value in the column of its kind: a count, an amount (the unit in the label) or a share. */
function figures(title: string, shows: string, rows: Fig[], kinds: ("int" | "dec" | "pct")[]): ReportTable {
  return {
    title,
    columns: [col("Figure"), col("Count", "int"), col("Value", "dec"), col("Share", "pct")],
    // The first row says what the figures are of: the card's own title and sub, as the page shows them.
    rows: [{ cells: ["Shows", shows, null, null] }, ...rows.map((f, i): ReportRow => {
      const k = kinds[i];
      return { cells: [f.unit ? `${f.label} (${f.unit})` : f.label, k === "int" ? f.raw : null, k === "dec" ? f.raw : null, k === "pct" ? f.raw : null] };
    })],
  };
}

const shows = (s: { title: string; sub: string }): string => (s.sub ? `${s.title} · ${s.sub}` : s.title);
const named = (fs: HomeFigure[], units: string[]): Fig[] => fs.map((f, i) => ({ label: f.label, unit: units[i] || f.unit, raw: f.raw }));
/** The page shows a dash for reach and CPRP when there is none; the file leaves the cell empty. */
const dashed = (fs: Fig[]): Fig[] => fs.map((f) => ((f.label === "1+ reach" || f.label === "CPRP") && !((f.raw ?? 0) > 0) ? { ...f, raw: null } : f));

function snapshots(view: HomeView, ooh: HomeOoh): ReportTable[] {
  const out: ReportTable[] = [];
  if (view.atl.figures) out.push(figures("ATL snapshot", shows(view.atl), dashed(named(view.atl.figures, ["", "", "", "BDT"])), ["dec", "pct", "pct", "dec"]));
  if (view.digital.figures) out.push(figures("Digital snapshot", shows(view.digital), named(view.digital.figures, ["", "", "", ""]), ["dec", "int", "int", "int"]));
  if (ooh.figures) {
    out.push(figures("OOH snapshot", shows(ooh), ooh.figures.map((f) => ({ label: f.label, unit: f.unit, raw: f.raw })), ["int", "dec", "dec", "int"]));
    if (ooh.endingAll.length) {
      out.push({
        title: "Sites ending soon",
        columns: [col("Location"), col("Brand"), col("End date", "date")],
        rows: ooh.endingAll.map((s) => ({ cells: [s.location, s.brand, s.end] })),
      });
    }
  }
  return out;
}

export const homeReport: ReportBuilder = async ({ store, business, today }) => {
  const [fy, versions, catalog, rate, oohSites] = await Promise.all([
    getActiveData<FyRow[]>(store, "fy"), listActiveVersions(store), getCatalog(store), getUsdRate(store), getActiveData<OohSite[]>(store, OOH_SITES_KEY),
  ]);
  const atl = await loadAtlSources(store, versions);
  const files = await loadDigitalFiles(store, versions);
  const view = homeView({
    fy: fy ? { rows: fy.data, fyStart: fyStartOf(fy, new Date()) } : null,
    atl, digital: digitalSources(files, catalog.businesses), digitalFiles: files.length, catalog, business, rate,
  });
  const ooh = oohSnapshot({ sites: oohSites?.data ?? null, catalog, business, today });
  if (!homeHasReport(view, ooh)) return null;

  const f = view.fy;
  const tables: ReportTable[] = [];
  const charts: ReportChart[] = [];
  if (f && f.monthly.length) {
    // Stacked by medium: the media columns, never the Total column.
    charts.push({ title: "Monthly spend by media", unit: "BDT Mn", kind: "columns", table: tables.length, label: 0, series: f.shownMedia.map((_, i) => i + 1) });
    tables.push(monthly(f));
  }
  if (f && f.bars.items.length) {
    charts.push({ title: f.bars.title, unit: "BDT Mn", kind: "bars", table: tables.length, label: 0, series: [1] });
    tables.push(barsTable(f));
  }
  if (f && f.brands.length) tables.push(brands(f));
  tables.push(...snapshots(view, ooh));
  const report: Report = {
    title: "Home",
    subtitle: view.subline,
    business: business?.name ?? null,
    filters: [`Business: ${business?.name ?? "All"}`, ...(f ? [`FY ${f.fyLabel}`] : [])],
    downloadedOn: today,
    keys: f ? keys(f) : [],
    tables,
    ...(charts.length ? { charts } : {}),
  };
  return report;
};
