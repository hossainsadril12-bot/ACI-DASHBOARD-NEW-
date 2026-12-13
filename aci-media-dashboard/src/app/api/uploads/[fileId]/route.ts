import { canEnterData, canGetSourceFiles, getPerson } from "@/auth/access";
import { getStore } from "@/store/client";
import { getFile } from "@/store/files";
import { contentDisposition } from "@/lib/http/content-disposition";
import { routeGate } from "@/server/route-access";

const text = (body: string, status: number) => new Response(body, { status, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });

/** The original uploaded file, unchanged (Upload History). The admin, or an editor who sees every business. */
export async function GET(_req: Request, ctx: RouteContext<"/api/uploads/[fileId]">): Promise<Response> {
  const refused = await routeGate("/data-entry");
  if (refused) return refused;
  const person = await getPerson();
  if (!canEnterData(person)) return text("Only the admin can download uploaded files. Please sign in.", 403);
  if (!canGetSourceFiles(person)) return text("You do not have access to this file.", 403);
  const raw = (await ctx.params).fileId;
  const id = /^\d{1,12}$/.test(raw) ? Number(raw) : NaN;
  if (!Number.isSafeInteger(id) || id < 1) return text("Not found.", 404);
  const f = await getFile(await getStore(), id);
  if (!f) return text("Not found.", 404);
  return new Response(new Uint8Array(f.bytes), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": contentDisposition(f.name),
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
