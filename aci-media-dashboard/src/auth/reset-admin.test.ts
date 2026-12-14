import { beforeAll, describe, expect, it, vi } from "vitest";
import { createTestStore } from "@/store/test-store";
import { WRONG_CURRENT_PASSWORD, createStaff } from "@/store/staff";
import type { Store } from "@/store/client";
import { MISMATCH_MESSAGE } from "@/app/change-password/messages";
import { ADMIN_LOCK_KEY, MAX_TRIES, RECOVERY_LOCK_KEY, beginAttempt, failAttempt, getLockState, recordFailure } from "./lockout";
import { createSession, getSession, isValidSession } from "./session";
import { attemptSignIn } from "./sign-in";

const h = vi.hoisted(() => ({
  verifyCalls: 0,
  hashCalls: 0,
  afterVerify: undefined as undefined | (() => Promise<void>),
  afterCheck: undefined as undefined | (() => Promise<void>),
}));
vi.mock("./password", async (orig) => {
  const real = await orig<typeof import("./password")>();
  return {
    ...real,
    verifyPassword: async (...args: Parameters<typeof real.verifyPassword>) => {
      h.verifyCalls++;
      const ok = await real.verifyPassword(...args);
      await h.afterVerify?.();
      return ok;
    },
    hashPassword: async (...args: Parameters<typeof real.hashPassword>) => {
      h.hashCalls++;
      return real.hashPassword(...args);
    },
  };
});
vi.mock("./admin-credentials", async (orig) => {
  const real = await orig<typeof import("./admin-credentials")>();
  return {
    ...real,
    checkRecoveryCode: async (...args: Parameters<typeof real.checkRecoveryCode>) => {
      const r = await real.checkRecoveryCode(...args);
      await h.afterCheck?.();
      return r;
    },
  };
});
const { hashPassword } = await import("./password");
const { makeRecoveryCode, getAdminPasswordHash, checkRecoveryCode } = await import("./admin-credentials");
const { RESET_WRONG_MESSAGE, attemptAdminReset, changeAdminPassword, makeCodeWithPassword, resetLockedMessage, serverResetAdmin } = await import(
  "./reset-admin"
);

vi.setConfig({ testTimeout: 30000 });

const t0 = new Date("2026-12-14T10:00:00Z");
const OLD = "old password twelve";
const NEW = "brand new password";
let admin: { user: string; passwordHash: string };
beforeAll(async () => {
  admin = { user: "admin", passwordHash: await hashPassword(OLD) };
});
const input = (code: string, over: Partial<{ user: string; next: string; repeat: string }> = {}) => ({
  user: "admin",
  code,
  next: NEW,
  repeat: NEW,
  ...over,
});

const addStaff = (store: Store) =>
  createStaff(
    store,
    { name: "Staff One", role: "viewer", sections: ["home"], businesses: null, id: "S1", password: "staff password 123" },
    "admin",
  );

async function setup() {
  const store = await createTestStore();
  const code = await makeRecoveryCode(store, t0);
  return { store, code };
}

describe("sign-in reads the stored hash", () => {
  it("refuses the old env password after the stored one is set", async () => {
    const { store, code } = await setup();
    const r = await attemptAdminReset(store, admin, input(code), t0);
    expect(r.ok).toBe(true);
    const stored = { user: "admin", passwordHash: await getAdminPasswordHash(store, admin.passwordHash) };
    expect((await attemptSignIn(store, stored, { user: "admin", password: OLD }, t0)).ok).toBe(false);
    expect((await attemptSignIn(store, stored, { user: "admin", password: NEW }, t0)).ok).toBe(true);
  });
});

