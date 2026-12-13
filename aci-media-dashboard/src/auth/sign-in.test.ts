import { beforeAll, describe, expect, it, vi } from "vitest";
import { adminSession } from "@/store/schema";
import { createTestStore } from "@/store/test-store";
import { changeOwnPassword, createStaff, setStaffActive } from "@/store/staff";
import { LOCK_MS, UNKNOWN_STAFF_KEY, getLockState, recordFailure, staffLockKey } from "./lockout";
import { getSession, isValidSession } from "./session";
import { attemptSignIn } from "./sign-in";

// Lets a test run code in the middle of a sign-in, between the try being counted and the password check ending,
// and see which stored hash the password was checked against.
const h = vi.hoisted(() => ({
  duringCheck: undefined as undefined | (() => Promise<void>),
  checked: undefined as undefined | string[],
}));
vi.mock("./password", async (orig) => {
  const real = await orig<typeof import("./password")>();
  return {
    ...real,
    verifyPassword: async (...args: Parameters<typeof real.verifyPassword>) => {
      h.checked?.push(args[1]);
      await h.duringCheck?.();
      return real.verifyPassword(...args);
    },
  };
});
const { hashPassword, isBcryptHash } = await import("./password");

const t0 = new Date("2026-11-15T10:00:00Z");
let admin: { user: string; passwordHash: string };
beforeAll(async () => {
  admin = { user: "admin", passwordHash: await hashPassword("correct horse battery") };
});
const good = { user: "admin", password: "correct horse battery" };
const bad = { user: "admin", password: "wrong password here" };

describe("attemptSignIn", () => {
  it("signs in with the right user and password", async () => {
    const store = await createTestStore();
    const r = await attemptSignIn(store, admin, good, t0);
    expect(r.ok).toBe(true);
    if (r.ok) expect(await isValidSession(store, r.token, t0)).toBe(true);
  });

  it("says how many tries are left after a wrong password", async () => {
    const r = await attemptSignIn(await createTestStore(), admin, bad, t0);
    expect(r).toEqual({ ok: false, error: "Wrong user name or password. 4 tries left." });
  });

  it("treats a name that is not the admin as a staff ID: an unknown one counts against the shared unknown count", async () => {
    const store = await createTestStore();
    const r = await attemptSignIn(store, admin, { ...good, user: "root" }, t0);
    expect(r).toEqual({ ok: false, error: "Wrong staff ID or password. 4 tries left." });
    expect((await getLockState(store, t0, UNKNOWN_STAFF_KEY)).triesLeft).toBe(4);
    expect((await getLockState(store, t0)).triesLeft).toBe(5);
  });

  it("locks on the 5th wrong try and refuses even the right password during the lock", async () => {
    const store = await createTestStore();
    for (let i = 0; i < 4; i++) await attemptSignIn(store, admin, bad, t0);
    const fifth = await attemptSignIn(store, admin, bad, t0);
    expect(fifth.ok).toBe(false);
    if (!fifth.ok) expect(fifth.error).toMatch(/^Too many wrong tries\. Sign-in is locked until 16:10/);
    const during = await attemptSignIn(store, admin, good, new Date(t0.getTime() + 60_000));
    expect(during.ok).toBe(false);
  });

  it("lets the right password in once the lock is over", async () => {
    const store = await createTestStore();
    for (let i = 0; i < 5; i++) await attemptSignIn(store, admin, bad, t0);
    expect((await attemptSignIn(store, admin, good, new Date(t0.getTime() + LOCK_MS))).ok).toBe(true);
  });

  it("refuses the right password when a parallel request has locked sign-in", async () => {
    const store = await createTestStore();
    for (let i = 0; i < 5; i++) await recordFailure(store, t0);
    const r = await attemptSignIn(store, admin, good, new Date(t0.getTime() + 1000));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(/^Too many wrong tries\. Sign-in is locked until/);
  });

  it("refuses the right password when a request running at the same time locks sign-in mid-check", async () => {
    const store = await createTestStore();
    for (let i = 0; i < 4; i++) await recordFailure(store, t0);
    h.duringCheck = async () => {
      h.duringCheck = undefined;
      await recordFailure(store, t0); // a parallel request's wrong try pushes the count past the limit
    };
    const r = await attemptSignIn(store, admin, good, t0);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(/^Too many wrong tries\. Sign-in is locked until/);
    expect(await store.select().from(adminSession)).toHaveLength(0);
  });
});

