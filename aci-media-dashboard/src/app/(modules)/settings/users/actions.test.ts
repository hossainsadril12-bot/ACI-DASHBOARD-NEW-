import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Store } from "@/store/client";
import { createTestStore } from "@/store/test-store";

// 7.1 User Settings actions. Only the in-memory store: getStore is swapped for a fresh test store per test.
const h = vi.hoisted(() => ({ store: undefined as unknown as Store, jar: new Map<string, string>(), revalidated: [] as string[][] }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: (n: string) => (h.jar.has(n) ? { name: n, value: h.jar.get(n)! } : undefined) }) }));
vi.mock("next/cache", () => ({ revalidatePath: (...args: string[]) => { h.revalidated.push(args); } }));
vi.mock("@/store/client", async (o) => ({ ...(await o<typeof import("@/store/client")>()), getStore: async () => h.store }));
vi.mock("@/store/assert-store-env", () => ({ assertStoreEnv: () => ({ dataDir: "unused", adminUser: "Boss", adminPasswordHash: "unused" }) }));

const { addPersonAction, editPersonAction, givePasswordAction, setPersonActiveAction, setRequireSignInAction } = await import("./actions");
const { NOT_ADMIN_MESSAGE } = await import("@/auth/admin");
const { SESSION_COOKIE, createSession, getSession } = await import("@/auth/session");
const { getRequireSignIn, getStaff, getStaffHash, listStaff } = await import("@/store/staff");
const { verifyPassword } = await import("@/auth/password");
const { createBrand, createBusiness } = await import("@/store/catalog");

const opened: Store[] = [];
afterAll(() => { for (const s of opened.splice(0)) s.$client.close(); });

const idle = { error: null };
const PASSWORD = "first-password-1";

/** A form like the person form posts: repeated names for sections and businesses. */
function form(fields: Record<string, string | string[]>) {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) for (const x of [v].flat()) fd.append(k, x);
  return fd;
}
const person = (over: Record<string, string | string[]> = {}) =>
  form({ id: "aci-101", name: "Rahim Uddin", password: PASSWORD, role: "editor", sections: ["spend", "billing"], access: "all", ...over });

let salt = "";
beforeEach(async () => {
  h.store = await createTestStore();
  opened.push(h.store);
  h.jar.clear();
  h.revalidated = [];
  salt = (await createBusiness(h.store, "Salt")).slug;
});

const asAdmin = async () => h.jar.set(SESSION_COOKIE, (await createSession(h.store)).token);

describe("7.1 actions, called by anyone but the admin", () => {
  it("refuse a visitor and a person, and change nothing", async () => {
    await asAdmin();
    expect(await addPersonAction(idle, person())).toMatchObject({ ok: true }); // positive control
    for (const who of ["visitor", "person"] as const) {
      h.jar.clear();
      if (who === "person") {
        // The person just added, signed in as an editor with every section.
        h.jar.set(SESSION_COOKIE, (await createSession(h.store, new Date(), "ACI-101")).token);
      }
      expect(await addPersonAction(idle, person({ id: "aci-102" }))).toEqual({ error: NOT_ADMIN_MESSAGE });
      expect(await editPersonAction(idle, person({ role: "viewer" }))).toEqual({ error: NOT_ADMIN_MESSAGE });
      expect(await setPersonActiveAction(idle, form({ id: "ACI-101", active: "false" }))).toEqual({ error: NOT_ADMIN_MESSAGE });
      expect(await givePasswordAction(idle, form({ id: "ACI-101", password: "another-password-2" }))).toEqual({ error: NOT_ADMIN_MESSAGE });
      expect(await setRequireSignInAction(idle, form({ on: "true" }))).toEqual({ error: NOT_ADMIN_MESSAGE });
    }
    expect((await listStaff(h.store)).map((s) => [s.id, s.role, s.active])).toEqual([["ACI-101", "editor", true]]);
    expect(await getRequireSignIn(h.store)).toBe(false);
  });
});

