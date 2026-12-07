import type { Report } from "@/lib/export/report";
import type { Store } from "@/store/client";
import type { DownloadPageId } from "./sources";
import { atlReport } from "./builders/atl";
import { overviewReport, sheetReport, vendorReport } from "./builders/billing";
import { calendarReport } from "./builders/calendar";
import { channelReport } from "./builders/channel";
import { digitalReport } from "./builders/digital";
import { fySpendReport } from "./builders/fy-spend";
import { homeReport } from "./builders/home";
import { influencerReport } from "./builders/influencer";
import { oohBillsReport } from "./builders/ooh-bills";
import { oohReport } from "./builders/ooh";

export type BuildCtx = { store: Store; business: { slug: string; name: string } | null; query: URLSearchParams; today: string };
/** null = the page has no data yet. */
export type ReportBuilder = (ctx: BuildCtx) => Promise<Report | null>;

export const DOWNLOAD_PAGE_IDS: readonly DownloadPageId[] = [
  "home", "atl", "digital-performance", "ooh", "influencer", "calendar", "fy-spend",
  "channel-electronic", "channel-digital", "channel-press-radio",
  "billing-overview", "billing-vendors", "billing-sheet", "billing-ooh",
];

export function isDownloadPage(s: string): s is DownloadPageId {
  return (DOWNLOAD_PAGE_IDS as readonly string[]).includes(s);
}

/** The query as Next gives it to a page's searchParams: a single value is a string, only a repeated key is an array. */
export function queryToSearchParams(q: URLSearchParams): Record<string, string | string[]> {
  // fromEntries defines own properties, so a key such as "__proto__" is only a key.
  return Object.fromEntries([...new Set(q.keys())].map((k) => { const all = q.getAll(k); return [k, all.length === 1 ? all[0] : all]; }));
}

const notBuiltYet: ReportBuilder = async () => null;

/**
 * One builder per page; a page not built yet gives null ("No data yet.").
 * Rule for every builder: the page shows the Download menu exactly when the builder returns a report (export the
 * builder's own null test, as oohHasReport, and use it in the page). Units and columns follow the page, the unit in the heading.
 */
export function registerBuilders(): Record<DownloadPageId, ReportBuilder> {
  const all = Object.fromEntries(DOWNLOAD_PAGE_IDS.map((id) => [id, notBuiltYet])) as Record<DownloadPageId, ReportBuilder>;
  return { ...all, home: homeReport, atl: atlReport, "digital-performance": digitalReport, influencer: influencerReport, ooh: oohReport,
    calendar: calendarReport, "fy-spend": fySpendReport,
    "billing-overview": overviewReport, "billing-vendors": vendorReport, "billing-sheet": sheetReport, "billing-ooh": oohBillsReport,
    "channel-electronic": channelReport("elec"), "channel-digital": channelReport("dig"), "channel-press-radio": channelReport("press"),
  };
}

export async function buildReport(page: DownloadPageId, ctx: BuildCtx): Promise<Report | null> {
  return registerBuilders()[page](ctx);
}
