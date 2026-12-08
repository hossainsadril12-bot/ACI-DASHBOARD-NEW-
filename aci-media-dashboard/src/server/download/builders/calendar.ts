import type { Report, ReportChart, ReportColumn, ReportKey, ReportRow, ReportTable } from "@/lib/export/report";
import type { CalendarData } from "@/lib/ingest/readers/calendar";
import { FY_MEDIA, fyStartOf } from "@/lib/manual/rules";
import { CALENDAR_NAME, CALENDAR_SUBTITLE, calendarView, noteGroups, parseCalendarParams, type CalendarView } from "@/lib/pages/calendar";
import { getCatalog } from "@/store/catalog";
import { getActiveData } from "@/store/datasets";
import { queryToSearchParams, type ReportBuilder } from "../pages";

// 3.1 Monthly Activity Calendar as a report: the same recipe as the page (stored months, catalog, the page's own filters).
// Figures are BDT Mn at the stored precision; the media mix is a fraction of the latest month.

const col = (heading: string, kind: ReportColumn["kind"] = "text"): ReportColumn => ({ heading, kind });
const mnCols = FY_MEDIA.map((m) => col(`${m} (BDT Mn)`, "dec"));

/** The page shows its Download menu exactly when the builder returns a report: some activity in the business in view. */
export const calendarHasReport = (view: Pick<CalendarView, "empty">): boolean => !view.empty;

function keys(view: CalendarView): ReportKey[] {
  const c = view.cards;
  if (!c) return [];
  const last = view.chart.at(-1);
  return [
    { label: `FY ${view.fyLabel} to date`, value: c.fytd, unit: "BDT Mn", kind: "dec" },
    { label: `${c.last.label} spend`, value: c.last.total, unit: "BDT Mn", kind: "dec" },
    { label: "Active brands", value: c.activeLast, unit: "", kind: "int" },
    ...FY_MEDIA.map((m, n): ReportKey => ({
      label: `Media mix ${c.last.label}: ${m}`, value: last && last.total ? last.v[n] / last.total : 0, unit: "", kind: "pct",
    })),
  ];
}

function spendByMonth(view: CalendarView): ReportTable {
  return {
    title: "Spend by month",
    columns: [col("Month"), ...mnCols, col("Total (BDT Mn)", "dec")],
    rows: view.chart.map((c) => ({ cells: [c.label, ...c.v, c.total] })),
  };
}

function sheetTable(view: CalendarView): ReportTable {
  const s = view.sheet;
  const rows: ReportRow[] = s.groups.flatMap((g): ReportRow[] => [
    ...g.brands.map((b) => ({ cells: [g.name, b.name, ...b.v, b.t] })),
    { cells: [g.name, "Total", ...g.total.v, g.total.t], total: true },
  ]);
  rows.push({ cells: ["Grand Total", "", ...s.grand.v, s.grand.t], total: true });
  const label = s.choices.find((c) => c.key === s.choice)?.label ?? s.title;
  return { title: `Sheet ${label}`, columns: [col("Business"), col("Brand"), ...mnCols, col("Total (BDT Mn)", "dec")], rows };
}

function notesTable(view: CalendarView): ReportTable | null {
  const n = view.sheet.notes;
  if (!n || !view.sheet.notesLabel) return null;
  const month = view.sheet.notesLabel;
  const rows: ReportRow[] = noteGroups(n).flatMap((g) => g.chips.map((chip) => ({ cells: [month, `${g.title}: ${chip}`] })));
  return rows.length ? { title: "Notes", columns: [col("Month"), col("Note")], rows } : null;
}

export const calendarReport: ReportBuilder = async ({ store, business, query, today }) => {
  const [active, catalog] = await Promise.all([getActiveData<CalendarData>(store, "calendar"), getCatalog(store)]);
  if (!active) return null;
  const params = parseCalendarParams(queryToSearchParams(query));
  const view = calendarView({
    data: active.data, fyStart: fyStartOf(active, new Date()), today: today.slice(0, 7),
    businessOf: catalog.businessOf, brandOf: catalog.brandOf, business, params,
  });
  if (!calendarHasReport(view)) return null;
  const sheetChoice = view.sheet.choices.find((c) => c.key === view.sheet.choice);
  const chart: ReportChart = {
    title: "Month-on-month spend by media", unit: "BDT Mn", kind: "columns", table: 0, label: 0, series: FY_MEDIA.map((_, i) => i + 1),
  };
  const report: Report = {
    title: CALENDAR_NAME,
    subtitle: CALENDAR_SUBTITLE,
    business: business?.name ?? null,
    filters: [
      `Business: ${business?.name ?? "All"}`,
      `View: ${params.view === "sheet" ? "Sheet view" : "Gantt chart"}`,
      `Gantt media: ${view.gantt.media.length === FY_MEDIA.length ? "all" : view.gantt.media.join(", ")}`,
      `Gantt brands: ${params.inactive ? "with inactive" : "active only"}`,
      `Sheet: ${sheetChoice?.label ?? view.sheet.title}`,
    ],
    downloadedOn: today,
    keys: keys(view),
    tables: [spendByMonth(view), sheetTable(view), notesTable(view)].filter((t): t is ReportTable => t !== null),
    // The page's one chart: the media stacked by month (never the Total column). Media names take the writer's colours.
    charts: [chart],
  };
  return report;
};