describe("addPersonAction", () => {
  beforeEach(asAdmin);

  it("adds the person with an upper-case staff ID, who must set their own password", async () => {
    expect(await addPersonAction(idle, person({ access: "some", businesses: [salt] }))).toEqual({
      error: null, ok: true, message: "Added Rahim Uddin. They set their own password at first sign-in.",
    });
    expect(await getStaff(h.store, "ACI-101")).toMatchObject({
      name: "Rahim Uddin", role: "editor", sections: ["spend", "billing"], businesses: [salt], mustChange: true, active: true,
    });
    expect(await verifyPassword(PASSWORD, (await getStaffHash(h.store, "ACI-101"))!.hash)).toBe(true);
    expect(h.revalidated).toEqual([["/settings/users"]]);
  });

  it.each([
    [{ id: "a" }, "id", "Staff ID must be 2 to 40 letters, digits, dots, dashes or underscores."],
    [{ id: "aci 101" }, "id", "Staff ID must be 2 to 40 letters, digits, dots, dashes or underscores."],
    [{ name: "  " }, "name", "Name must be 1 to 80 characters."],
    [{ name: "x".repeat(81) }, "name", "Name must be 1 to 80 characters."],
    [{ role: "admin" }, "role", "Pick Editor or Viewer."],
    [{ sections: ["spend", "backups"] }, "sections", "Pick sections from the list."],
    [{ access: "none" }, "businesses", "Pick all businesses, or some."],
    [{ access: "some" }, "businesses", "Pick at least one business, or all businesses."],
    [{ password: "short" }, "password", "Use a password of at least 12 characters and at most 72 bytes."],
    // 25 Bangla letters: long enough in characters, but 75 bytes, over bcrypt's 72.
    [{ password: "\u0985".repeat(25) }, "password", "Use a password of at least 12 characters and at most 72 bytes."],
  ])("refuses %j and adds nobody", async (over, field, error) => {
    expect(await addPersonAction(idle, person(over))).toEqual({ error, field });
    expect(await listStaff(h.store)).toEqual([]);
    expect(h.revalidated).toEqual([]);
  });

  it("refuses a business that is not in the catalog", async () => {
    expect(await addPersonAction(idle, person({ access: "some", businesses: [salt, "not-a-business"] }))).toEqual({ error: "Unknown business.", field: "businesses" });
    expect(await listStaff(h.store)).toEqual([]);
  });

  it("refuses the admin's user name and an ID already used, under the Staff ID field", async () => {
    expect(await addPersonAction(idle, person({ id: "boss" }))).toEqual({ error: "That staff ID is taken.", field: "id" });
    expect(await addPersonAction(idle, person())).toMatchObject({ ok: true });
    expect(await addPersonAction(idle, person({ name: "Someone else" }))).toEqual({ error: "That staff ID is already used.", field: "id" });
    expect((await listStaff(h.store)).map((s) => s.name)).toEqual(["Rahim Uddin"]);
  });

  it("ignores the some-business ticks when All businesses is picked", async () => {
    expect(await addPersonAction(idle, person({ access: "all", businesses: [salt] }))).toMatchObject({ ok: true });
    expect((await getStaff(h.store, "ACI-101"))!.businesses).toBeNull();
  });
});

describe("editPersonAction", () => {
  beforeEach(async () => {
    await asAdmin();
    await addPersonAction(idle, person());
    h.revalidated = [];
  });

  it("changes name, role, sections and businesses, never the staff ID or password", async () => {
    const before = (await getStaffHash(h.store, "ACI-101"))!.hash;
    expect(await editPersonAction(idle, form({ id: "aci-101", name: "Rahim U", role: "viewer", sections: ["home"], access: "some", businesses: [salt], password: "ignored-password-9" })))
      .toEqual({ error: null, ok: true, message: "Saved Rahim U." });
    expect(await getStaff(h.store, "ACI-101")).toMatchObject({ id: "ACI-101", name: "Rahim U", role: "viewer", sections: ["home"], businesses: [salt] });
    expect((await getStaffHash(h.store, "ACI-101"))!.hash).toBe(before);
    expect(h.revalidated).toEqual([["/settings/users"]]);
  });

  it("refuses an unknown staff ID and a bad one", async () => {
    expect(await editPersonAction(idle, person({ id: "ACI-999" }))).toEqual({ error: "No person with that staff ID." });
    expect(await editPersonAction(idle, person({ id: "!" }))).toEqual({ error: "No person with that staff ID." });
  });
});

describe("setPersonActiveAction and givePasswordAction", () => {
  beforeEach(async () => {
    await asAdmin();
    await addPersonAction(idle, person());
    h.revalidated = [];
  });

  it("switches a person off (ending their sessions) and on again", async () => {
    const theirs = (await createSession(h.store, new Date(), "ACI-101")).token;
    expect(await setPersonActiveAction(idle, form({ id: "ACI-101", active: "false" }))).toEqual({ error: null, ok: true, message: "Rahim Uddin is switched off." });
    expect((await getStaff(h.store, "ACI-101"))!.active).toBe(false);
    expect(await getSession(h.store, theirs)).toBeNull();
    expect(await setPersonActiveAction(idle, form({ id: "ACI-101", active: "true" }))).toEqual({ error: null, ok: true, message: "Rahim Uddin is switched on." });
    expect((await getStaff(h.store, "ACI-101"))!.active).toBe(true);
    expect(h.revalidated).toEqual([["/settings/users"], ["/settings/users"]]);
  });

  it("refuses an on/off value that is not true or false", async () => {
    expect(await setPersonActiveAction(idle, form({ id: "ACI-101", active: "maybe" }))).toEqual({ error: "Pick on or off." });
    expect((await getStaff(h.store, "ACI-101"))!.active).toBe(true);
  });

  it("gives a new password: the person must set their own again", async () => {
    await h.store.$client.execute("UPDATE staff SET must_change = 0");
    expect(await givePasswordAction(idle, form({ id: "ACI-101", password: "another-password-2" }))).toEqual({
      error: null, ok: true, message: "New password given. Rahim Uddin sets their own at next sign-in.",
    });
    expect((await getStaff(h.store, "ACI-101"))!.mustChange).toBe(true);
    expect(await givePasswordAction(idle, form({ id: "ACI-101", password: "short" }))).toEqual({
      error: "Use a password of at least 12 characters and at most 72 bytes.", field: "password",
    });
    expect(await givePasswordAction(idle, form({ id: "ACI-101", password: "\u0985".repeat(25) }))).toEqual({
      error: "Use a password of at least 12 characters and at most 72 bytes.", field: "password",
    });
    expect(await givePasswordAction(idle, form({ id: "ACI-999", password: "another-password-2" }))).toEqual({ error: "No person with that staff ID." });
  });
});

