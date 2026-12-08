import type { Report, ReportChart, ReportColumn, ReportKey, ReportRow, ReportTable } from "@/lib/export/report";
import type { ChannelData } from "@/lib/ingest/readers/channel";
import { fyStartOf } from "@/lib/manual/rules";
import { CHANNEL_PAGES, channelSubline, channelView, parseRowsParam, type ChannelKey, type ChannelView } from "@/lib/pages/channel";
import { getActiveData } from "@/store/datasets";
import { queryToSearchParams, type ReportBuilder } from "../pages";
import type { DownloadPageId } from "../sources";

// 4.1 to 4.3 Channel Wise Spend as a report: one builder for the three sheets. Months, totals and rows are whole BDT as
// the page shows them; BDT Mn where the page says so. A month not reported is empty (null). No Business filter on these pages.

const col = (heading: string, kind: ReportColumn["kind"] = "text"): ReportColumn => ({ heading, kind });

export const CHANNEL_PAGE_ID: Record<ChannelKey, DownloadPageId> = { elec: "channel-electronic", dig: "channel-digital", press: "channel-press-radio" };

/** The page shows its Download menu exactly when the builder returns a report: the sheet has at least one row. */
export const channelHasReport = (view: Pick<ChannelView, "empty">): boolean => !view.empty;

function keys(view: ChannelView, key: ChannelKey): ReportKey[] {
  const page = CHANNEL_PAGES[key];
  const c = view.cards;
  return [
    { label: "FY spend to date", value: c.fytd, unit: "BDT Mn", kind: "dec" },
    { label: view.lastLabel ? `${view.lastLabel} spend` : "Last month spend", value: c.last, unit: "BDT Mn", kind: "dec" },
    { label: `${page.plural} with spend`, value: view.withSpend, unit: "", kind: "int" },
    { label: `Top ${page.noun.toLowerCase()}`, value: c.top?.name ?? null, unit: "", kind: "text" },
    { label: `Top ${page.noun.toLowerCase()} spend`, value: c.top?.total ?? null, unit: "BDT Mn", kind: "dec" },
  ];
}

function mainTable(view: ChannelView, key: ChannelKey): ReportTable {
  const page = CHANNEL_PAGES[key];
  const fytdBdt = view.cards.fytd * 1e6;
  const rows: ReportRow[] = view.rows.map((r) => ({ cells: [r.sl, r.name, ...r.m, r.total, fytdBdt ? r.total / fytdBdt : null, r.mn] }));
  const t = view.totals;
  rows.push({ cells: ["", "Total", ...t.m, t.total, t.total ? 1 : null, t.mn], total: true });
  return {
    title: page.title,
    columns: [col("SL"), col(page.noun), ...view.monthLabels.map((m) => col(`${m} (BDT)`, "int")), col("Total (BDT)", "int"), col("Share", "pct"), col("In Million (BDT Mn)", "dec")],
    rows,
  };
}

/** The page's monthly chart: BDT Mn per month with data (the Contribution table holds shares, not these amounts). */
function monthlyTable(view: ChannelView): ReportTable {
  return { title: "Monthly spend", columns: [col("Month"), col("Spend (BDT Mn)", "dec")], rows: view.chart.map((c) => ({ cells: [c.label, c.value] })) };
}

function contributionTable(view: ChannelView): ReportTable {
  const t = view.totals;
  return {
    title: "Contribution by month",
    columns: [col("Month"), col("Contribution", "pct")],
    rows: view.monthLabels.slice(0, view.reported).map((m, i) => ({ cells: [m, t.m[i] !== null && t.total ? (t.m[i] as number) / t.total : null] })),
  };
}

function shareTable(view: ChannelView, key: ChannelKey): ReportTable {
  const page = CHANNEL_PAGES[key];
  const fytd = view.cards.fytd;
  return {
    title: `Share by ${page.noun.toLowerCase()}`,
    columns: [col(page.noun), col("Spend (BDT Mn)", "dec"), col("Share", "pct")],
    rows: view.share.map((s) => ({ cells: [s.name, s.value, fytd ? s.value / fytd : null] })),
  };
}

export const channelReport = (key: ChannelKey): ReportBuilder => async ({ store, query, today }) => {
  const active = await getActiveData<ChannelData>(store, "channel");
  if (!active) return null;
  const rows = parseRowsParam(queryToSearchParams(query).rows);
  const view = channelView({ sheet: active.data[key] ?? { rows: [], notes: [] }, fyStart: fyStartOf(active, new Date()), rows });
  if (!channelHasReport(view)) return null;
  const noun = CHANNEL_PAGES[key].noun.toLowerCase();
  // The page's two cards, none while no month has spend: monthly columns, then the share bars.
  const charts: ReportChart[] = view.chart.length
    ? [
        { title: "Monthly spend", unit: "BDT Mn", kind: "columns", table: 1, label: 0, series: [1] },
        { title: `Share by ${noun}`, unit: "BDT Mn", kind: "bars", table: 3, label: 0, series: [1] },
      ]
    : [];
  const report: Report = {
    title: CHANNEL_PAGES[key].title,
    subtitle: channelSubline(key, view.fyLabel, active.createdAt),
    business: null,
    filters: [`Rows: ${rows === "spend" ? "With spend" : "All"}`, `FY ${view.fyLabel}`],
    downloadedOn: today,
    keys: keys(view, key),
    tables: [mainTable(view, key), monthlyTable(view), contributionTable(view), shareTable(view, key)],
    charts,
  };
  return report;
};