describe("attemptSignIn for people", () => {
  const PW = "first-password-123";
  const PW2 = "second-password-456";
  const person = { name: "Rahim Uddin", role: "viewer" as const, sections: ["home" as const], businesses: null };

  async function storeWithRahim() {
    const store = await createTestStore();
    await createStaff(store, { ...person, id: "rahim", password: PW }, admin.user);
    return store;
  }

  it("signs a person in with their staff ID, in any case, and says they must change the password", async () => {
    const store = await storeWithRahim();
    const r = await attemptSignIn(store, admin, { user: "  Rahim ", password: PW }, t0);
    expect(r).toMatchObject({ ok: true, staffId: "RAHIM", mustChange: true });
    if (!r.ok) return;
    expect(await getSession(store, r.token, t0)).toEqual({ staffId: "RAHIM" });
    expect(await isValidSession(store, r.token, t0)).toBe(false); // a person's session never counts as the admin
  });

  it("says mustChange false once the person has set their own password", async () => {
    const store = await storeWithRahim();
    await changeOwnPassword(store, "RAHIM", PW, PW2);
    expect(await attemptSignIn(store, admin, { user: "RAHIM", password: PW2 }, t0)).toMatchObject({
      ok: true,
      staffId: "RAHIM",
      mustChange: false,
    });
  });

  it("the admin signs in with staffId null and mustChange false", async () => {
    expect(await attemptSignIn(await createTestStore(), admin, good, t0)).toMatchObject({
      ok: true,
      staffId: null,
      mustChange: false,
    });
  });

  it("a wrong password counts against that person only", async () => {
    const store = await storeWithRahim();
    const r = await attemptSignIn(store, admin, { user: "RAHIM", password: PW2 }, t0);
    expect(r).toEqual({ ok: false, error: "Wrong staff ID or password. 4 tries left." });
    expect((await getLockState(store, t0, staffLockKey("RAHIM"))).triesLeft).toBe(4);
    expect((await getLockState(store, t0)).triesLeft).toBe(5);
    expect((await getLockState(store, t0, UNKNOWN_STAFF_KEY)).triesLeft).toBe(5);
  });

  it("locks a person after 5 wrong tries, while the admin and other people can still sign in", async () => {
    const store = await storeWithRahim();
    await createStaff(store, { ...person, name: "Karim", id: "KARIM", password: PW }, admin.user);
    for (let i = 0; i < 4; i++) await attemptSignIn(store, admin, { user: "RAHIM", password: PW2 }, t0);
    const fifth = await attemptSignIn(store, admin, { user: "RAHIM", password: PW2 }, t0);
    expect(fifth.ok).toBe(false);
    if (!fifth.ok) expect(fifth.error).toMatch(/^Too many wrong tries\. Sign-in is locked until/);
    const during = await attemptSignIn(store, admin, { user: "RAHIM", password: PW }, t0);
    expect(during.ok).toBe(false);
    if (!during.ok) expect(during.error).toMatch(/^Too many wrong tries/);
    expect((await attemptSignIn(store, admin, good, t0)).ok).toBe(true);
    expect((await attemptSignIn(store, admin, { user: "KARIM", password: PW }, t0)).ok).toBe(true);
    expect((await attemptSignIn(store, admin, { user: "RAHIM", password: PW }, new Date(t0.getTime() + LOCK_MS))).ok).toBe(true);
  });

  it("a locked admin does not lock a person", async () => {
    const store = await storeWithRahim();
    for (let i = 0; i < 5; i++) await attemptSignIn(store, admin, bad, t0);
    expect((await attemptSignIn(store, admin, good, t0)).ok).toBe(false);
    expect((await attemptSignIn(store, admin, { user: "RAHIM", password: PW }, t0)).ok).toBe(true);
  });

  it("an unknown ID still runs a real password check against a dummy hash", async () => {
    const store = await createTestStore();
    h.checked = [];
    const r = await attemptSignIn(store, admin, { user: "NOBODY", password: PW }, t0);
    expect(r).toEqual({ ok: false, error: "Wrong staff ID or password. 4 tries left." });
    expect(h.checked).toHaveLength(1);
    expect(isBcryptHash(h.checked[0])).toBe(true);
    expect((await getLockState(store, t0, UNKNOWN_STAFF_KEY)).triesLeft).toBe(4);
    h.checked = undefined;
  });

  it("a typed ID that is not a valid staff ID counts against the unknown count", async () => {
    const store = await createTestStore();
    const r = await attemptSignIn(store, admin, { user: "a b", password: PW }, t0);
    expect(r).toEqual({ ok: false, error: "Wrong staff ID or password. 4 tries left." });
    expect((await getLockState(store, t0, UNKNOWN_STAFF_KEY)).triesLeft).toBe(4);
  });

  it("a switched-off person with the right password gets the same message as a wrong password", async () => {
    const store = await storeWithRahim();
    await setStaffActive(store, "RAHIM", false);
    const off = await attemptSignIn(store, admin, { user: "RAHIM", password: PW }, t0);
    expect(off).toEqual({ ok: false, error: "Wrong staff ID or password. 4 tries left." });
    expect(await store.select().from(adminSession)).toHaveLength(0);
    // Positive control: switched back on, the same password works.
    await setStaffActive(store, "RAHIM", true);
    expect((await attemptSignIn(store, admin, { user: "RAHIM", password: PW }, t0)).ok).toBe(true);
  });

  it("a person switched off during the password check gets no session", async () => {
    const store = await storeWithRahim();
    h.duringCheck = async () => {
      h.duringCheck = undefined;
      await setStaffActive(store, "RAHIM", false);
    };
    const r = await attemptSignIn(store, admin, { user: "RAHIM", password: PW }, t0);
    expect(r).toEqual({ ok: false, error: "Wrong staff ID or password. 4 tries left." });
    expect(await store.select().from(adminSession)).toHaveLength(0);
  });
});
