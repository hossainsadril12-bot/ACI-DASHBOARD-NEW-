import type { Report } from "@/lib/export/report";
import type { Store } from "@/store/client";
import type { DownloadPageId } from "./sources";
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

const notBuiltYet: ReportBuilder = async () => null;

/** One builder per page; a page not built yet gives null ("No data yet."). */
export function registerBuilders(): Record<DownloadPageId, ReportBuilder> {
  const all = Object.fromEntries(DOWNLOAD_PAGE_IDS.map((id) => [id, notBuiltYet])) as Record<DownloadPageId, ReportBuilder>;
  return { ...all, ooh: oohReport };
}

export async function buildReport(page: DownloadPageId, ctx: BuildCtx): Promise<Report | null> {
  return registerBuilders()[page](ctx);
}