describe("attemptAdminReset", () => {
  it("resets: new code, old password refused, new works, old code refused, sessions handled, admin lock lifted", async () => {
    const { store, code } = await setup();
    await addStaff(store);
    const adminOld = await createSession(store, t0);
    const staff = await createSession(store, t0, "S1");
    for (let i = 0; i < 3; i++) await recordFailure(store, t0, ADMIN_LOCK_KEY);
    for (let i = 0; i < 2; i++) await recordFailure(store, t0, RECOVERY_LOCK_KEY);

    const r = await attemptAdminReset(store, admin, input(code), t0);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.code).toMatch(/^[23456789A-HJKMNP-Z]{16}$/);
    expect(r.code).not.toBe(code);
    expect(await isValidSession(store, r.token, t0)).toBe(true);
    expect(await isValidSession(store, adminOld.token, t0)).toBe(false);
    expect((await getSession(store, staff.token, t0))?.staffId).toBe("S1");
    expect((await getLockState(store, t0, ADMIN_LOCK_KEY)).triesLeft).toBe(MAX_TRIES);
    expect((await getLockState(store, t0, RECOVERY_LOCK_KEY)).triesLeft).toBe(MAX_TRIES);

    const live = { user: "admin", passwordHash: await getAdminPasswordHash(store, admin.passwordHash) };
    expect((await attemptSignIn(store, live, { user: "admin", password: OLD }, t0)).ok).toBe(false);
    expect((await attemptSignIn(store, live, { user: "admin", password: NEW }, t0)).ok).toBe(true);
    // old code refused
    const again = await attemptAdminReset(store, admin, input(code), t0);
    expect(again).toEqual({ ok: false, error: RESET_WRONG_MESSAGE, invalid: "code" });
    // new code works
    expect((await attemptAdminReset(store, admin, input(r.code), t0)).ok).toBe(true);
  });

  it("accepts the code typed with dashes and lower case", async () => {
    const { store, code } = await setup();
    const typed = code.toLowerCase().replace(/(.{4})/g, "$1-").slice(0, -1);
    expect((await attemptAdminReset(store, admin, input(typed), t0)).ok).toBe(true);
  });

  it("wrong user gives the vague error and the password stays", async () => {
    const { store, code } = await setup();
    const r = await attemptAdminReset(store, admin, input(code, { user: "someone" }), t0);
    expect(r).toEqual({ ok: false, error: RESET_WRONG_MESSAGE, invalid: "code" });
    expect(await getAdminPasswordHash(store, admin.passwordHash)).toBe(admin.passwordHash);
    // positive control: right user works with the same code
    expect((await attemptAdminReset(store, admin, input(code), t0)).ok).toBe(true);
  });

  it("no code saved gives the vague error and still runs a compare", async () => {
    const store = await createTestStore();
    h.verifyCalls = 0;
    const r = await attemptAdminReset(store, admin, input("ABCD-EFGH-JKMN-PQRS"), t0);
    expect(r).toEqual({ ok: false, error: RESET_WRONG_MESSAGE, invalid: "code" });
    expect(h.verifyCalls).toBe(1);
  });

  it("5 wrong tries lock; the 6th says locked even with the right code", async () => {
    const { store, code } = await setup();
    for (let i = 0; i < MAX_TRIES - 1; i++) {
      const r = await attemptAdminReset(store, admin, input("AAAA-AAAA-AAAA-AAAA"), t0);
      expect(r).toEqual({ ok: false, error: RESET_WRONG_MESSAGE, invalid: "code" });
    }
    const fifth = await attemptAdminReset(store, admin, input("AAAA-AAAA-AAAA-AAAA"), t0);
    expect(fifth.ok).toBe(false);
    const locked = resetLockedMessage(new Date(t0.getTime() + 10 * 60 * 1000));
    expect(!fifth.ok && fifth.error).toBe(locked);
    expect(locked).toMatch(/^Too many wrong tries\. Password reset is locked until \d\d:\d\d \(Dhaka time\)\.$/);
    const sixth = await attemptAdminReset(store, admin, input(code), t0);
    expect(sixth).toEqual({ ok: false, error: locked });
    // control: after the lock ends the right code works
    const later = new Date(t0.getTime() + 11 * 60 * 1000);
    expect((await attemptAdminReset(store, admin, input(code), later)).ok).toBe(true);
  });

  it("the reset lock does not lock sign-in, and sign-in lock does not lock reset", async () => {
    const { store } = await setup();
    for (let i = 0; i < MAX_TRIES; i++) await recordFailure(store, t0, RECOVERY_LOCK_KEY);
    expect((await getLockState(store, t0, RECOVERY_LOCK_KEY)).locked).toBe(true);
    expect((await getLockState(store, t0, ADMIN_LOCK_KEY)).locked).toBe(false);
    expect((await getLockState(store, t0, ADMIN_LOCK_KEY)).triesLeft).toBe(MAX_TRIES);
    expect((await attemptSignIn(store, admin, { user: "admin", password: OLD }, t0)).ok).toBe(true);

    const s2 = await createTestStore();
    const c2 = await makeRecoveryCode(s2, t0);
    for (let i = 0; i < MAX_TRIES; i++) await recordFailure(s2, t0, ADMIN_LOCK_KEY);
    expect((await getLockState(s2, t0, RECOVERY_LOCK_KEY)).locked).toBe(false);
    expect((await attemptAdminReset(s2, admin, input(c2), t0)).ok).toBe(true);
  });

  it("mismatch and short passwords do not count a try", async () => {
    const { store, code } = await setup();
    h.hashCalls = 0;
    const m = await attemptAdminReset(store, admin, input(code, { repeat: "something else here" }), t0);
    expect(m).toEqual({ ok: false, error: MISMATCH_MESSAGE, invalid: "new" });
    const s = await attemptAdminReset(store, admin, input(code, { next: "short", repeat: "short" }), t0);
    expect(s.ok).toBe(false);
    expect(!s.ok && s.invalid).toBe("new");
    expect(!s.ok && s.error).toBe("Use a password of at least 12 characters.");
    expect((await getLockState(store, t0, RECOVERY_LOCK_KEY)).triesLeft).toBe(MAX_TRIES);
    expect(await getAdminPasswordHash(store, admin.passwordHash)).toBe(admin.passwordHash);
    expect(h.hashCalls).toBe(0);
  });

  it("a wrong code never reaches the password hash", async () => {
    const { store } = await setup();
    h.hashCalls = 0;
    await attemptAdminReset(store, admin, input("AAAA-AAAA-AAAA-AAAA"), t0);
    expect(h.hashCalls).toBe(0);
  });

  it("a 73-byte password is refused with the byte message", async () => {
    const { store, code } = await setup();
    const long = "x".repeat(73);
    const r = await attemptAdminReset(store, admin, input(code, { next: long, repeat: long }), t0);
    expect(r).toEqual({ ok: false, error: "Use a password of at most 72 bytes.", invalid: "new" });
  });

  // The single-connection test store serialises these calls, so this only checks the outcome. The
  // "code replaced between the check and the write" test below is the one that proves the one-use guard.
  it("two parallel resets with the same right code: exactly one succeeds", async () => {
    const { store, code } = await setup();
    // allSettled: the in-memory test store has one connection, so the loser may be refused by the driver instead.
    const both = await Promise.allSettled([
      attemptAdminReset(store, admin, input(code), t0),
      attemptAdminReset(store, admin, input(code, { next: "another password!", repeat: "another password!" }), t0),
    ]);
    const wins = both.filter((r) => r.status === "fulfilled" && r.value.ok);
    expect(wins).toHaveLength(1);
  });

  it("one-use guard: a code replaced between the check and the write is refused", async () => {
    const { store, code } = await setup();
    h.afterCheck = async () => {
      h.afterCheck = undefined;
      await makeRecoveryCode(store, t0);
    };
    const r = await attemptAdminReset(store, admin, input(code), t0);
    h.afterCheck = undefined;
    expect(r).toEqual({ ok: false, error: RESET_WRONG_MESSAGE, invalid: "code" });
    expect(await getAdminPasswordHash(store, admin.passwordHash)).toBe(admin.passwordHash);
    expect((await checkRecoveryCode(store, code)).ok).toBe(false);
  });
});

