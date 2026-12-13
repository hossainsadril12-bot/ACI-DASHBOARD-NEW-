import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Store } from "@/store/client";
import { createTestStore } from "@/store/test-store";

const h = vi.hoisted(() => ({ jar: new Map<string, string>(), store: undefined as unknown }));
const jar = h.jar;
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: (name: string) => (h.jar.has(name) ? { name, value: h.jar.get(name)! } : undefined) }),
}));
vi.mock("@/store/client", async (orig) => ({
  ...(await orig<typeof import("@/store/client")>()),
  getStore: async () => h.store,
}));

const { NOT_ADMIN_MESSAGE, NOT_ALLOWED_MESSAGE, NotAdminError, isAdmin, requireAdmin, requireDataEntry } = await import("./admin");
const { staff } = await import("@/store/schema");
const { ValidationError } = await import("@/server/errors");
const { SESSION_COOKIE, SESSION_MS, createSession } = await import("./session");

let store: Store;
beforeEach(async () => {
  jar.clear();
  store = await createTestStore();
  h.store = store;
});

describe("admin guard", () => {
  it("refuses a request without a session cookie", async () => {
    expect(await isAdmin()).toBe(false);
    await expect(requireAdmin()).rejects.toBeInstanceOf(NotAdminError);
    await expect(requireAdmin()).rejects.toThrow(NOT_ADMIN_MESSAGE);
    expect(NOT_ADMIN_MESSAGE).toBe("Only the admin can change data. Please sign in.");
  });

  it("refuses a made-up cookie", async () => {
    jar.set(SESSION_COOKIE, "made-up-token");
    expect(await isAdmin()).toBe(false);
  });

  it("refuses an expired session", async () => {
    const { token } = await createSession(store, new Date(Date.now() - SESSION_MS - 1000));
    jar.set(SESSION_COOKIE, token);
    expect(await isAdmin()).toBe(false);
  });

  it("lets a valid admin session through", async () => {
    const { token } = await createSession(store);
    jar.set(SESSION_COOKIE, token);
    expect(await isAdmin()).toBe(true);
    await expect(requireAdmin()).resolves.toBeUndefined();
  });
});

describe("people and the guards", () => {
  const signInAs = async (over: { role: "editor" | "viewer"; mustChange?: boolean; active?: boolean }) => {
    await store.insert(staff).values({ id: "ACI-1", name: "Rahim", passwordHash: "h", sections: ["home"], mustChange: false, ...over });
    const { token } = await createSession(store, new Date(), "ACI-1");
    jar.set(SESSION_COOKIE, token);
  };

  it("a person's session never makes isAdmin() true and requireAdmin refuses them", async () => {
    await signInAs({ role: "editor" });
    expect(await isAdmin()).toBe(false);
    await expect(requireAdmin()).rejects.toBeInstanceOf(NotAdminError);
  });

  it("requireDataEntry lets the admin and an editor through", async () => {
    const { token } = await createSession(store);
    jar.set(SESSION_COOKIE, token);
    await expect(requireDataEntry()).resolves.toBeUndefined();
    jar.clear();
    await signInAs({ role: "editor" });
    await expect(requireDataEntry()).resolves.toBeUndefined();
  });

  it("requireDataEntry refuses a visitor as not admin", async () => {
    await expect(requireDataEntry()).rejects.toBeInstanceOf(NotAdminError);
  });

  it.each([
    ["a viewer", { role: "viewer" as const }],
    ["an editor with a password to change", { role: "editor" as const, mustChange: true }],
  ])("requireDataEntry refuses %s with the plain not-allowed message", async (_, over) => {
    await signInAs(over);
    const err = await requireDataEntry().catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ValidationError);
    expect(err).not.toBeInstanceOf(NotAdminError);
    expect((err as Error).message).toBe(NOT_ALLOWED_MESSAGE);
    expect(NOT_ALLOWED_MESSAGE).toBe("You do not have access to do this.");
  });

  it("requireDataEntry treats a switched-off editor as a visitor", async () => {
    await signInAs({ role: "editor", active: false });
    await expect(requireDataEntry()).rejects.toBeInstanceOf(NotAdminError);
  });
});
