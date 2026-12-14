import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Store } from "@/store/client";
import { createTestStore } from "@/store/test-store";

// Only the in-memory store: getStore is swapped for a fresh test store per test.
const h = vi.hoisted(() => ({ store: undefined as unknown as Store, jar: new Map<string, string>() }));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (n: string) => (h.jar.has(n) ? { name: n, value: h.jar.get(n)! } : undefined),
    set: (n: string, v: string) => { h.jar.set(n, v); },
    delete: (n: string) => { h.jar.delete(n); },
  }),
  headers: async () => new Headers({ "x-forwarded-for": "10.0.0.1" }),
}));
vi.mock("@/store/client", async (o) => ({ ...(await o<typeof import("@/store/client")>()), getStore: async () => h.store }));

const { makeRecoveryCodeAction } = await import("./actions");
const { NOT_ADMIN_MESSAGE } = await import("@/auth/admin");
const { signInAsAdmin, signInAsStaff } = await import("@/auth/test-people");
const { checkRecoveryCode, getRecoveryStatus, makeRecoveryCode } = await import("@/auth/admin-credentials");

const { hashPassword } = await import("@/auth/password");
const { TOO_MANY_TRIES, resetAddressLimits } = await import("@/auth/address-limit");
const { WRONG_CURRENT_PASSWORD } = await import("@/store/staff");
const { MAX_TRIES, getLockState } = await import("@/auth/lockout");

const PASSWORD = "admin-password-123";
const opened: Store[] = [];
beforeAll(async () => {
  vi.stubEnv("MEDIA_MIND_DATA_DIR", "../never-opened-test-dir");
  vi.stubEnv("ADMIN_USER", "admin");
  vi.stubEnv("ADMIN_PASSWORD_HASH", await hashPassword(PASSWORD));
});
afterAll(() => {
  vi.unstubAllEnvs();
  for (const s of opened.splice(0)) s.$client.close();
});
beforeEach(async () => {
  h.store = await createTestStore();
  opened.push(h.store);
  h.jar.clear();
  resetAddressLimits();
});

describe("makeRecoveryCodeAction", () => {
  it("refuses a visitor and leaves the stored code alone", async () => {
    const old = await makeRecoveryCode(h.store, new Date());
    expect(await makeRecoveryCodeAction(PASSWORD)).toEqual({ error: NOT_ADMIN_MESSAGE });
    expect((await checkRecoveryCode(h.store, old)).ok).toBe(true);
  });

  it("refuses a staff session (even an editor) and leaves the stored code alone", async () => {
    const old = await makeRecoveryCode(h.store, new Date());
    await signInAsStaff(h.store, h.jar, { role: "editor", sections: ["spend"] });
    expect(await makeRecoveryCodeAction(PASSWORD)).toEqual({ error: NOT_ADMIN_MESSAGE });
    expect((await checkRecoveryCode(h.store, old)).ok).toBe(true);
  });

  it("gives the admin a working new code and stops the old one", async () => {
    const old = await makeRecoveryCode(h.store, new Date(Date.now() - 86_400_000));
    await signInAsAdmin(h.store, h.jar);
    const res = await makeRecoveryCodeAction(PASSWORD);
    expect(res).toEqual({ code: expect.stringMatching(/^[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{16}$/) });
    const code = (res as { code: string }).code;
    expect(code).not.toBe(old);
    expect((await checkRecoveryCode(h.store, code)).ok).toBe(true);
    expect((await checkRecoveryCode(h.store, old)).ok).toBe(false);
    expect((await getRecoveryStatus(h.store))!.madeAt.getTime()).toBeGreaterThan(Date.now() - 60_000);
  });

  it("a wrong password gives the plain error, leaves the old code working and counts on the admin lock", async () => {
    const old = await makeRecoveryCode(h.store, new Date());
    await signInAsAdmin(h.store, h.jar);
    expect(await makeRecoveryCodeAction("not the password")).toEqual({ error: WRONG_CURRENT_PASSWORD });
    expect((await checkRecoveryCode(h.store, old)).ok).toBe(true);
    expect((await getLockState(h.store)).triesLeft).toBe(MAX_TRIES - 1);
  });

  it("an empty password is refused the same way", async () => {
    const old = await makeRecoveryCode(h.store, new Date());
    await signInAsAdmin(h.store, h.jar);
    expect(await makeRecoveryCodeAction("")).toEqual({ error: WRONG_CURRENT_PASSWORD });
    expect((await checkRecoveryCode(h.store, old)).ok).toBe(true);
  });

  it("a visitor with the right password is still refused (the admin check comes first)", async () => {
    const old = await makeRecoveryCode(h.store, new Date());
    expect(await makeRecoveryCodeAction(PASSWORD)).toEqual({ error: NOT_ADMIN_MESSAGE });
    expect((await getLockState(h.store)).triesLeft).toBe(MAX_TRIES);
    expect((await checkRecoveryCode(h.store, old)).ok).toBe(true);
  });

  it("is limited per address: 20 wrong tries, then refused even with the right password", async () => {
    const old = await makeRecoveryCode(h.store, new Date());
    await signInAsAdmin(h.store, h.jar);
    for (let i = 0; i < 20; i++) await makeRecoveryCodeAction("not the password");
    expect(await makeRecoveryCodeAction(PASSWORD)).toEqual({ error: TOO_MANY_TRIES });
    expect((await checkRecoveryCode(h.store, old)).ok).toBe(true);
  });

  it("logs one [admin] line and never the code or the password", async () => {
    await signInAsAdmin(h.store, h.jar);
    const spies = (["log", "info", "warn", "error", "debug"] as const).map((m) => vi.spyOn(console, m).mockImplementation(() => {}));
    try {
      const res = await makeRecoveryCodeAction(PASSWORD);
      const [log, info, warn, error, debug] = spies;
      for (const s of [log, warn, error, debug]) expect(s).not.toHaveBeenCalled();
      expect(info).toHaveBeenCalledTimes(1);
      const line = info.mock.calls[0].map(String).join(" ");
      expect(line).toMatch(/^\[admin\] /);
      expect(line).not.toContain((res as { code: string }).code);
      expect(line).not.toContain(PASSWORD);
    } finally {
      for (const s of spies) s.mockRestore();
    }
  });

  it("returns a plain error when the store fails, and logs the error but never the code or the password", async () => {
    await signInAsAdmin(h.store, h.jar);
    const old = await makeRecoveryCode(h.store, new Date());
    const real = h.store;
    h.store = new Proxy(real, {
      get: (t, k) => (k === "transaction" ? async () => { throw new Error("disk on fire"); } : Reflect.get(t, k)),
    }) as Store;
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      expect(await makeRecoveryCodeAction(PASSWORD)).toEqual({ error: "Could not make a new code. Try again." });
      expect(err).toHaveBeenCalledTimes(1);
      const logged = JSON.stringify(err.mock.calls[0].map((a) => (a instanceof Error ? a.message : a)));
      expect(logged).toContain("disk on fire");
      expect(logged).not.toContain(old);
      expect(logged).not.toContain(PASSWORD);
    } finally {
      err.mockRestore();
      h.store = real;
    }
    expect((await checkRecoveryCode(h.store, old)).ok).toBe(true);
  });
});