describe("lock set during the check", () => {
  it("a right code is refused when a parallel request locked the reset meanwhile", async () => {
    const { store, code } = await setup();
    h.afterCheck = async () => {
      h.afterCheck = undefined;
      for (let i = 0; i < MAX_TRIES; i++) await recordFailure(store, t0, RECOVERY_LOCK_KEY);
    };
    const r = await attemptAdminReset(store, admin, input(code), t0);
    h.afterCheck = undefined;
    expect(r.ok).toBe(false);
    expect(!r.ok && r.error).toMatch(/^Too many wrong tries\. Password reset is locked until/);
    expect(await getAdminPasswordHash(store, admin.passwordHash)).toBe(admin.passwordHash);
  });
});

describe("changeAdminPassword", () => {
  const change = (over: Partial<{ current: string; next: string; repeat: string }> = {}) => ({
    current: OLD,
    next: NEW,
    repeat: NEW,
    ...over,
  });

  it("keeps the caller's session, ends other admin sessions, keeps staff sessions and the recovery code", async () => {
    const { store, code } = await setup();
    await addStaff(store);
    const keep = await createSession(store, t0);
    const other = await createSession(store, t0);
    const staff = await createSession(store, t0, "S1");
    const r = await changeAdminPassword(store, admin.passwordHash, change(), keep.token, t0);
    expect(r).toEqual({ ok: true });
    expect(await isValidSession(store, keep.token, t0)).toBe(true);
    expect(await isValidSession(store, other.token, t0)).toBe(false);
    expect((await getSession(store, staff.token, t0))?.staffId).toBe("S1");
    expect((await checkRecoveryCode(store, code)).ok).toBe(true);
    const live = { user: "admin", passwordHash: await getAdminPasswordHash(store, admin.passwordHash) };
    expect((await attemptSignIn(store, live, { user: "admin", password: NEW }, t0)).ok).toBe(true);
  });

  it("wrong current counts; 5 wrong lock, then the right one is refused", async () => {
    const { store } = await setup();
    const keep = await createSession(store, t0);
    const w = await changeAdminPassword(store, admin.passwordHash, change({ current: "not the password" }), keep.token, t0);
    expect(w).toEqual({ ok: false, error: WRONG_CURRENT_PASSWORD, invalid: "current" });
    for (let i = 0; i < MAX_TRIES - 1; i++) {
      await changeAdminPassword(store, admin.passwordHash, change({ current: "not the password" }), keep.token, t0);
    }
    const locked = await changeAdminPassword(store, admin.passwordHash, change(), keep.token, t0);
    expect(locked.ok).toBe(false);
    expect(!locked.ok && locked.error).toMatch(/^Too many wrong tries\. Try again after \d\d:\d\d \(Dhaka time\)\.$/);
    expect(await getAdminPasswordHash(store, admin.passwordHash)).toBe(admin.passwordHash);
  });

  it("a lock set after the check but before the write refuses the change", async () => {
    const { store } = await setup();
    const keep = await createSession(store, t0);
    h.afterVerify = async () => {
      h.afterVerify = undefined;
      for (let i = 0; i < MAX_TRIES; i++) await recordFailure(store, t0, ADMIN_LOCK_KEY);
    };
    const r = await changeAdminPassword(store, admin.passwordHash, change(), keep.token, t0);
    h.afterVerify = undefined;
    expect(r.ok).toBe(false);
    expect(!r.ok && r.error).toMatch(/^Too many wrong tries\. Try again after/);
    expect(await getAdminPasswordHash(store, admin.passwordHash)).toBe(admin.passwordHash);
  });

  it("mismatch and short do not count a try", async () => {
    const { store } = await setup();
    const keep = await createSession(store, t0);
    const m = await changeAdminPassword(store, admin.passwordHash, change({ repeat: "different one here" }), keep.token, t0);
    expect(m).toEqual({ ok: false, error: MISMATCH_MESSAGE, invalid: "new" });
    const s = await changeAdminPassword(store, admin.passwordHash, change({ next: "short", repeat: "short" }), keep.token, t0);
    expect(!s.ok && s.invalid).toBe("new");
    expect((await getLockState(store, t0, ADMIN_LOCK_KEY)).triesLeft).toBe(MAX_TRIES);
  });
});

