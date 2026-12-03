import { TRY_AGAIN } from "@/lib/messages";
import type { ManualSaveState } from "@/server/action-state";

/** What saveOohSiteAction returns. */
export type SaveResult = ManualSaveState & { siteId?: string };

// The multipart upload routes (master sheet preview and publish, photos). A refusal comes back as { error } with its own
// plain message (400, 403, 413, 429); anything unreadable becomes the one generic message.

export type RouteResult<T> = ({ error: null; ok: true } & T) | { error: string };

/** A server action call that can't leave a dialog stuck: a rejection (network down, server gone) is the generic refusal. */
export async function safeAction(call: () => Promise<SaveResult>): Promise<SaveResult> {
  try {
    return await call();
  } catch {
    return { error: TRY_AGAIN };
  }
}

export async function postForm<T>(url: string, form: FormData): Promise<RouteResult<T>> {
  try {
    const res = await fetch(url, { method: "POST", body: form });
    const body: unknown = await res.json().catch(() => null);
    if (body && typeof body === "object" && "error" in body && typeof body.error === "string") return { error: body.error };
    if (!res.ok || !body || typeof body !== "object") return { error: TRY_AGAIN };
    return body as RouteResult<T>;
  } catch {
    return { error: TRY_AGAIN };
  }
}
