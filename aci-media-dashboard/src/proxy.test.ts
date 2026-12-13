import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest, type NextResponse } from "next/server";
import { getRedirectUrl, getRewrittenUrl, isRewrite, unstable_doesMiddlewareMatch } from "next/experimental/testing/server";
import type { Store } from "@/store/client";
import { createTestStore } from "@/store/test-store";
import type { Person } from "@/auth/access";

// Only the in-memory store: getStore is swapped for a fresh test store per test.
const h = vi.hoisted(() => ({ store: undefined as unknown as Store }));
vi.mock("@/store/client", async (o) => ({ ...(await o<typeof import("@/store/client")>()), getStore: async () => h.store }));

const { config, decide, proxy } = await import("./proxy");
const { SESSION_COOKIE, createSession } = await import("@/auth/session");
const { changeOwnPassword, createStaff, setRequireSignIn } = await import("@/store/staff");

const ADMIN: Person = { kind: "admin" };
const VISITOR: Person = { kind: "visitor" };
const staff = (over: Partial<Extract<Person, { kind: "staff" }>> = {}): Person => ({
  kind: "staff", id: "RINA", name: "Rina", role: "viewer", sections: ["billing"], businesses: null, mustChange: false, ...over,
});
const q = (s = "") => new URLSearchParams(s);

describe("decide: who may open a page", () => {
  it("sends a visitor to Sign in when sign-in is required, and lets them read when it is not", () => {
    expect(decide(VISITOR, true, "/billing/sheet", q())).toEqual({ do: "redirect", to: "/sign-in" });
    expect(decide(VISITOR, true, "/", q())).toEqual({ do: "redirect", to: "/sign-in" });
    expect(decide(VISITOR, false, "/billing/sheet", q())).toEqual({ do: "next" });
  });

  it("never sends anyone away from Sign in or No access", () => {
    expect(decide(VISITOR, true, "/sign-in", q())).toEqual({ do: "next" });
    expect(decide(VISITOR, true, "/no-access", q())).toEqual({ do: "next" });
    expect(decide(staff({ mustChange: true }), false, "/sign-in", q())).toEqual({ do: "next" });
  });

  it("sends a person with a password to change to Set your own password, and lets them stay there", () => {
    const p = staff({ mustChange: true, sections: ["billing", "home"] });
    expect(decide(p, false, "/billing/sheet", q())).toEqual({ do: "redirect", to: "/change-password" });
    expect(decide(p, false, "/", q())).toEqual({ do: "redirect", to: "/change-password" });
    expect(decide(p, false, "/change-password", q())).toEqual({ do: "next" });
  });

  it("shows No access for a page a person was not given, keeping the asked path", () => {
    expect(decide(staff(), false, "/atl", q())).toEqual({ do: "rewrite", to: "/no-access?from=%2Fatl" });
    expect(decide(staff(), false, "/old-home", q())).toEqual({ do: "rewrite", to: "/no-access?from=%2Fold-home" });
    expect(decide(staff(), false, "/settings/users", q())).toEqual({ do: "rewrite", to: "/no-access?from=%2Fsettings%2Fusers" });
  });

  it("lets a person open the pages they were given (positive control)", () => {
    expect(decide(staff(), true, "/billing/sheet", q())).toEqual({ do: "next" });
    expect(decide(staff(), true, "/settings/access", q())).toEqual({ do: "next" });
  });

  it("sends a person without Home from / to their first page", () => {
    expect(decide(staff(), false, "/", q())).toEqual({ do: "redirect", to: "/billing/overview" });
    expect(decide(staff({ sections: [], role: "editor" }), false, "/", q())).toEqual({ do: "redirect", to: "/data-entry" });
    expect(decide(staff({ sections: ["home"] }), false, "/", q())).toEqual({ do: "next" });
  });

  it("lets the admin open every page, old ones too", () => {
    for (const path of ["/", "/old-home", "/settings/users", "/businesses/x"]) expect(decide(ADMIN, true, path, q())).toEqual({ do: "next" });
  });
});

