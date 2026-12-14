import { beforeAll, describe, expect, it, vi } from "vitest";
import { createTestStore } from "@/store/test-store";
import bcrypt from "bcryptjs";
import { adminSession, loginLock } from "@/store/schema";
import { changeOwnPassword, createStaff, setStaffActive, setStaffPassword } from "@/store/staff";
import { LOCK_MS, UNKNOWN_STAFF_KEY, getLockState, recordFailure, staffLockKey } from "./lockout";
import { getSession, isValidSession } from "./session";
import { DUMMY_HASH, attemptSignIn } from "./sign-in";
import { setAdminPassword } from "./admin-credentials";

// Lets a test run code in the middle of a sign-in, between the try being counted and the password check ending,
// and see which stored hash the password was checked against.
const h = vi.hoisted(() => ({
  duringCheck: undefined as undefined | (() => Promise<void>),
  checked: undefined as undefined | string[],
  sessionsMade: 0,
}));
vi.mock("./session", async (orig) => {
  const real = await orig<typeof import("./session")>();
  return {
    ...real,
    createSession: async (...args: Parameters<typeof real.createSession>) => {
      h.sessionsMade++;
      return real.createSession(...args);
    },
  };
});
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
const { BCRYPT_COST, hashPassword, isBcryptHash } = await import("./password");

const t0 = new Date("2026-11-15T10:00:00Z");
let admin: { user: string; passwordHash: string };
beforeAll(async () => {
  admin = { user: "admin", passwordHash: await hashPassword("correct horse battery") };
});
const good = { user: "admin", password: "correct horse battery" };
const bad = { user: "admin", password: "wrong password here" };
const WRONG = { ok: false, error: "Wrong staff ID or password." };

describe("admin sign-in uses the stored hash", () => {
  it("refuses the env password once a stored one is set, and accepts the stored one", async () => {
    const store = await createTestStore();
    expect((await attemptSignIn(store, admin, good, t0)).ok).toBe(true);
    await setAdminPassword(store, await hashPassword("stored password 123"), t0);
    expect(await attemptSignIn(store, admin, good, t0)).toEqual(WRONG);
    expect((await attemptSignIn(store, admin, { user: "admin", password: "stored password 123" }, t0)).ok).toBe(true);
  });
});