describe("serverResetAdmin", () => {
  it("returns a working code, the new password works, sessions and locks are cleared", async () => {
    const store = await createTestStore();
    const adminSess = await createSession(store, t0);
    await addStaff(store);
    const staffSess = await createSession(store, t0, "S1");
    for (let i = 0; i < MAX_TRIES; i++) await recordFailure(store, t0, ADMIN_LOCK_KEY);
    const code = await serverResetAdmin(store, "server chosen password", t0);
    expect((await checkRecoveryCode(store, code)).ok).toBe(true);
    expect(await isValidSession(store, adminSess.token, t0)).toBe(false);
    expect((await getSession(store, staffSess.token, t0))?.staffId).toBe("S1");
    expect((await getLockState(store, t0, ADMIN_LOCK_KEY)).locked).toBe(false);
    const live = { user: "admin", passwordHash: await getAdminPasswordHash(store, admin.passwordHash) };
    expect((await attemptSignIn(store, live, { user: "admin", password: "server chosen password" }, t0)).ok).toBe(true);
  });

  it("lifts the recovery lock and its failure count", async () => {
    const store = await createTestStore();
    for (let i = 0; i < 2; i++) {
      const tk = await beginAttempt(store, t0, RECOVERY_LOCK_KEY);
      if (!tk.allowed) throw new Error("unexpected lock");
      await failAttempt(store, tk, t0, RECOVERY_LOCK_KEY);
    }
    expect((await getLockState(store, t0, RECOVERY_LOCK_KEY)).triesLeft).toBe(MAX_TRIES - 2);
    for (let i = 0; i < MAX_TRIES; i++) await recordFailure(store, t0, RECOVERY_LOCK_KEY);
    expect((await getLockState(store, t0, RECOVERY_LOCK_KEY)).locked).toBe(true);
    await serverResetAdmin(store, "server chosen password", t0);
    const after = await getLockState(store, t0, RECOVERY_LOCK_KEY);
    expect(after.locked).toBe(false);
    expect(after.triesLeft).toBe(MAX_TRIES);
  });

  it("throws for 11 characters", async () => {
    const store = await createTestStore();
    await expect(serverResetAdmin(store, "12345678901", t0)).rejects.toThrow("Use a password of at least 12 characters.");
  });
});

