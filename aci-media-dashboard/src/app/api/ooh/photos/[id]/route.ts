import { getStore } from "@/store/client";
import { PHOTO_ID_RE, getPhoto } from "@/store/ooh-photos";
import { clientKey, namedRateLimiter } from "@/server/rate-limit";

const text = (body: string, status: number, extra: Record<string, string> = {}) =>
  new Response(body, { status, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", ...extra } });
const notFound = () => text("Not found.", 404);

/** 1200 requests a minute per client IP: an office sharing one address, 40 thumbnails a page each, stays under it;
 *  still a brake on anyone pulling photos in a loop. */
const photoLimiter = () => namedRateLimiter("ooh-photo-get", { limit: 1200, windowMs: 60_000 });

/**
 * A site photo by its id. Public: viewers see photos without signing in. The id is checked for shape before any lookup;
 * the type is the one sniffed from the bytes when it was stored, and the browser is told not to guess another.
 * Ids are never reused and photos never change, so the bytes may be cached for good. Rate limited per client first.
 * The CSP that reaches the browser is set for this path in next.config (Next sets config headers before this handler
 * runs and keeps them); the one here matches it.
 */
export async function GET(req: Request, ctx: RouteContext<"/api/ooh/photos/[id]">): Promise<Response> {
  const limit = photoLimiter().hit(clientKey(req));
  if (!limit.ok) return text("Too many requests. Try again in a minute.", 429, { "Retry-After": String(limit.retryAfterSec) });
  const { id } = await ctx.params;
  if (!PHOTO_ID_RE.test(id)) return notFound();
  const p = await getPhoto(await getStore(), id);
  if (!p) return notFound();
  return new Response(new Uint8Array(p.bytes), {
    headers: {
      "Content-Type": p.type,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "public, max-age=31536000, immutable",
      "Content-Security-Policy": "default-src 'none'; img-src 'self'",
    },
  });
}
