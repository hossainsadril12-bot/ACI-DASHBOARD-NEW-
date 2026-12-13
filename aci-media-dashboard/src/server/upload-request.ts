import { canEnterData, getPerson } from "@/auth/access";
import { NOT_ADMIN_MESSAGE, NOT_ALLOWED_MESSAGE } from "@/auth/admin";
import { MAX_FILE_BYTES } from "@/store/files";
import { ValidationError } from "@/server/errors";
import { type UploadInput } from "@/server/ingest";
import { mustSignIn, SET_PASSWORD_MESSAGE, SIGN_IN_MESSAGE } from "@/server/route-access";
import { readUploadForm, TOO_BIG } from "@/server/upload-form";

/** Who a write route admits: only the admin, or anyone who may enter data (the admin and editors). */
export type UploadAllow = "admin" | "data-entry";

const CAP = MAX_FILE_BYTES + 1024 * 1024; // room for multipart framing

type Refused = { ok: false; status: number; error: string };
export type CappedForm = { ok: true; form: FormData } | Refused;
export type UploadRequest = { ok: true; inputs: UploadInput[]; form: FormData } | Refused;
const refuse = (status: number, error: string): Refused => ({ ok: false, status, error });

/** JSON with no-store, for the upload routes. */
export const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

/**
 * The gate for every write route with a body: who is asking first (`allow`), then same origin, then the size
 * (Content-Length, and again while streaming), all before the multipart form is parsed. Over `cap` bytes is 413 with
 * TOO_BIG; callers with their own cap may show their own message for 413.
 */
export async function readCappedForm(req: Request, cap: number, allow: UploadAllow): Promise<CappedForm> {
  const person = await getPerson();
  if (!(allow === "admin" ? person.kind === "admin" : canEnterData(person))) {
    if (person.kind === "staff") return refuse(403, person.mustChange ? SET_PASSWORD_MESSAGE : NOT_ALLOWED_MESSAGE);
    if (await mustSignIn(person)) return refuse(401, SIGN_IN_MESSAGE);
    return refuse(403, NOT_ADMIN_MESSAGE);
  }

  const origin = req.headers.get("origin");
  if (origin !== null) {
    let originHost: string | null = null;
    try { originHost = new URL(origin).host; } catch { /* treated as cross-site */ }
    const forwarded = req.headers.get("x-forwarded-host")?.split(",")[0]?.trim();
    const expected = forwarded || req.headers.get("host") || new URL(req.url).host;
    if (originHost === null || originHost !== expected) return refuse(403, "Cross-site upload refused.");
  }

  const len = req.headers.get("content-length");
  if (len === null || !/^\d{1,15}$/.test(len) || Number(len) > cap) return refuse(413, TOO_BIG);

  const chunks: Uint8Array[] = [];
  let total = 0;
  if (req.body) {
    const reader = req.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > cap) { await reader.cancel().catch(() => {}); return refuse(413, TOO_BIG); }
      chunks.push(value);
    }
  }

  try {
    const joined = Buffer.concat(chunks);
    chunks.length = 0;
    return { ok: true, form: await new Response(joined, { headers: { "content-type": req.headers.get("content-type") ?? "" } }).formData() };
  } catch {
    return refuse(400, "The upload could not be read. Please try again.");
  }
}

/** Checks who is asking, origin and size before touching the body, then reads the Excel upload form. */
export async function readUploadRequest(req: Request, allow: UploadAllow): Promise<UploadRequest> {
  const r = await readCappedForm(req, CAP, allow);
  if (!r.ok) return r;
  try {
    return { ok: true, inputs: await readUploadForm(r.form), form: r.form };
  } catch (e) {
    if (e instanceof ValidationError) return refuse(400, e.message);
    throw e;
  }
}

/** Turns an unexpected failure into a safe 500; ValidationError becomes 400. */
export function failure(e: unknown): Response {
  if (e instanceof ValidationError) return json({ error: e.message }, 400);
  console.error(e);
  return json({ error: "Something went wrong. Please try again." }, 500);
}