describe("decide: the remembered month and brand", () => {
  it("adds the saved month and brand on the old six pages only", () => {
    const saved = { month: "2026-03", brand: "7" };
    expect(decide(ADMIN, false, "/plan", q(), saved)).toEqual({ do: "rewrite", to: "/plan?month=2026-03&brand=7" });
    expect(decide(VISITOR, false, "/old-home", q(), saved)).toEqual({ do: "rewrite", to: "/old-home?month=2026-03&brand=7" });
    expect(decide(ADMIN, false, "/atl", q(), saved)).toEqual({ do: "next" });
  });

  it("keeps what the address already has, and Competitors keeps its own brand", () => {
    expect(decide(ADMIN, false, "/plan", q("month=2025-12&brand=2"), { month: "2026-03", brand: "7" })).toEqual({ do: "next" });
    expect(decide(ADMIN, false, "/plan", q("month=2025-12"), { month: "2026-03", brand: "7" })).toEqual({ do: "rewrite", to: "/plan?month=2025-12&brand=7" });
    expect(decide(ADMIN, false, "/competitors", q(), { month: "2026-03", brand: "7" })).toEqual({ do: "rewrite", to: "/competitors?month=2026-03" });
  });

  it("ignores a bad saved month or brand", () => {
    expect(decide(ADMIN, false, "/plan", q(), { month: "2026-13", brand: "x" })).toEqual({ do: "next" });
  });

  it("never applies the view to a page the person may not open", () => {
    expect(decide(staff(), false, "/plan", q(), { month: "2026-03" })).toEqual({ do: "rewrite", to: "/no-access?from=%2Fplan" });
    expect(decide(staff({ sections: ["plan"] }), false, "/plan", q(), { month: "2026-03" })).toEqual({ do: "rewrite", to: "/plan?month=2026-03" });
  });
});

describe("config.matcher", () => {
  const runs = (url: string, headers: Record<string, string> = {}) => unstable_doesMiddlewareMatch({ config, url, headers });

  it("runs for pages", () => {
    for (const url of ["/", "/billing/sheet", "/plan", "/settings/users", "/change-password"]) expect(runs(url)).toBe(true);
  });

  it("never runs for the API, Next's own files or files with an extension", () => {
    expect(runs("/api/uploads/preview")).toBe(false);
    expect(runs("/api/download/source/1")).toBe(false);
    expect(runs("/_next/static/chunks/app.js")).toBe(false);
    expect(runs("/favicon.ico")).toBe(false);
  });

  it("still runs when a request carries a next-action header, so the header cannot skip the gate", () => {
    expect(runs("/data-entry", { "next-action": "abc123" })).toBe(true);
    expect(runs("/plan", { "next-action": "abc123" })).toBe(true);
  });
});

