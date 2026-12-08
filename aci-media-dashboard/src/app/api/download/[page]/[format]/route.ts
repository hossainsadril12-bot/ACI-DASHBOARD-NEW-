import { isAdmin } from "@/auth/admin";
import { can } from "@/auth/policy";
import { getBusinessChoice } from "@/components/shell/business-filter";
import { CSV_TYPE, reportCsv } from "@/lib/export/csv";
import { reportFileName } from "@/lib/export/report";
import { PDF_MIME, reportPdf } from "@/lib/export/pdf";
import { PPTX_MIME, reportPptx } from "@/lib/export/pptx";
import { XLSX_MIME, reportXlsx } from "@/lib/export/xlsx";
import { contentDisposition } from "@/lib/http/content-disposition";
import { todayDhaka } from "@/lib/month";
import { buildReport, isDownloadPage } from "@/server/download/pages";
import { clientKey, namedRateLimiter } from "@/server/rate-limit";
import { getStore } from "@/store/client";

const text = (body: string, status: number, extra: Record<string, string> = {}) =>
  new Response(body, { status, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", ...extra } });

const limiter = () => namedRateLimiter("download-get", { limit: 120, windowMs: 60_000 });
const FORMATS = ["xlsx", "csv", "pdf", "pptx"] as const;

/**
 * A page as shown, as Excel, CSV, PDF or PowerPoint: the page's own builder with the filters from the query string and the
 * Business filter cookie. Public read, like the pages. Page and format are checked against allowlists.
 */
export async function GET(req: Request, ctx: RouteContext<"/api/download/[page]/[format]">): Promise<Response> {
  const limit = limiter().hit(clientKey(req));
  if (!limit.ok) return text("Too many downloads. Try again in a minute.", 429, { "Retry-After": String(limit.retryAfterSec) });
  if (!can({ kind: (await isAdmin()) ? "admin" : "viewer" }, "read")) return text("You do not have access to this page.", 403);
  const { page, format } = await ctx.params;
  if (!isDownloadPage(page) || !(FORMATS as readonly string[]).includes(format)) return text("Not found.", 404);
  const ext = format as (typeof FORMATS)[number];
  try {
    const report = await buildReport(page, {
      store: await getStore(), business: await getBusinessChoice(), query: new URL(req.url).searchParams, today: todayDhaka(),
    });
    if (!report) return text("No data yet.", 404);
    const body =
      ext === "xlsx" ? new Uint8Array(reportXlsx(report))
      : ext === "csv" ? reportCsv(report)
      : ext === "pdf" ? new Uint8Array(await reportPdf(report))
      : new Uint8Array(await reportPptx(report));
    const type = ext === "xlsx" ? XLSX_MIME : ext === "csv" ? CSV_TYPE : ext === "pdf" ? PDF_MIME : PPTX_MIME;
    return new Response(body, {
      headers: {
        "Content-Type": type,
        "Content-Disposition": contentDisposition(reportFileName(report, ext)),
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (e) {
    console.error("download failed", page, ext, e);
    return text("Could not build this download.", 500);
  }
}
