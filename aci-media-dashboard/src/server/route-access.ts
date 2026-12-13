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

/** A refusal from the page rules: its status and plain message. */
export type PageRefusal = { status: 401 | 403; message: string };

/**
 * The page rules for a route or a read action: the person when they may open at least one of these pages, else why not
 * (sign in, set your own password, or no access). No pages at all is a refusal.
 */
export async function checkPages(paths: string | readonly string[]): Promise<{ person: Person; refusal: PageRefusal | null }> {
  const person = await getPerson();
  const requireSignIn = await mustSignIn(person);
  let refusal: Gate | null = null;
  for (const p of typeof paths === "string" ? [paths] : paths) {
    const g = gate(person, requireSignIn, p);
    if (g.do === "next") return { person, refusal: null };
    refusal ??= g;
  }
  if (refusal?.do === "sign-in") return { person, refusal: { status: 401, message: SIGN_IN_MESSAGE } };
  if (refusal?.do === "change-password") return { person, refusal: { status: 403, message: SET_PASSWORD_MESSAGE } };
  return { person, refusal: { status: 403, message: NO_ACCESS_MESSAGE } };
}

export type RouteGate = { refused: Response; person?: undefined } | { refused: null; person: Person };

/**
 * The page gate for an API route: the person (refused null) when they may open at least one of these pages; else a
 * plain 401 (sign in) or 403 to return as is.
 */
export async function routeGate(paths: string | readonly string[]): Promise<RouteGate> {
  const { person, refusal } = await checkPages(paths);
  return refusal ? { refused: text(refusal.message, refusal.status) } : { refused: null, person };
}
