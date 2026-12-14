import { beforeEach, describe, expect, it, vi } from "vitest";
import { createTestStore } from "@/store/test-store";
import { setting } from "@/store/schema";
import { eq } from "drizzle-orm";

vi.mock("./password", async (orig) => {
  const real = await orig<typeof import("./password")>();
  return { ...real, verifyPassword: vi.fn((plain: string, stored: string) => real.verifyPassword(plain, stored)) };
});

import { hashPassword, verifyPassword } from "./password";
import {
  ADMIN_PASSWORD_KEY,
  checkRecoveryCode,
  getAdminPasswordHash,
  getRecoveryStatus,
  makeRecoveryCode,
  setAdminPassword,
} from "./admin-credentials";
import { isWellFormedCode } from "./recovery-code";

const now = new Date("2026-12-14T10:00:00Z");
const ENV = "bcrypt:env-hash-placeholder";

beforeEach(() => {
  vi.mocked(verifyPassword).mockClear();
});

describe("admin password in the store", () => {
  it("falls back to the env hash on a fresh store", async () => {
    expect(await getAdminPasswordHash(await createTestStore(), ENV)).toBe(ENV);
  });

  it("returns the stored hash once set", async () => {
    const store = await createTestStore();
    const h = await hashPassword("a-long-enough-pass");
    await setAdminPassword(store, h, now);
    expect(await getAdminPasswordHash(store, ENV)).toBe(h);
  });

  it("ignores a stored value that is not a bcrypt hash", async () => {
    const store = await createTestStore();
    await store.insert(setting).values({ key: ADMIN_PASSWORD_KEY, value: "plain-text", updatedAt: now });
    expect(await getAdminPasswordHash(store, ENV)).toBe(ENV);
  });

  it("works inside a transaction", async () => {
    const store = await createTestStore();
    const h = await hashPassword("a-long-enough-pass");
    await store.transaction(async (tx) => {
      await setAdminPassword(tx, h, now);
      expect(await getAdminPasswordHash(tx, ENV)).toBe(h);
    });
    expect(await getAdminPasswordHash(store, ENV)).toBe(h);
  });
});

describe("recovery code", () => {
  it("has no status before a code is made", async () => {
    expect(await getRecoveryStatus(await createTestStore())).toBeNull();
  });

  it("makes a well-formed code, stores only its hash and the time", async () => {
    const store = await createTestStore();
    const code = await makeRecoveryCode(store, now);
    expect(isWellFormedCode(code)).toBe(true);
    expect(code).toBe(code.toUpperCase());
    const row = await store.query.setting.findFirst({ where: eq(setting.key, "admin.recoveryHash") });
    expect(row?.value).not.toBe(code);
    expect(String(row?.value)).toMatch(/^bcrypt:/);
    expect((await getRecoveryStatus(store))?.madeAt).toEqual(now);
  });

  it("a second code kills the first", async () => {
    const store = await createTestStore();
    const first = await makeRecoveryCode(store, now);
    const second = await makeRecoveryCode(store, now);
    expect((await checkRecoveryCode(store, first)).ok).toBe(false);
    const ok = await checkRecoveryCode(store, second);
    expect(ok.ok).toBe(true);
    expect(ok.hash).toMatch(/^bcrypt:/);
  });

  it("accepts dashes and lower case, rejects a wrong code", async () => {
    const store = await createTestStore();
    const code = await makeRecoveryCode(store, now);
    const typed = (code.match(/.{4}/g) as string[]).join("-").toLowerCase();
    expect((await checkRecoveryCode(store, typed)).ok).toBe(true);
    const wrong = code[0] === "2" ? "3" + code.slice(1) : "2" + code.slice(1);
    expect(await checkRecoveryCode(store, wrong)).toEqual({ ok: false, hash: null });
  });

  it("still does one compare when no code exists", async () => {
    const store = await createTestStore();
    expect(await checkRecoveryCode(store, "P3VW-8KTN-2HQD-MX6R")).toEqual({ ok: false, hash: null });
    expect(verifyPassword).toHaveBeenCalledTimes(1);
  });

  it("still does one compare for a malformed input", async () => {
    const store = await createTestStore();
    await makeRecoveryCode(store, now);
    vi.mocked(verifyPassword).mockClear();
    expect(await checkRecoveryCode(store, "short")).toEqual({ ok: false, hash: null });
    expect(verifyPassword).toHaveBeenCalledTimes(1);
  });
});
