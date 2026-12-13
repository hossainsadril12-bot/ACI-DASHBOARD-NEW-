import { getStore } from "@/store/client";
import { ONE_MASTER, previewMaster } from "@/server/ooh-sites";
import { failure, json, readUploadRequest } from "@/server/upload-request";

/** What publishing his master sheet would change. Admin only, same origin; checked before the body is read. Writes nothing. */
export async function POST(req: Request): Promise<Response> {
  try {
    const r = await readUploadRequest(req, "admin");
    if (!r.ok) return json({ error: r.error }, r.status);
    if (r.inputs.length !== 1) return json({ error: ONE_MASTER }, 400);
    return json({ error: null, ok: true, preview: await previewMaster(await getStore(), r.inputs[0]) });
  } catch (e) {
    return failure(e);
  }
}
