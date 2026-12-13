import { describe, expect, it } from "vitest";
import { ValidationError } from "@/server/errors";
import { createSession, getSession } from "@/auth/session";
import { verifyPassword } from "@/auth/password";
import { createTestStore } from "./test-store";
import { createBusiness } from "./catalog";
import { staff as staffTable } from "./schema";
import type { Store } from "./client";
import {
  changeOwnPassword,
  createStaff,
  getRequireSignIn,
  getStaff,
  getStaffHash,
  listStaff,
  normStaffId,
  setRequireSignIn,
  setStaffActive,
  setStaffPassword,
  updateStaff,
} from "./staff";

const ADMIN = "admin";
const PW = "first-password-123";
const PW2 = "second-password-456";
const base = { name: "Rahim Uddin", role: "editor" as const, sections: ["home" as const, "spend" as const], businesses: null };

async function storeWithBusiness(): Promise<{ store: Store; slug: string }> {
  const store = await createTestStore();
  const { slug } = await createBusiness(store, "Consumer Brands");
  return { store, slug };
}

async function expectValidation(p: Promise<unknown>, msg?: RegExp) {
  const err = await p.then(
    () => null,
    (e: unknown) => e,
  );
  expect(err).toBeInstanceOf(ValidationError);
  if (msg) expect((err as Error).message).toMatch(msg);
}

describe("normStaffId", () => {
  it("trims and upper-cases a good id", () => {
    expect(normStaffId("  ab-12.c_d ")).toBe("AB-12.C_D");
  });
  it.each(["", "a", "x".repeat(41), "has space", "bad/slash", "émile"])("refuses %j", (raw) => {
    expect(normStaffId(raw)).toBeNull();
  });
});

describe("createStaff", () => {
  it("creates a person, upper-cases the id and never returns the hash", async () => {
    const { store, slug } = await storeWithBusiness();
    const s = await createStaff(store, { ...base, id: " aci-101 ", password: PW, businesses: [slug] }, ADMIN);
    expect(s.id).toBe("ACI-101");
    expect(s).not.toHaveProperty("passwordHash");
    expect(s).toMatchObject({ name: "Rahim Uddin", role: "editor", active: true, mustChange: true, sections: ["home", "spend"], businesses: [slug] });
    const got = await getStaff(store, "aci-101");
    expect(got).toEqual(s);
    expect(got).not.toHaveProperty("passwordHash");
    const h = await getStaffHash(store, "ACI-101");
    expect(h?.active).toBe(true);
    expect(await verifyPassword(PW, h!.hash)).toBe(true);
    expect(await getStaff(store, "NOBODY")).toBeNull();
    expect(await getStaffHash(store, "NOBODY")).toBeNull();
  });

  it("refuses every bad input without hashing", async () => {
    const { store, slug } = await storeWithBusiness();
    await createStaff(store, { ...base, id: "ACI-1", password: PW }, ADMIN);
    const bad: Array<[Partial<Parameters<typeof createStaff>[1]>, RegExp?]> = [
      [{ id: "a" }],
      [{ id: "has space" }],
      [{ id: "aci-1" }, /already/i],
      [{ id: "Admin" }],
      [{ name: "   " }],
      [{ name: "n".repeat(81) }],
      [{ sections: ["home", "nope" as never] }],
      [{ businesses: ["no-such-business"] }],
      [{ businesses: [slug, "no-such-business"] }],
      [{ businesses: [] }],
      [{ role: "owner" as never }],
      [{ password: "short" }],
      [{ password: "p".repeat(73) }],
    ];
    for (const [patch, msg] of bad) {
      await expectValidation(createStaff(store, { ...base, id: "ACI-2", password: PW, ...patch }, ADMIN), msg);
    }
    expect((await listStaff(store)).map((s) => s.id)).toEqual(["ACI-1"]);
  });

  it("the database refuses a bad id or role even past the checks", async () => {
    const store = await createTestStore();
    const row = { name: "X", passwordHash: "h", role: "viewer" as const, sections: [] };
    await expect(store.insert(staffTable).values({ ...row, id: "lower" })).rejects.toThrow();
    await expect(store.insert(staffTable).values({ ...row, id: "A" })).rejects.toThrow();
    await expect(store.insert(staffTable).values({ ...row, id: "BAD/ID" })).rejects.toThrow();
    await expect(store.insert(staffTable).values({ ...row, id: "OK", role: "owner" as never })).rejects.toThrow();
    await expect(store.insert(staffTable).values({ ...row, id: "OK", name: "" })).rejects.toThrow();
    await store.insert(staffTable).values({ ...row, id: "OK" });
  });
});

