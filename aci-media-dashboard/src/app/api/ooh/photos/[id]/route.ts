import { getStore } from "@/store/client";
import { PHOTO_ID_RE, getPhoto } from "@/store/ooh-photos";
import { clientKey, namedRateLimiter } from "@/server/rate-limit";
import { routeGate } from "@/server/route-access";

const text = (body: string, status: number, extra: Record<string, string> = {}) =>
  new Response(body, { status, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", ...extra } });
const notFound = () => text("Not found.", 404);

/** 1200 requests a minute per client IP: an office sharing one address, 40 thumbnails a page each, stays under it;
 *  still a brake on anyone pulling photos in a loop. */
const photoLimiter = () => namedRateLimiter("ooh-photo-get", { limit: 1200, windowMs: 60_000 });

/**
 * A site photo by its id. Same rule as the OOH page: visitors see photos unless Require sign-in is on, a person needs
 * the Campaign section. The id is checked for shape before any lookup;
 * the type is the one sniffed from the bytes when it was stored, and the browser is told not to guess another.
 * Ids are never reused and photos never change, so the browser may cache the bytes for good. Rate limited per client first.
 * The CSP that reaches the browser is set for this path in next.config (Next sets config headers before this handler
 * runs and keeps them); the one here matches it.
 */
export async function GET(req: Request, ctx: RouteContext<"/api/ooh/photos/[id]">): Promise<Response> {
  const limit = photoLimiter().hit(clientKey(req));
  if (!limit.ok) return text("Too many requests. Try again in a minute.", 429, { "Retry-After": String(limit.retryAfterSec) });
  const { id } = await ctx.params;
  if (!PHOTO_ID_RE.test(id)) return notFound();
  const refused = await routeGate("/ooh");
  if (refused) return refused;
  const p = await getPhoto(await getStore(), id);
  if (!p) return notFound();
  return new Response(new Uint8Array(p.bytes), {
    headers: {
      "Content-Type": p.type,
      "X-Content-Type-Options": "nosniff",
      // private: with Require sign-in on, a shared cache must never hand the photo to someone else.
      "Cache-Control": "private, max-age=31536000, immutable",
      "Content-Security-Policy": "default-src 'none'; img-src 'self'",
    },
  });
}