describe("proxy(): reads the session and the setting from the store", () => {
  const opened: Store[] = [];
  afterAll(() => { for (const s of opened.splice(0)) s.$client.close(); });
  beforeEach(async () => {
    h.store = await createTestStore();
    opened.push(h.store);
  });

  const request = (path: string, cookies: Record<string, string> = {}, init: { method?: string; headers?: Record<string, string> } = {}) =>
    new NextRequest(`http://localhost:3000${path}`, {
      method: init.method ?? "GET",
      headers: { cookie: Object.entries(cookies).map(([k, v]) => `${k}=${v}`).join("; "), ...init.headers },
    });
  const ACTION = { "next-action": "7f0000000000000000000000000000000000000000" };
  const actionPost = (path: string, cookies: Record<string, string> = {}) => request(path, cookies, { method: "POST", headers: ACTION });
  const passes = (res: NextResponse) => res.headers.get("x-middleware-next") === "1" && !isRewrite(res) && getRedirectUrl(res) === null;
  const signedIn = async (id: string, sections: ("billing" | "home" | "plan")[]) => {
    await addPerson(id, sections);
    await changeOwnPassword(h.store, id, "first-password-1", "second-password-2");
    return (await createSession(h.store, new Date(), id)).token;
  };
  const addPerson = async (id: string, sections: ("billing" | "home" | "plan")[]) =>
    createStaff(h.store, { id, name: id, password: "first-password-1", role: "viewer", sections, businesses: null }, "admin");

  it("redirects a visitor to Sign in only when sign-in is required", async () => {
    expect(getRedirectUrl(await proxy(request("/billing/sheet")))).toBeNull();
    await setRequireSignIn(h.store, true);
    expect(getRedirectUrl(await proxy(request("/billing/sheet")))).toBe("http://localhost:3000/sign-in");
  });

  it("redirects a person with a password to change, and rewrites a blocked page to No access", async () => {
    await addPerson("RINA", ["billing"]);
    const first = await createSession(h.store, new Date(), "RINA");
    expect(getRedirectUrl(await proxy(request("/billing/sheet", { [SESSION_COOKIE]: first.token })))).toBe("http://localhost:3000/change-password");

    await changeOwnPassword(h.store, "RINA", "first-password-1", "second-password-2");
    const { token } = await createSession(h.store, new Date(), "RINA");
    const blocked = await proxy(request("/atl", { [SESSION_COOKIE]: token }));
    expect(isRewrite(blocked)).toBe(true);
    expect(getRewrittenUrl(blocked)).toBe("http://localhost:3000/no-access?from=%2Fatl");
    const open = await proxy(request("/billing/sheet", { [SESSION_COOKIE]: token }));
    expect(isRewrite(open)).toBe(false);
    expect(getRedirectUrl(open)).toBeNull();
  });

  it("gates a GET that carries a next-action header like any other page request", async () => {
    const token = await signedIn("RINA", ["billing"]);
    const res = await proxy(request("/atl", { [SESSION_COOKIE]: token }, { headers: ACTION }));
    expect(isRewrite(res)).toBe(true);
    expect(getRewrittenUrl(res)).toBe("http://localhost:3000/no-access?from=%2Fatl");
    await setRequireSignIn(h.store, true);
    expect(getRedirectUrl(await proxy(request("/billing/sheet", {}, { headers: ACTION })))).toBe("http://localhost:3000/sign-in");
  });

  it("lets a server action through on a page the person may open, untouched by the remembered view", async () => {
    const token = await signedIn("RINA", ["billing", "plan"]);
    expect(passes(await proxy(actionPost("/billing/sheet", { [SESSION_COOKIE]: token })))).toBe(true);
    expect(passes(await proxy(actionPost("/plan", { [SESSION_COOKIE]: token, "aci-month": "2026-03" })))).toBe(true);
    await setRequireSignIn(h.store, true);
    expect(passes(await proxy(actionPost("/sign-in")))).toBe(true);
  });

  it("never lets a server action reach a page the person may not open (it could render that page)", async () => {
    const token = await signedIn("RINA", ["billing"]);
    const blocked = await proxy(actionPost("/atl", { [SESSION_COOKIE]: token }));
    expect(passes(blocked)).toBe(false);
    expect(blocked.status).toBe(403);
    expect(blocked.headers.get("x-action-redirect")).toBe("/no-access?from=%2Fatl;replace");
    expect(await blocked.text()).toBe("");

    await setRequireSignIn(h.store, true);
    const visitor = await proxy(actionPost("/billing/sheet"));
    expect(passes(visitor)).toBe(false);
    expect(visitor.headers.get("x-action-redirect")).toBe("/sign-in;replace");
  });

  it("still adds the remembered month on /plan", async () => {
    const res = await proxy(request("/plan", { "aci-month": "2026-03" }));
    expect(getRewrittenUrl(res)).toBe("http://localhost:3000/plan?month=2026-03");
  });
});