describe("updateStaff", () => {
  it("changes name, role, sections and businesses but keeps the id and hash", async () => {
    const { store, slug } = await storeWithBusiness();
    const before = await createStaff(store, { ...base, id: "ACI-1", password: PW }, ADMIN);
    const hash = (await getStaffHash(store, "ACI-1"))!.hash;
    const after = await updateStaff(store, "aci-1", { name: "Karim", role: "viewer", sections: ["billing"], businesses: [slug] });
    expect(after).toMatchObject({ id: "ACI-1", name: "Karim", role: "viewer", sections: ["billing"], businesses: [slug], mustChange: true });
    expect(after.createdAt).toEqual(before.createdAt);
    expect((await getStaffHash(store, "ACI-1"))!.hash).toBe(hash);
  });

  it("refuses an unknown id and the same bad inputs", async () => {
    const store = await createTestStore();
    await createStaff(store, { ...base, id: "ACI-1", password: PW }, ADMIN);
    await expectValidation(updateStaff(store, "NOBODY", base));
    await expectValidation(updateStaff(store, "ACI-1", { ...base, name: "" }));
    await expectValidation(updateStaff(store, "ACI-1", { ...base, sections: ["nope" as never] }));
    await expectValidation(updateStaff(store, "ACI-1", { ...base, businesses: ["no-such-business"] }));
    await expectValidation(updateStaff(store, "ACI-1", { ...base, businesses: [] }));
    await expectValidation(updateStaff(store, "ACI-1", { ...base, role: "owner" as never }));
  });
});

describe("switching off, new passwords and own password", () => {
  it("setStaffActive(false) deletes only that person's sessions", async () => {
    const store = await createTestStore();
    await createStaff(store, { ...base, id: "ACI-1", password: PW }, ADMIN);
    await store.insert(staffTable).values({ id: "ACI-2", name: "Other", passwordHash: "h", role: "viewer", sections: [] });
    const mine = await createSession(store, undefined, "ACI-1");
    const other = await createSession(store, undefined, "ACI-2");
    const admin = await createSession(store);
    await setStaffActive(store, "aci-1", false);
    expect((await getStaff(store, "ACI-1"))!.active).toBe(false);
    expect((await getStaffHash(store, "ACI-1"))!.active).toBe(false);
    expect(await getSession(store, mine.token)).toBeNull();
    expect(await getSession(store, other.token)).toEqual({ staffId: "ACI-2" });
    expect(await getSession(store, admin.token)).toEqual({ staffId: null });
    await setStaffActive(store, "ACI-1", true);
    expect((await getStaff(store, "ACI-1"))!.active).toBe(true);
    await expectValidation(setStaffActive(store, "NOBODY", false));
  });

  it("setStaffPassword sets mustChange and deletes the person's sessions", async () => {
    const store = await createTestStore();
    await createStaff(store, { ...base, id: "ACI-1", password: PW }, ADMIN);
    await store.update(staffTable).set({ mustChange: false });
    const s = await createSession(store, undefined, "ACI-1");
    await expectValidation(setStaffPassword(store, "ACI-1", "short"));
    await expectValidation(setStaffPassword(store, "NOBODY", PW2));
    expect(await getSession(store, s.token)).toEqual({ staffId: "ACI-1" });
    await setStaffPassword(store, "aci-1", PW2);
    expect((await getStaff(store, "ACI-1"))!.mustChange).toBe(true);
    expect(await getSession(store, s.token)).toBeNull();
    expect(await verifyPassword(PW2, (await getStaffHash(store, "ACI-1"))!.hash)).toBe(true);
  });

  it("changeOwnPassword refuses a wrong current or the same password, then clears mustChange", async () => {
    const store = await createTestStore();
    await createStaff(store, { ...base, id: "ACI-1", password: PW }, ADMIN);
    const s = await createSession(store, undefined, "ACI-1");
    await expectValidation(changeOwnPassword(store, "ACI-1", "wrong-password-000", PW2));
    await expectValidation(changeOwnPassword(store, "ACI-1", PW, PW));
    await expectValidation(changeOwnPassword(store, "ACI-1", PW, "short"));
    await expectValidation(changeOwnPassword(store, "NOBODY", PW, PW2));
    expect((await getStaff(store, "ACI-1"))!.mustChange).toBe(true);
    await changeOwnPassword(store, "aci-1", PW, PW2);
    expect((await getStaff(store, "ACI-1"))!.mustChange).toBe(false);
    expect(await getSession(store, s.token)).toBeNull();
    expect(await verifyPassword(PW2, (await getStaffHash(store, "ACI-1"))!.hash)).toBe(true);
  });
});

describe("listStaff", () => {
  it("is ordered by name", async () => {
    const store = await createTestStore();
    const row = { passwordHash: "h", role: "viewer" as const, sections: [] };
    await store.insert(staffTable).values([
      { ...row, id: "BB", name: "Zara" },
      { ...row, id: "CC", name: "Amin" },
      { ...row, id: "AA", name: "Mita" },
    ]);
    const list = await listStaff(store);
    expect(list.map((s) => s.name)).toEqual(["Amin", "Mita", "Zara"]);
    for (const s of list) expect(s).not.toHaveProperty("passwordHash");
  });
});

describe("Require sign-in", () => {
  it("defaults to false and round-trips", async () => {
    const store = await createTestStore();
    expect(await getRequireSignIn(store)).toBe(false);
    await setRequireSignIn(store, true);
    expect(await getRequireSignIn(store)).toBe(true);
    await setRequireSignIn(store, false);
    expect(await getRequireSignIn(store)).toBe(false);
  });
});
