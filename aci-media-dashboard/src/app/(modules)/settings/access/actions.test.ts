import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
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
}));
vi.mock("@/store/client", async (o) => ({ ...(await o<typeof import("@/store/client")>()), getStore: async () => h.store }));

const { makeRecoveryCodeAction } = await import("./actions");
const { NOT_ADMIN_MESSAGE } = await import("@/auth/admin");
const { signInAsAdmin, signInAsStaff } = await import("@/auth/test-people");
const { checkRecoveryCode, getRecoveryStatus, makeRecoveryCode } = await import("@/auth/admin-credentials");

const opened: Store[] = [];
afterAll(() => { for (const s of opened.splice(0)) s.$client.close(); });
beforeEach(async () => {
  h.store = await createTestStore();
  opened.push(h.store);
  h.jar.clear();
});

describe("makeRecoveryCodeAction", () => {
  it("refuses a visitor and leaves the stored code alone", async () => {
    const old = await makeRecoveryCode(h.store, new Date());
    expect(await makeRecoveryCodeAction()).toEqual({ error: NOT_ADMIN_MESSAGE });
    expect((await checkRecoveryCode(h.store, old)).ok).toBe(true);
  });

  it("refuses a staff session (even an editor) and leaves the stored code alone", async () => {
    const old = await makeRecoveryCode(h.store, new Date());
    await signInAsStaff(h.store, h.jar, { role: "editor", sections: ["spend"] });
    expect(await makeRecoveryCodeAction()).toEqual({ error: NOT_ADMIN_MESSAGE });
    expect((await checkRecoveryCode(h.store, old)).ok).toBe(true);
  });

  it("gives the admin a working new code and stops the old one", async () => {
    const old = await makeRecoveryCode(h.store, new Date(Date.now() - 86_400_000));
    await signInAsAdmin(h.store, h.jar);
    const res = await makeRecoveryCodeAction();
    expect(res).toEqual({ code: expect.stringMatching(/^[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{16}$/) });
    const code = (res as { code: string }).code;
    expect(code).not.toBe(old);
    expect((await checkRecoveryCode(h.store, code)).ok).toBe(true);
    expect((await checkRecoveryCode(h.store, old)).ok).toBe(false);
    expect((await getRecoveryStatus(h.store))!.madeAt.getTime()).toBeGreaterThan(Date.now() - 60_000);
  });

  it("never logs the code", async () => {
    await signInAsAdmin(h.store, h.jar);
    const spies = (["log", "info", "warn", "error", "debug"] as const).map((m) => vi.spyOn(console, m).mockImplementation(() => {}));
    try {
      await makeRecoveryCodeAction();
      for (const s of spies) expect(s).not.toHaveBeenCalled();
    } finally {
      for (const s of spies) s.mockRestore();
    }
  });

  it("returns a plain error when the store fails, and logs the error but never the code", async () => {
    await signInAsAdmin(h.store, h.jar);
    const old = await makeRecoveryCode(h.store, new Date());
    const real = h.store;
    h.store = new Proxy(real, {
      get: (t, k) => (k === "transaction" ? async () => { throw new Error("disk on fire"); } : Reflect.get(t, k)),
    }) as Store;
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      expect(await makeRecoveryCodeAction()).toEqual({ error: "Could not make a new code. Try again." });
      expect(err).toHaveBeenCalledTimes(1);
      const logged = JSON.stringify(err.mock.calls[0].map((a) => (a instanceof Error ? a.message : a)));
      expect(logged).toContain("disk on fire");
      expect(logged).not.toContain(old);
    } finally {
      err.mockRestore();
      h.store = real;
    }
    expect((await checkRecoveryCode(h.store, old)).ok).toBe(true);
  });
});