describe("setRequireSignInAction", () => {
  beforeEach(asAdmin);

  it("switches Require sign-in on and off", async () => {
    expect(await setRequireSignInAction(idle, form({ on: "true" }))).toEqual({ error: null, ok: true, message: "Require sign-in is on. Everyone must sign in." });
    expect(await getRequireSignIn(h.store)).toBe(true);
    expect(await setRequireSignInAction(idle, form({ on: "false" }))).toEqual({ error: null, ok: true, message: "Require sign-in is off. Anyone can read every page." });
    expect(await getRequireSignIn(h.store)).toBe(false);
    expect(h.revalidated).toEqual([["/settings/users"], ["/settings/users"]]);
  });

  it("refuses to turn it off while the server requires sign-in, and changes nothing", async () => {
    await setRequireSignInAction(idle, form({ on: "true" }));
    h.revalidated = [];
    vi.stubEnv("REQUIRE_SIGN_IN", "1");
    try {
      expect(await setRequireSignInAction(idle, form({ on: "false" }))).toEqual({ error: "This server requires sign-in, so it stays on." });
    } finally {
      vi.unstubAllEnvs();
    }
    expect(await getRequireSignIn(h.store)).toBe(true); // the store itself still says on
    expect(h.revalidated).toEqual([]);
  });

  it("refuses anything but true or false", async () => {
    expect(await setRequireSignInAction(idle, form({ on: "yes" }))).toEqual({ error: "Pick on or off." });
    expect(await getRequireSignIn(h.store)).toBe(false);
  });
});

describe("brands per person (7.1)", () => {
  beforeEach(asAdmin);

  it("saves All brands by default, and a list when Some brands is picked", async () => {
    const pure = (await createBrand(h.store, salt, "Pure Salt")).id;
    expect(await addPersonAction(idle, person({ access: "some", businesses: [salt] }))).toMatchObject({ ok: true });
    expect((await getStaff(h.store, "ACI-101"))!.brands).toBeNull();
    expect(await editPersonAction(idle, person({ access: "some", businesses: [salt], [`brands-${salt}`]: "some", brand: [`${salt}:${pure}`] }))).toMatchObject({ ok: true });
    expect((await getStaff(h.store, "ACI-101"))!.brands).toEqual({ [salt]: [pure] });
  });

  it("ignores brand ticks under All brands and under All businesses", async () => {
    const pure = (await createBrand(h.store, salt, "Pure Salt")).id;
    await addPersonAction(idle, person({ access: "some", businesses: [salt], [`brands-${salt}`]: "all", brand: [`${salt}:${pure}`] }));
    expect((await getStaff(h.store, "ACI-101"))!.brands).toBeNull();
    await editPersonAction(idle, person({ access: "all", [`brands-${salt}`]: "some", brand: [`${salt}:${pure}`] }));
    expect((await getStaff(h.store, "ACI-101"))!).toMatchObject({ businesses: null, brands: null });
  });

  it.each([
    [{ [`brands-SALT`]: "some" }, "Pick at least one brand, or all brands."],
    [{ [`brands-SALT`]: ["all", "some"] }, "Pick all brands, or some."],
    [{ [`brands-SALT`]: "some", brand: ["SALT:abc"] }, "Unknown brand."],
    [{ [`brands-SALT`]: "some", brand: ["SALT:OIL"] }, "Unknown brand."], // a brand of another business (server check)
  ])("refuses %j under the brands field and changes nothing", async (over, error) => {
    const foods = (await createBusiness(h.store, "Foods")).slug;
    const oil = (await createBrand(h.store, foods, "Mustard Oil")).id;
    await addPersonAction(idle, person({ access: "some", businesses: [salt] }));
    // Fill in the real slug and id the test store gave.
    const fixed = Object.fromEntries(Object.entries(over).map(([k, v]) => [
      k.replace("SALT", salt),
      ([v].flat() as string[]).map((x) => x.replace("SALT", salt).replace("OIL", String(oil))),
    ]));
    expect(await editPersonAction(idle, person({ access: "some", businesses: [salt], ...fixed }))).toEqual({ error, field: "brands" });
    expect((await getStaff(h.store, "ACI-101"))!.brands).toBeNull();
  });
});
