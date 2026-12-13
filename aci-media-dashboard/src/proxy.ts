import { NextResponse, type NextRequest } from "next/server";
import { BRAND_COOKIE, MONTH_COOKIE, MONTH_RE } from "@/lib/view-cookies";
import { firstPage, gate, personFromToken, ruleFor, type Person } from "@/auth/access";
import { SESSION_COOKIE } from "@/auth/session";
import { getStore } from "@/store/client";
import { getRequireSignIn } from "@/store/staff";

// The page gate: visitors to Sign in when it is required, people with a password to change to Set your own password,
// blocked pages to No access (a redirect, so the address bar, the breadcrumb and Sign out all belong to No access).
// Then, on the old pages with a month (and brand) filter, the remembered view.
// API routes check access themselves. Server actions do too, but an action posted to a page path can make Next
// render that page in its reply (after a revalidate or notFound()), so an action on a blocked page is turned away.

/** The pages with a month (and brand) filter, as before. */
const VIEW_PATHS: ReadonlySet<string> = new Set(["/old-home", "/plan", "/spend", "/performance", "/digital", "/competitors"]);

export type SavedView = { month?: string; brand?: string };
export type ProxyAction = { do: "next" } | { do: "redirect"; to: string } | { do: "rewrite"; to: string };

/** What to do with one page request. Pure: the caller reads the session, the setting and the cookies. */
export function decide(
  person: Person,
  requireSignIn: boolean,
  pathname: string,
  searchParams: URLSearchParams,
  saved: SavedView = {},
): ProxyAction {
  const g = gate(person, requireSignIn, pathname);
  if (g.do === "sign-in") return { do: "redirect", to: "/sign-in" };
  if (g.do === "change-password") return { do: "redirect", to: "/change-password" };
  if (g.do === "no-access") {
    if (pathname === "/") return { do: "redirect", to: firstPage(person) };
    return { do: "redirect", to: "/no-access" };
  }
  return viewRewrite(pathname, searchParams, saved);
}

// When the address has no month or brand, render the page with the ones the person last looked at,
// so a refresh, a menu click or a quick action keeps the same view. The address bar stays as typed.
// This only reads the remembered view; the page itself stores it (RememberView), so background
// prefetches of links with other months can never change it.
function viewRewrite(pathname: string, searchParams: URLSearchParams, saved: SavedView): ProxyAction {
  if (!VIEW_PATHS.has(pathname)) return { do: "next" };
  const target = new URLSearchParams(searchParams);
  let changed = false;
  if (!searchParams.has("month") && saved.month && MONTH_RE.test(saved.month)) {
    target.set("month", saved.month);
    changed = true;
  }
  // Competitors keeps its own brand choice, so the shared brand does not apply there.
  if (pathname !== "/competitors" && !searchParams.has("brand") && saved.brand && /^\d+$/.test(saved.brand)) {
    target.set("brand", saved.brand);
    changed = true;
  }
  return changed ? { do: "rewrite", to: `${pathname}?${target}` } : { do: "next" };
}

export async function proxy(request: NextRequest) {
  const url = request.nextUrl;
  // Sign in and No access are open to everyone and have no remembered view: nothing to read.
  if (ruleFor(url.pathname)?.kind === "public") return NextResponse.next();
  const store = await getStore();
  const [person, requireSignIn] = await Promise.all([
    personFromToken(store, request.cookies.get(SESSION_COOKIE)?.value),
    getRequireSignIn(store),
  ]);
  // A server action is a POST with a next-action header. Only the method and header together count:
  // a GET with the header is a page request and Next renders the page for it.
  if (request.method === "POST" && request.headers.has("next-action")) {
    if (gate(person, requireSignIn, url.pathname).do === "next") return NextResponse.next();
    // Blocked: no page render. The client router reads x-action-redirect and does a full load of the target,
    // where the page gate runs again (Sign in, Set your own password, or No access).
    const blocked = decide(person, requireSignIn, url.pathname, new URLSearchParams());
    const to = blocked.do === "next" ? "/no-access" : blocked.to;
    return new NextResponse(null, { status: 403, headers: { "x-action-redirect": `${to};replace`, "content-type": "text/plain" } });
  }
  const action = decide(person, requireSignIn, url.pathname, url.searchParams, {
    month: request.cookies.get(MONTH_COOKIE)?.value,
    brand: request.cookies.get(BRAND_COOKIE)?.value,
  });
  if (action.do === "next") return NextResponse.next();
  const target = new URL(action.to, request.url);
  return action.do === "redirect" ? NextResponse.redirect(target) : NextResponse.rewrite(target);
}

// Every page and every server action POST, never /api, /_next or a file with an extension. Server action bodies
// stay under proxy's 10 MB buffer cap (uploads go to /api), and API routes check access themselves.
export const config = {
  matcher: ["/((?!_next/|api/|.*\\..*).*)"],
};
