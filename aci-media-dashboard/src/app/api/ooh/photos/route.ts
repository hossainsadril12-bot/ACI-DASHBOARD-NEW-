import { revalidatePath } from "next/cache";
import { MAX_PHOTO_BYTES } from "@/store/ooh-photos";
import { getStore } from "@/store/client";
import { ValidationError } from "@/server/errors";
import { NOT_A_PHOTO, PHOTO_TOO_LARGE, addSitePhoto } from "@/server/ooh-sites";
import { failure, json, readCappedForm } from "@/server/upload-request";

const CAP = MAX_PHOTO_BYTES + 64 * 1024; // the largest photo the server keeps, plus room for the form around it

/** "" is no version yet; digits are a version id; anything else is passed on as text for the service to refuse. */
const baseOf = (v: FormDataEntryValue | null): unknown =>
  v === "" ? null : typeof v === "string" && /^\d{1,15}$/.test(v) ? Number(v) : v;

/** Adds one photo to a site as a new version. Admin only, same origin; checked before the body is read, which is capped. */
export async function POST(req: Request): Promise<Response> {
  try {
    const r = await readCappedForm(req, CAP, "admin");
    if (!r.ok) return json({ error: r.status === 413 ? PHOTO_TOO_LARGE : r.error }, r.status);
    const photo = r.form.get("photo");
    if (!(photo instanceof File)) throw new ValidationError(NOT_A_PHOTO);
    const { versionId, photoId } = await addSitePhoto(await getStore(), {
      baseVersionId: baseOf(r.form.get("baseVersionId")),
      siteId: r.form.get("siteId"),
      bytes: new Uint8Array(await photo.arrayBuffer()),
    });
    revalidatePath("/ooh");
    revalidatePath("/data-entry");
    return json({ error: null, ok: true, versionId, photoId });
  } catch (e) {
    return failure(e);
  }
}
