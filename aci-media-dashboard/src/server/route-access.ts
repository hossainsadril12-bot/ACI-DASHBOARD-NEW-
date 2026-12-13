import { gate, getPerson, type Gate, type Person } from "@/auth/access";
import { getStore } from "@/store/client";
import { getRequireSignIn } from "@/store/staff";

// API routes follow the same page rules as the pages they serve.

export const SIGN_IN_MESSAGE = "Please sign in.";
export const NO_ACCESS_MESSAGE = "You do not have access to this page.";
export const SET_PASSWORD_MESSAGE = "Please set your own password first.";

/** True when this is a visitor and the admin has turned Require sign-in on. Only visitors cost a store read. */
export async function mustSignIn(person: Person): Promise<boolean> {
  return person.kind === "visitor" && (await getRequireSignIn(await getStore()));
}

const text = (body: string, status: number) =>
  new Response(body, { status, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });

/**
 * The page gate for an API route. null when the person may open at least one of these pages; else a plain 401
 * (sign in) or 403. No pages at all is a refusal.
 */
export async function routeGate(paths: string | readonly string[]): Promise<Response | null> {
  const person = await getPerson();
  const requireSignIn = await mustSignIn(person);
  let refusal: Gate | null = null;
  for (const p of typeof paths === "string" ? [paths] : paths) {
    const g = gate(person, requireSignIn, p);
    if (g.do === "next") return null;
    refusal ??= g;
  }
  if (refusal?.do === "sign-in") return text(SIGN_IN_MESSAGE, 401);
  if (refusal?.do === "change-password") return text(SET_PASSWORD_MESSAGE, 403);
  return text(NO_ACCESS_MESSAGE, 403);
}
