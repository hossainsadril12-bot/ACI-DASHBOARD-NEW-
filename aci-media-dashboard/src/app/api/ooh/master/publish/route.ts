import { revalidatePath } from "next/cache";
import { INVALID_INPUT } from "@/lib/messages";
import { getStore } from "@/store/client";
import { ValidationError } from "@/server/errors";
import { ONE_MASTER, publishMaster } from "@/server/ooh-sites";
import { failure, json, readUploadRequest } from "@/server/upload-request";

/** The `decisions` field as JSON; anything else is refused with the plain message. The service checks its shape. */
function decisionsOf(v: FormDataEntryValue | null): unknown {
  if (typeof v !== "string") throw new ValidationError(INVALID_INPUT);
  try {
    return JSON.parse(v);
  } catch {
    throw new ValidationError(INVALID_INPUT);
  }
}

/** Publishes his master sheet as a new upload version. Admin only, same origin; checked before the body is read. */
export async function POST(req: Request): Promise<Response> {
  try {
    const r = await readUploadRequest(req, "admin");
    if (!r.ok) return json({ error: r.error }, r.status);
    if (r.inputs.length !== 1) return json({ error: ONE_MASTER }, 400);
    const { versionId, summary } = await publishMaster(await getStore(), r.inputs[0], decisionsOf(r.form.get("decisions")));
    revalidatePath("/ooh");
    revalidatePath("/data-entry");
    return json({ error: null, ok: true, versionId, summary });
  } catch (e) {
    return failure(e);
  }
}