describe("attemptSignIn", () => {
  it("signs in with the right user and password", async () => {
    const store = await createTestStore();
    const r = await attemptSignIn(store, admin, good, t0);
    expect(r.ok).toBe(true);
    if (r.ok) expect(await isValidSession(store, r.token, t0)).toBe(true);
  });

  it("a wrong admin password gets the one failure message, with no tries count", async () => {
    const store = await createTestStore();
    const r = await attemptSignIn(store, admin, bad, t0);
    expect(r).toEqual(WRONG);
    expect((await getLockState(store, t0)).triesLeft).toBe(4);
  });

  it("treats a name that is not the admin as a staff ID: an unknown one counts against its own ID", async () => {
    const store = await createTestStore();
    const r = await attemptSignIn(store, admin, { ...good, user: "root" }, t0);
    expect(r).toEqual(WRONG);
    expect((await getLockState(store, t0, staffLockKey("ROOT"))).triesLeft).toBe(4);
    expect((await getLockState(store, t0, UNKNOWN_STAFF_KEY)).triesLeft).toBe(5);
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
    expect(r).toEqual({ ok: false, error: "Wrong staff ID or password." });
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
    expect(r).toEqual({ ok: false, error: "Wrong staff ID or password." });
    expect(h.checked).toHaveLength(1);
    expect(isBcryptHash(h.checked[0])).toBe(true);
    expect((await getLockState(store, t0, staffLockKey("NOBODY"))).triesLeft).toBe(4);
    expect((await getLockState(store, t0, UNKNOWN_STAFF_KEY)).triesLeft).toBe(5);
    h.checked = undefined;
  });

  it("a typed ID that is not a valid staff ID counts against the unknown count", async () => {
    const store = await createTestStore();
    const r = await attemptSignIn(store, admin, { user: "a b", password: PW }, t0);
    expect(r).toEqual({ ok: false, error: "Wrong staff ID or password." });
    expect((await getLockState(store, t0, UNKNOWN_STAFF_KEY)).triesLeft).toBe(4);
  });

  it("a switched-off person with the right password gets the same message as a wrong password", async () => {
    const store = await storeWithRahim();
    await setStaffActive(store, "RAHIM", false);
    const off = await attemptSignIn(store, admin, { user: "RAHIM", password: PW }, t0);
    expect(off).toEqual({ ok: false, error: "Wrong staff ID or password." });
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
    expect(r).toEqual({ ok: false, error: "Wrong staff ID or password." });
    expect(await store.select().from(adminSession)).toHaveLength(0);
  });

  it("every wrong try gets one message: admin wrong name, admin wrong password, unknown ID, wrong password, switched off", async () => {
    const store = await storeWithRahim();
    await createStaff(store, { ...person, name: "Karim", id: "KARIM", password: PW }, admin.user);
    await setStaffActive(store, "KARIM", false);
    const tries = [
      { user: "admln", password: admin.user },
      bad,
      { user: "NOBODY", password: PW },
      { user: "RAHIM", password: PW2 },
      { user: "KARIM", password: PW },
      { user: "a b", password: PW },
    ];
    for (const t of tries) expect(await attemptSignIn(store, admin, t, t0)).toEqual(WRONG);
  });

  it("the lock is the same for a known and an unknown ID, and locking junk IDs never changes a real ID's reply", async () => {
    const store = await storeWithRahim();
    const replies = async (user: string) => {
      const out = [];
      for (let i = 0; i < 6; i++) out.push(await attemptSignIn(store, admin, { user, password: PW2 }, t0));
      return out;
    };
    const known = await replies("RAHIM");
    const unknown = await replies("GHOST");
    expect(unknown).toEqual(known);
    expect(known.slice(0, 4)).toEqual(Array(4).fill(WRONG));
    for (const r of known.slice(4)) expect(r.ok === false && r.error).toMatch(/^Too many wrong tries\. Sign-in is locked until/);

    // An attacker locks many junk IDs: a fresh real ID and a fresh unknown ID still get the plain wrong-try reply.
    const fresh = await createTestStore();
    await createStaff(fresh, { ...person, id: "rahim", password: PW }, admin.user);
    for (const junk of ["JUNK1", "JUNK2", "JUNK3"]) {
      for (let i = 0; i < 5; i++) await attemptSignIn(fresh, admin, { user: junk, password: PW2 }, t0);
    }
    expect(await attemptSignIn(fresh, admin, { user: "RAHIM", password: PW2 }, t0)).toEqual(WRONG);
    expect(await attemptSignIn(fresh, admin, { user: "JUNK4", password: PW2 }, t0)).toEqual(WRONG);
    expect((await attemptSignIn(fresh, admin, { user: "RAHIM", password: PW }, t0)).ok).toBe(true);
    // And a locked real ID leaves unknown IDs untouched.
    for (let i = 0; i < 5; i++) await attemptSignIn(fresh, admin, { user: "RAHIM", password: PW2 }, t0);
    expect(await attemptSignIn(fresh, admin, { user: "JUNK5", password: PW2 }, t0)).toEqual(WRONG);
    const keys = (await fresh.select({ key: loginLock.key }).from(loginLock)).map((r) => r.key).sort();
    expect(keys).toEqual(["staff:JUNK1", "staff:JUNK2", "staff:JUNK3", "staff:JUNK4", "staff:JUNK5", "staff:RAHIM"]);
  });

  it("refuses a person's right password when a parallel request locks their ID mid-check", async () => {
    const store = await storeWithRahim();
    const key = staffLockKey("RAHIM");
    for (let i = 0; i < 4; i++) await recordFailure(store, t0, key);
    h.duringCheck = async () => {
      h.duringCheck = undefined;
      await recordFailure(store, t0, key); // the 5th wrong try, from another request, locks the ID
    };
    const r = await attemptSignIn(store, admin, { user: "RAHIM", password: PW }, t0);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(/^Too many wrong tries\. Sign-in is locked until/);
    expect(await store.select().from(adminSession)).toHaveLength(0);
  });

  it("a switched-off person never gets a session row, not even for a moment", async () => {
    const store = await storeWithRahim();
    await setStaffActive(store, "RAHIM", false);
    const before = h.sessionsMade;
    expect(await attemptSignIn(store, admin, { user: "RAHIM", password: PW }, t0)).toEqual(WRONG);
    expect(h.sessionsMade).toBe(before);
    // Positive control: switched on, the same sign-in does make a session.
    await setStaffActive(store, "RAHIM", true);
    expect((await attemptSignIn(store, admin, { user: "RAHIM", password: PW }, t0)).ok).toBe(true);
    expect(h.sessionsMade).toBe(before + 1);
  });

  it("a password changed during the check refuses the old password and leaves no session", async () => {
    const store = await storeWithRahim();
    h.duringCheck = async () => {
      h.duringCheck = undefined;
      await setStaffPassword(store, "RAHIM", PW2); // the admin gives a new password while the old one is checked
    };
    expect(await attemptSignIn(store, admin, { user: "RAHIM", password: PW }, t0)).toEqual(WRONG);
    expect(await store.select().from(adminSession)).toHaveLength(0);
    // Positive control: the new password works.
    expect((await attemptSignIn(store, admin, { user: "RAHIM", password: PW2 }, t0)).ok).toBe(true);
  });

  it("the dummy hash for unknown IDs costs the same bcrypt rounds as a real one", () => {
    expect(isBcryptHash(DUMMY_HASH)).toBe(true);
    const raw = Buffer.from(DUMMY_HASH.slice("bcrypt:".length), "base64url").toString("utf8");
    expect(bcrypt.getRounds(raw)).toBe(BCRYPT_COST);
  });
});
