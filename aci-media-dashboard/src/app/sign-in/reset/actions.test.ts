import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Store } from "@/store/client";
import { createTestStore } from "@/store/test-store";

// Only the in-memory store: getStore is swapped for a fresh test store per test.
const h = vi.hoisted(() => ({ store: undefined as unknown as Store, jar: new Map<string, string>(), ip: "10.0.0.1" }));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (n: string) => (h.jar.has(n) ? { name: n, value: h.jar.get(n)! } : undefined),
    set: (n: string, v: string) => { h.jar.set(n, v); },
    delete: (n: string) => { h.jar.delete(n); },
  }),
  headers: async () => new Headers({ "x-forwarded-for": h.ip }),
}));
vi.mock("@/store/client", async (o) => ({ ...(await o<typeof import("@/store/client")>()), getStore: async () => h.store }));

const { resetAction } = await import("./actions");
const { SESSION_COOKIE, getSession } = await import("@/auth/session");
const { hashPassword } = await import("@/auth/password");
const { makeRecoveryCode } = await import("@/auth/admin-credentials");
const { RESET_WRONG_MESSAGE } = await import("@/auth/reset-admin");
const { TOO_MANY_TRIES, resetAddressLimits } = await import("@/auth/address-limit");
const { formatCode } = await import("@/auth/recovery-code");

const opened: Store[] = [];
let code = "";
beforeAll(async () => {
  vi.stubEnv("MEDIA_MIND_DATA_DIR", "../never-opened-test-dir");
  vi.stubEnv("ADMIN_USER", "admin");
  vi.stubEnv("ADMIN_PASSWORD_HASH", await hashPassword("admin-password-123"));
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
  code = await makeRecoveryCode(h.store, new Date());
});

const form = (o: Partial<Record<"user" | "code" | "next" | "repeat", string>> = {}) => {
  const fd = new FormData();
  const v = { user: "admin", code: formatCode(code), next: "a-brand-new-pass-1", repeat: "a-brand-new-pass-1", ...o };
  for (const [k, val] of Object.entries(v)) fd.set(k, val);
  return fd;
};
const idle = { error: null };

describe("resetAction", () => {
  it("with the right user and code signs in, returns the new code, and does not redirect", async () => {
    const out = await resetAction(idle, form());
    expect(out.error).toBeNull();
    expect(out.code).toMatch(/^[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{16}$/);
    expect(out.code).not.toBe(code);
    expect(await getSession(h.store, h.jar.get(SESSION_COOKIE))).toEqual({ staffId: null });
  });

  it("a wrong code gives the vague message and no cookie", async () => {
    const out = await resetAction(idle, form({ code: "2222-2222-2222-2222" }));
    expect(out).toMatchObject({ error: RESET_WRONG_MESSAGE, invalid: "code" });
    expect(h.jar.has(SESSION_COOKIE)).toBe(false);
  });

  it("a wrong user gives the same vague message", async () => {
    expect((await resetAction(idle, form({ user: "someone" }))).error).toBe(RESET_WRONG_MESSAGE);
  });

  it("a code works once", async () => {
    expect((await resetAction(idle, form())).error).toBeNull();
    expect((await resetAction(idle, form())).error).toBe(RESET_WRONG_MESSAGE);
  });

  it("limits tries per address, not another address", async () => {
    for (let i = 0; i < 20; i++) expect((await resetAction(idle, form({ next: "short", repeat: "short" }))).error).not.toBe(TOO_MANY_TRIES);
    h.ip = "10.0.0.1";
    // Rule failures do not count; wrong codes do. 20 wrong codes from one address, then the address is refused.
    resetAddressLimits();
    for (let i = 0; i < 20; i++) await resetAction(idle, form({ user: "nobody" }));
    expect(await resetAction(idle, form())).toEqual({ error: TOO_MANY_TRIES });
    expect(h.jar.has(SESSION_COOKIE)).toBe(false);
    h.ip = "10.0.0.2";
    expect((await resetAction(idle, form({ user: "nobody" }))).error).not.toBe(TOO_MANY_TRIES);
  });
});