describe("makeCodeWithPassword", () => {
  it("the right password gives a working code and the old code dies", async () => {
    const { store, code: old } = await setup();
    const r = await makeCodeWithPassword(store, admin.passwordHash, OLD, t0);
    expect(r.ok).toBe(true);
    const fresh = r.ok ? r.code : "";
    expect(fresh).not.toBe(old);
    expect((await checkRecoveryCode(store, fresh)).ok).toBe(true);
    expect((await checkRecoveryCode(store, old)).ok).toBe(false);
  });

  it("a wrong password gives the plain error, leaves the code alone and counts on the admin lock", async () => {
    const { store, code: old } = await setup();
    const r = await makeCodeWithPassword(store, admin.passwordHash, "not the password", t0);
    expect(r).toEqual({ ok: false, error: WRONG_CURRENT_PASSWORD });
    expect((await checkRecoveryCode(store, old)).ok).toBe(true);
    expect((await getLockState(store, t0, ADMIN_LOCK_KEY)).triesLeft).toBe(MAX_TRIES - 1);
  });

  it("5 wrong tries lock; the right password is then refused and the code stays", async () => {
    const { store, code: old } = await setup();
    let last;
    for (let i = 0; i < MAX_TRIES; i++) last = await makeCodeWithPassword(store, admin.passwordHash, "not the password", t0);
    expect(!last!.ok && last!.error).toMatch(/^Too many wrong tries\. Try again after \d\d:\d\d \(Dhaka time\)\.$/);
    const r = await makeCodeWithPassword(store, admin.passwordHash, OLD, t0);
    expect(r.ok).toBe(false);
    expect(!r.ok && r.error).toMatch(/^Too many wrong tries\. Try again after/);
    expect((await checkRecoveryCode(store, old)).ok).toBe(true);
  });

  it("a lock set during the password check refuses a right password", async () => {
    const { store, code: old } = await setup();
    h.afterVerify = async () => {
      h.afterVerify = undefined;
      for (let i = 0; i < MAX_TRIES; i++) await recordFailure(store, t0, ADMIN_LOCK_KEY);
    };
    const r = await makeCodeWithPassword(store, admin.passwordHash, OLD, t0);
    h.afterVerify = undefined;
    expect(r.ok).toBe(false);
    expect(!r.ok && r.error).toMatch(/^Too many wrong tries\. Try again after/);
    expect((await checkRecoveryCode(store, old)).ok).toBe(true);
  });

  it("a right password clears earlier wrong tries", async () => {
    const { store } = await setup();
    await makeCodeWithPassword(store, admin.passwordHash, "not the password", t0);
    expect((await makeCodeWithPassword(store, admin.passwordHash, OLD, t0)).ok).toBe(true);
    expect((await getLockState(store, t0, ADMIN_LOCK_KEY)).triesLeft).toBe(MAX_TRIES);
  });

  it("uses the stored hash once one exists, not the env one", async () => {
    const { store } = await setup();
    await changeAdminPassword(store, admin.passwordHash, { current: OLD, next: NEW, repeat: NEW }, "x", t0);
    expect((await makeCodeWithPassword(store, admin.passwordHash, OLD, t0)).ok).toBe(false);
    expect((await makeCodeWithPassword(store, admin.passwordHash, NEW, t0)).ok).toBe(true);
  });
});

