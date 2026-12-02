import { getStore } from "@/store/client";
import { PHOTO_ID_RE, getPhoto } from "@/store/ooh-photos";

const notFound = () => new Response("Not found.", { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });

/**
 * A site photo by its id. Public: viewers see photos without signing in. The id is checked for shape before any lookup;
 * the type is the one sniffed from the bytes when it was stored, and the browser is told not to guess another.
 * Ids are never reused and photos never change, so the bytes may be cached for good.
 */
export async function GET(_req: Request, ctx: RouteContext<"/api/ooh/photos/[id]">): Promise<Response> {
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
