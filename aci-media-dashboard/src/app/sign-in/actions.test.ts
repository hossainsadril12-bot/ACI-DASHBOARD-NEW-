import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Store } from "@/store/client";
import { createTestStore } from "@/store/test-store";

// Only the in-memory store: getStore is swapped for a fresh test store per test. The data dir below is never opened.
const h = vi.hoisted(() => ({ store: undefined as unknown as Store, jar: new Map<string, string>(), ip: "10.0.0.1" }));
class Redirected extends Error {
  constructor(readonly to: string) { super(`redirect ${to}`); }
}
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (n: string) => (h.jar.has(n) ? { name: n, value: h.jar.get(n)! } : undefined),
    set: (n: string, v: string) => { h.jar.set(n, v); },
    delete: (n: string) => { h.jar.delete(n); },
  }),
  headers: async () => new Headers({ "x-forwarded-for": h.ip }),
}));
vi.mock("next/navigation", () => ({ redirect: (to: string) => { throw new Redirected(to); } }));
vi.mock("@/store/client", async (o) => ({ ...(await o<typeof import("@/store/client")>()), getStore: async () => h.store }));

const { signInAction, signOutAction } = await import("./actions");
const { SESSION_COOKIE, getSession } = await import("@/auth/session");
const { hashPassword } = await import("@/auth/password");
const { changeOwnPassword, createStaff } = await import("@/store/staff");
const { TOO_MANY_TRIES, resetAddressLimits } = await import("@/auth/address-limit");

const ADMIN_PASSWORD = "admin-password-123";
const opened: Store[] = [];
beforeAll(async () => {
  vi.stubEnv("MEDIA_MIND_DATA_DIR", "../never-opened-test-dir");
  vi.stubEnv("ADMIN_USER", "admin");
  vi.stubEnv("ADMIN_PASSWORD_HASH", await hashPassword(ADMIN_PASSWORD));
});
afterAll(() => {
  vi.unstubAllEnvs();
  for (const s of opened.splice(0)) s.$client.close();
});
beforeEach(async () => {
  h.store = await createTestStore();
  opened.push(h.store);
  h.jar.clear();
  h.ip = "10.0.0.1";
  resetAddressLimits();
});

const form = (user: string, password: string) => {
  const fd = new FormData();
  fd.set("user", user);
  fd.set("password", password);
  return fd;
};
const idle = { error: null };
/** Where the action sent the browser, or its returned state. */
const run = async (fd: FormData) => {
  try {
    return { state: await signInAction(idle, fd) };
  } catch (e) {
    if (e instanceof Redirected) return { to: e.to };
    throw e;
  }
};
const addPerson = (id: string, sections: ("home" | "billing")[]) =>
  createStaff(h.store, { id, name: id, password: "first-password-1", role: "viewer", sections, businesses: null }, "admin");

describe("signInAction sends each person to the right place", () => {
  it("the admin goes to Home with an admin session", async () => {
    expect(await run(form("admin", ADMIN_PASSWORD))).toEqual({ to: "/" });
    expect(await getSession(h.store, h.jar.get(SESSION_COOKIE))).toEqual({ staffId: null });
  });

  it("a person with a password to change goes to Set your own password", async () => {
    await addPerson("RINA", ["home"]);
    expect(await run(form("rina", "first-password-1"))).toEqual({ to: "/change-password" });
    expect(await getSession(h.store, h.jar.get(SESSION_COOKIE))).toEqual({ staffId: "RINA" });
  });

  it("a person who set their password goes to their first page", async () => {
    await addPerson("RINA", ["billing"]);
    await changeOwnPassword(h.store, "RINA", "first-password-1", "second-password-2");
    expect(await run(form("RINA", "second-password-2"))).toEqual({ to: "/billing/overview" });
    await addPerson("SAM", ["home", "billing"]);
    await changeOwnPassword(h.store, "SAM", "first-password-1", "second-password-2");
    expect(await run(form("SAM", "second-password-2"))).toEqual({ to: "/" });
  });

  it("a wrong password stays on the page with a message and no cookie", async () => {
    await addPerson("RINA", ["home"]);
    const out = await run(form("RINA", "not-the-password"));
    expect(out.state?.error).toMatch(/^Wrong staff ID or password/);
    expect(h.jar.has(SESSION_COOKIE)).toBe(false);
  });
});

describe("signInAction limits tries per address", () => {
  it("refuses the 21st try from one address within 10 minutes, but not another address", async () => {
    for (let i = 0; i < 20; i++) expect((await run(form(`NOBODY${i}`, "wrong-password-x"))).state?.error).not.toBe(TOO_MANY_TRIES);
    expect(await run(form("admin", ADMIN_PASSWORD))).toEqual({ state: { error: TOO_MANY_TRIES } });
    expect(h.jar.has(SESSION_COOKIE)).toBe(false);
    h.ip = "10.0.0.2";
    expect(await run(form("admin", ADMIN_PASSWORD))).toEqual({ to: "/" });
  });

  it("counts only wrong tries: many right sign-ins from one office address are never refused", async () => {
    for (let i = 0; i < 25; i++) expect(await run(form("admin", ADMIN_PASSWORD))).toEqual({ to: "/" });
    for (let i = 0; i < 19; i++) await run(form(`NOBODY${i}`, "wrong-password-x"));
    expect(await run(form("admin", ADMIN_PASSWORD))).toEqual({ to: "/" });
    await run(form("NOBODY", "wrong-password-x"));
    expect(await run(form("admin", ADMIN_PASSWORD))).toEqual({ state: { error: TOO_MANY_TRIES } });
  });
});

describe("signOutAction", () => {
  it("ends a person's session and clears the cookie", async () => {
    await addPerson("RINA", ["home"]);
    await run(form("RINA", "first-password-1"));
    const token = h.jar.get(SESSION_COOKIE);
    expect(await getSession(h.store, token)).toEqual({ staffId: "RINA" });
    await expect(signOutAction()).rejects.toEqual(new Redirected("/"));
    expect(await getSession(h.store, token)).toBeNull();
    expect(h.jar.has(SESSION_COOKIE)).toBe(false);
  });
});
