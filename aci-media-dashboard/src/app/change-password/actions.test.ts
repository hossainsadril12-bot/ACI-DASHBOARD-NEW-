import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Store } from "@/store/client";
import { createTestStore } from "@/store/test-store";

// Only the in-memory store: getStore is swapped for a fresh test store per test.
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

const { changePasswordAction } = await import("./actions");
const { WRONG_CURRENT_MESSAGE, MISMATCH_MESSAGE } = await import("./messages");
const { SESSION_COOKIE, createSession, getSession } = await import("@/auth/session");
const { NOT_ADMIN_MESSAGE } = await import("@/auth/admin");
const { createStaff, getStaff, getStaffHash } = await import("@/store/staff");
const { verifyPassword } = await import("@/auth/password");
const { TOO_MANY_TRIES, resetAddressLimits } = await import("@/auth/address-limit");
const { getLockState, staffLockKey } = await import("@/auth/lockout");
const { dhakaClock } = await import("./messages");

const { hashPassword } = await import("@/auth/password");
const { getAdminPasswordHash, makeRecoveryCode, checkRecoveryCode } = await import("@/auth/admin-credentials");
const { ADMIN_LOCK_KEY } = await import("@/auth/lockout");

const ADMIN_PASSWORD = "admin-password-123";
let envHash = "";
beforeAll(async () => {
  envHash = await hashPassword(ADMIN_PASSWORD);
  vi.stubEnv("MEDIA_MIND_DATA_DIR", "../never-opened-test-dir");
  vi.stubEnv("ADMIN_USER", "admin");
  vi.stubEnv("ADMIN_PASSWORD_HASH", envHash);
});

const FIRST = "first-password-1";
const NEXT = "second-password-2";
const opened: Store[] = [];
afterAll(() => { vi.unstubAllEnvs(); for (const s of opened.splice(0)) s.$client.close(); });
beforeEach(async () => {
  h.store = await createTestStore();
  opened.push(h.store);
  h.jar.clear();
  h.ip = "10.0.0.1";
  resetAddressLimits();
});

const form = (current: string, next: string, repeat = next) => {
  const fd = new FormData();
  fd.set("current", current);
  fd.set("next", next);
  fd.set("repeat", repeat);
  return fd;
};
const run = async (fd: FormData) => {
  try {
    return { state: await changePasswordAction({ error: null }, fd) };
  } catch (e) {
    if (e instanceof Redirected) return { to: e.to };
    throw e;
  }
};
const addPerson = (id: string) =>
  createStaff(h.store, { id, name: id, password: FIRST, role: "viewer", sections: ["billing"], businesses: null }, "admin");
const signInAs = async (id: string | null) => {
  const { token } = await createSession(h.store, new Date(), id);
  h.jar.set(SESSION_COOKIE, token);
  return token;
};
const stillFirst = async (id: string) => verifyPassword(FIRST, (await getStaffHash(h.store, id))!.hash);

describe("changePasswordAction refuses a visitor", () => {
  it("refuses a visitor and a forged cookie", async () => {
    await addPerson("RINA");
    expect(await run(form(FIRST, NEXT))).toEqual({ state: { error: NOT_ADMIN_MESSAGE } });
    h.jar.set(SESSION_COOKIE, "forged-token");
    expect(await run(form(FIRST, NEXT))).toEqual({ state: { error: NOT_ADMIN_MESSAGE } });
    expect(await stillFirst("RINA")).toBe(true);
  });
});