describe("the [admin] audit line", () => {
  async function logged(run: () => Promise<unknown>, secrets: () => string[]): Promise<string[]> {
    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    try {
      await run();
      const lines = info.mock.calls.map((c) => c.map(String).join(" "));
      for (const l of lines) for (const sec of secrets()) expect(l).not.toContain(sec);
      return lines;
    } finally {
      info.mockRestore();
    }
  }

  it("a reset with a code logs once, with no code, password or hash", async () => {
    const { store, code } = await setup();
    const lines = await logged(() => attemptAdminReset(store, admin, input(code), t0), () => [code, NEW, OLD, admin.passwordHash]);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatch(/^\[admin\] /);
  });

  it("a failed reset logs nothing", async () => {
    const { store } = await setup();
    expect(await logged(() => attemptAdminReset(store, admin, input("2222-2222-2222-2222"), t0), () => [])).toEqual([]);
  });

  it("a server reset logs once", async () => {
    const store = await createTestStore();
    let made = "";
    const lines = await logged(async () => { made = await serverResetAdmin(store, "server chosen password", t0); }, () => [made, "server chosen password"]);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatch(/^\[admin\] /);
    expect(lines[0]).not.toContain(made);
  });

  it("an admin password change logs once", async () => {
    const { store } = await setup();
    const keep = await createSession(store, t0);
    const lines = await logged(
      () => changeAdminPassword(store, admin.passwordHash, { current: OLD, next: NEW, repeat: NEW }, keep.token, t0),
      () => [NEW, OLD, admin.passwordHash],
    );
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatch(/^\[admin\] /);
  });

  it("a new code made with the password logs once, and a wrong password logs nothing", async () => {
    const { store, code: old } = await setup();
    expect(await logged(() => makeCodeWithPassword(store, admin.passwordHash, "not the password", t0), () => [])).toEqual([]);
    let fresh = "";
    const lines = await logged(async () => {
      const r = await makeCodeWithPassword(store, admin.passwordHash, OLD, t0);
      if (r.ok) fresh = r.code;
    }, () => [old, OLD, admin.passwordHash]);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatch(/^\[admin\] /);
    expect(lines[0]).not.toContain(fresh);
  });
});
