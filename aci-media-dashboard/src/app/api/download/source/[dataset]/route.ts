import { canGetSourceFiles, getPerson } from "@/auth/access";
import { contentDisposition } from "@/lib/http/content-disposition";
import { clientKey, namedRateLimiter } from "@/server/rate-limit";
import { isHiddenSource, isSourceKey, sourcePages } from "@/server/download/sources";
import { routeGate } from "@/server/route-access";
import { getStore } from "@/store/client";
import { sourceFileFor } from "@/store/datasets";
import { getFile } from "@/store/files";

const text = (body: string, status: number, extra: Record<string, string> = {}) =>
  new Response(body, { status, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", ...extra } });

const limiter = () => namedRateLimiter("download-get", { limit: 120, windowMs: 60_000 });

/**
 * The original uploaded file behind a dataset (the last uploaded one when the data was edited since). Same rule as a
 * page that lists it, and never for a person limited to some businesses (the file holds every business).
 * Takes a dataset key from the known families, never a file id.
 */
export async function GET(req: Request, ctx: RouteContext<"/api/download/source/[dataset]">): Promise<Response> {
  const limit = limiter().hit(clientKey(req));
  if (!limit.ok) return text("Too many downloads. Try again in a minute.", 429, { "Retry-After": String(limit.retryAfterSec) });
  // Next has already percent-decoded the segment (proved by the unit test, and by Next's route matcher, which decodes once); decoding again would turn "%25" into "%".
  const key = (await ctx.params).dataset;
  if (!isSourceKey(key)) return text("Not found.", 404);
  try {
    const refused = await routeGate(sourcePages(key));
    if (refused) return refused;
    if (!canGetSourceFiles(await getPerson())) return text("You do not have access to this file.", 403);
    const store = await getStore();
    if (await isHiddenSource(store, key)) return text("Not found.", 404);
    const src = await sourceFileFor(store, key);
    if (!src) return text("No uploaded file for this data yet.", 404);
    const f = await getFile(store, src.fileId);
    if (!f) return text("No uploaded file for this data yet.", 404);
    // The row's own bytes, as a view over the same memory: no extra copy.
    return new Response(new Uint8Array(f.bytes.buffer as ArrayBuffer, f.bytes.byteOffset, f.bytes.byteLength), {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": contentDisposition(f.name),
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (e) {
    console.error("download source failed", e);
    return text("Could not get this file.", 500);
  }
}