describe("changePasswordAction for a signed-in person", () => {
  it("sets the new password, ends the old session, makes a fresh one and goes to their first page", async () => {
    await addPerson("RINA");
    const old = await signInAs("RINA");
    expect(await run(form(FIRST, NEXT))).toEqual({ to: "/billing/overview" });
    expect(await getSession(h.store, old)).toBeNull();
    const fresh = h.jar.get(SESSION_COOKIE);
    expect(fresh).not.toBe(old);
    expect(await getSession(h.store, fresh)).toEqual({ staffId: "RINA" });
    expect((await getStaff(h.store, "RINA"))?.mustChange).toBe(false);
    expect(await verifyPassword(NEXT, (await getStaffHash(h.store, "RINA"))!.hash)).toBe(true);
  });

  it("refuses when the two new passwords differ, and does not count it as a wrong try", async () => {
    await addPerson("RINA");
    await signInAs("RINA");
    expect(await run(form(FIRST, NEXT, "something-else-3"))).toEqual({ state: { error: MISMATCH_MESSAGE, invalid: "new" } });
    expect(await stillFirst("RINA")).toBe(true);
    expect((await getLockState(h.store, new Date(), staffLockKey("RINA"))).triesLeft).toBe(5);
  });

  it("refuses the same password and a short one", async () => {
    await addPerson("RINA");
    await signInAs("RINA");
    expect((await run(form(FIRST, FIRST))).state).toMatchObject({ error: expect.any(String), invalid: "new" });
    expect((await run(form(FIRST, "short"))).state).toMatchObject({ error: expect.any(String), invalid: "new" });
    expect(await stillFirst("RINA")).toBe(true);
  });

  it("locks the account for 10 minutes after 5 wrong current passwords, even for the right one after", async () => {
    await addPerson("RINA");
    const token = await signInAs("RINA");
    for (let i = 0; i < 4; i++)
      expect(await run(form("wrong-current-x", NEXT))).toEqual({ state: { error: WRONG_CURRENT_MESSAGE, invalid: "current" } });
    const LOCKED = /^Too many wrong tries\. Try again after \d\d:\d\d \(Dhaka time\)\.$/;
    const fifth = (await run(form("wrong-current-x", NEXT))).state;
    expect(fifth?.error).toMatch(LOCKED);
    expect(fifth?.invalid).toBeUndefined();
    const { retryAt } = await getLockState(h.store, new Date(), staffLockKey("RINA"));
    expect(fifth?.error).toBe(`Too many wrong tries. Try again after ${dhakaClock(retryAt!)} (Dhaka time).`);
    expect((await getLockState(h.store, new Date(), staffLockKey("RINA"))).locked).toBe(true);
    expect((await run(form(FIRST, NEXT))).state?.error).toMatch(LOCKED);
    expect(await stillFirst("RINA")).toBe(true);
    expect(await getSession(h.store, token)).toEqual({ staffId: "RINA" });
  });

  it("counts wrong tries per person only", async () => {
    await addPerson("RINA");
    await addPerson("SAM");
    await signInAs("RINA");
    await run(form("wrong-current-x", NEXT));
    expect((await getLockState(h.store, new Date(), staffLockKey("RINA"))).triesLeft).toBe(4);
    expect((await getLockState(h.store, new Date(), staffLockKey("SAM"))).triesLeft).toBe(5);
  });

  it("refuses the 21st try from one address within 10 minutes", async () => {
    await addPerson("RINA");
    await signInAs("RINA");
    for (let i = 0; i < 20; i++) expect((await run(form(FIRST, NEXT, "mismatch-xxxxx"))).state?.error).toBe(MISMATCH_MESSAGE);
    expect(await run(form(FIRST, NEXT))).toEqual({ state: { error: TOO_MANY_TRIES } });
    expect(await stillFirst("RINA")).toBe(true);
  });

  it("does not count a password that was changed as a try against the address", async () => {
    // 21 changes: one more than the address limit. Each makes a person and changes a password (slow hashing).
    for (let i = 0; i < 21; i++) {
      await addPerson(`P${i}`);
      await signInAs(`P${i}`);
      expect(await run(form(FIRST, `new-password-${i}-xyz`))).toEqual({ to: "/billing/overview" });
    }
  }, 120_000);
});

describe("changePasswordAction for the admin", () => {
  it("sets the new password, keeps this session, ends other admin sessions, keeps the recovery code, and goes to My Access", async () => {
    const code = await makeRecoveryCode(h.store, new Date());
    await addPerson("RINA");
    const staffToken = await signInAs("RINA");
    const other = await signInAs(null);
    const mine = await signInAs(null);
    expect(await run(form(ADMIN_PASSWORD, NEXT))).toEqual({ to: "/settings/access" });
    expect(await getSession(h.store, mine)).toEqual({ staffId: null });
    expect(await getSession(h.store, other)).toBeNull();
    expect(await getSession(h.store, staffToken)).toEqual({ staffId: "RINA" });
    expect(h.jar.get(SESSION_COOKIE)).toBe(mine);
    expect(await verifyPassword(NEXT, await getAdminPasswordHash(h.store, envHash))).toBe(true);
    expect((await checkRecoveryCode(h.store, code)).ok).toBe(true);
  });

  it("marks the current password when it is wrong, and changes nothing", async () => {
    await signInAs(null);
    expect(await run(form("wrong-current-x", NEXT))).toEqual({ state: { error: WRONG_CURRENT_MESSAGE, invalid: "current" } });
    expect(await getAdminPasswordHash(h.store, envHash)).toBe(envHash);
  });

  it("marks the new fields when they differ or are too short", async () => {
    await signInAs(null);
    expect(await run(form(ADMIN_PASSWORD, NEXT, "something-else-3"))).toEqual({ state: { error: MISMATCH_MESSAGE, invalid: "new" } });
    expect((await run(form(ADMIN_PASSWORD, "short"))).state).toMatchObject({ invalid: "new" });
    expect(await getAdminPasswordHash(h.store, envHash)).toBe(envHash);
  });

  it("locks after 5 wrong current passwords", async () => {
    await signInAs(null);
    for (let i = 0; i < 4; i++) await run(form("wrong-current-x", NEXT));
    const fifth = (await run(form("wrong-current-x", NEXT))).state;
    expect(fifth?.error).toMatch(/^Too many wrong tries\. Try again after \d\d:\d\d \(Dhaka time\)\.$/);
    expect((await getLockState(h.store, new Date(), ADMIN_LOCK_KEY)).locked).toBe(true);
    expect((await run(form(ADMIN_PASSWORD, NEXT))).state?.error).toMatch(/^Too many wrong tries/);
    expect(await getAdminPasswordHash(h.store, envHash)).toBe(envHash);
  });

  it("refuses the 21st try from one address", async () => {
    await signInAs(null);
    for (let i = 0; i < 20; i++) expect((await run(form(ADMIN_PASSWORD, NEXT, "mismatch-xxxxx"))).state?.error).toBe(MISMATCH_MESSAGE);
    expect(await run(form(ADMIN_PASSWORD, NEXT))).toEqual({ state: { error: TOO_MANY_TRIES } });
  });
});
