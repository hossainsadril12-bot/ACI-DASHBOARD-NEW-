import type { Report, ReportColumn, ReportKey, ReportRow, ReportTable } from "@/lib/export/report";
import type { FyRow } from "@/lib/ingest/readers/fy";
import { fyStartOf } from "@/lib/manual/rules";
import { FY_NAME, fySpendView, fySubtitle, parseMedia, type FyLine, type FySpendView } from "@/lib/pages/fy-spend";
import { getCatalog } from "@/store/catalog";
import { getActiveData } from "@/store/datasets";
import { queryToSearchParams, type ReportBuilder } from "../pages";

// 3.2 FY Media Spend as a report: the same recipe as the page. Money is BDT Mn as stored; a month not reported yet is
// empty (null), the % of last FY is a fraction.

const col = (heading: string, kind: ReportColumn["kind"] = "text"): ReportColumn => ({ heading, kind });

/** The page shows its Download menu exactly when the builder returns a report: at least one brand line in view. */
export const fySpendHasReport = (view: Pick<FySpendView, "empty">): boolean => !view.empty;

function keys(view: FySpendView): ReportKey[] {
  return view.cards.flatMap((c): ReportKey[] => [
    { label: `${c.medium}: FY to date`, value: c.fytd, unit: "BDT Mn", kind: "dec" },
    { label: `${c.medium}: FY ${view.lastFyLabel} full year`, value: c.py, unit: "BDT Mn", kind: "dec" },
  ]);
}

const cells = (group: string, name: string, l: FyLine) => [group, name, ...l.m, l.fytd, l.py, l.py ? l.fytd / l.py : null];

function brandTable(view: FySpendView): ReportTable {
  const rows: ReportRow[] = view.groups.flatMap((g): ReportRow[] => [
    ...g.lines.map((l) => ({ cells: cells(g.name, l.name, l) })),
    { cells: cells(g.name, "Total", g.total), total: true },
  ]);
  rows.push({ cells: cells("Grand total", "", view.grandTotal), total: true });
  return {
    title: "Brand by month",
    columns: [
      col("Group"), col("Brand"), ...view.monthLabels.map((m) => col(`${m} (BDT Mn)`, "dec")),
      col("FY to date (BDT Mn)", "dec"), col(`FY ${view.lastFyLabel} full year (BDT Mn)`, "dec"), col(`% of FY ${view.lastFyLabel}`, "pct"),
    ],
    rows,
  };
}

export const fySpendReport: ReportBuilder = async ({ store, business, query, today }) => {
  const [active, catalog] = await Promise.all([getActiveData<FyRow[]>(store, "fy"), getCatalog(store)]);
  if (!active) return null;
  const media = parseMedia(queryToSearchParams(query).media);
  const view = fySpendView({
    rows: active.data, fyStart: fyStartOf(active, new Date()), businessOf: catalog.businessOf, brandOf: catalog.brandOf, business, media,
  });
  if (!fySpendHasReport(view)) return null;
  const report: Report = {
    title: FY_NAME,
    subtitle: fySubtitle(view),
    business: business?.name ?? null,
    filters: [`Business: ${business?.name ?? "All"}`, `Media: ${media === "All" ? "All" : media}`],
    downloadedOn: today,
    keys: keys(view),
    tables: [brandTable(view)],
  };
  return report;
};
