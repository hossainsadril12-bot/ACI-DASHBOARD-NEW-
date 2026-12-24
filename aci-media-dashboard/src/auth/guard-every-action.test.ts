import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Store } from "@/store/client";
import { createTestStore } from "@/store/test-store";

const h = vi.hoisted(() => ({ store: undefined as unknown as Store, jar: new Map<string, string>() }));

vi.mock("next/headers", () => ({
  cookies: async () => ({ get: (n: string) => (h.jar.has(n) ? { name: n, value: h.jar.get(n)! } : undefined), set: () => {}, delete: () => {} }),
}));
vi.mock("next/cache", () => ({ revalidatePath: () => {}, revalidateTag: () => {}, updateTag: () => {} }));
vi.mock("@/store/client", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/store/client")>()), getStore: async () => h.store }));

const { NOT_ADMIN_MESSAGE, NOT_ALLOWED_MESSAGE } = await import("./admin");
const { signInAsAdmin, signInAsStaff } = await import("./test-people");

/** Every guarded action in the app. A new or removed action changes this number on purpose. */
const ACTION_COUNT = 27;
/** The data-entry writes: the admin and an editor (password set) may call them; every other action is admin only. */
const DATA_ENTRY = new Set(["saveChannelAction", "saveFyAction", "changeBillboardAction"]);
const ALL_SECTIONS = ["home", "campaign", "plan", "spend", "channel", "billing"] as const;

/** Exported actions that sign in or out, and so need no guard. Keep this list short and justified. */
// changePasswordAction: a person's own password; it checks their session and current password itself (its own tests).
// resetAction: the public admin reset; it proves itself with the recovery code, its own lock and address limit (its own tests).
const NO_GUARD = new Set(["signInAction", "signOutAction", "changePasswordAction", "resetAction"]);

function serverActionFiles(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) return serverActionFiles(p);
    if (!/\.tsx?$/.test(e.name) || /\.test\.tsx?$/.test(e.name)) return [];
    return /^\s*["']use server["'];/.test(fs.readFileSync(p, "utf8")) ? [p] : [];
  });
}

type Action = (...a: unknown[]) => Promise<unknown>;
const actions: [string, Action, string][] = [];
for (const file of serverActionFiles(path.resolve("src/app"))) {
  const mod = (await import(pathToFileURL(file).href)) as Record<string, unknown>;
  for (const [name, fn] of Object.entries(mod)) {
    if (typeof fn === "function" && !NO_GUARD.has(name)) actions.push([`${path.relative(process.cwd(), file)}: ${name}`, fn as Action, name]);
  }
}

/** Row counts of every store table: a refused action must leave all of them unchanged. */
async function counts(store: Store) {
  const tables = await store.$client.execute("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '__drizzle%'");
  const out: Record<string, number> = {};
  for (const r of tables.rows) out[String(r.name)] = Number((await store.$client.execute(`SELECT count(*) AS n FROM "${String(r.name)}"`)).rows[0].n);
  return out;
}

const messageOf = (res: unknown) => (res instanceof Error ? res.message : (res as { error?: unknown } | null)?.error);
const refusedWith = (res: unknown, messages: string[]) => messages.includes(messageOf(res) as string);
/** A person is refused with either message: admin-only writes say "only the admin", data-entry writes say "no access". */
const PERSON_REFUSALS = [NOT_ADMIN_MESSAGE, NOT_ALLOWED_MESSAGE];

beforeEach(async () => { h.store = await createTestStore(); h.jar.clear(); });

/** Calls the action with a junk form; returns what it gave or threw. */
async function callWithJunk(fn: Action): Promise<unknown> {
  const fd = new FormData();
  fd.set("files", new File([new Uint8Array([1, 2, 3])], "x.xlsx"));
  try { return await fn(fd, fd); } catch (e) { return e; }
}

/** The same call, and no table changed. */
async function callUnchanged(fn: Action): Promise<unknown> {
  const before = await counts(h.store);
  const res = await callWithJunk(fn);
  expect(await counts(h.store)).toEqual(before);
  return res;
}

describe("every server action, called by a viewer", () => {
  it("finds them all", () => expect(actions.map(([label]) => label)).toHaveLength(ACTION_COUNT));

  it.each(actions)("%s is refused and changes nothing", async (_label, fn) => {
    const res = await callUnchanged(fn);
    expect(refusedWith(res, [NOT_ADMIN_MESSAGE]), String(messageOf(res) ?? res)).toBe(true);
  });
});

describe("every server action, called by an editor", () => {
  it("finds the three data-entry actions", () => expect(actions.filter(([, , n]) => DATA_ENTRY.has(n)).length).toBe(3));

  it.each(actions)("%s: only the data-entry actions get past the guard", async (_label, fn, name) => {
    await signInAsStaff(h.store, h.jar, { role: "editor", sections: [...ALL_SECTIONS] });
    const res = await callUnchanged(fn);
    // A data-entry action gets past the guard and then refuses the junk input as invalid.
    expect(refusedWith(res, PERSON_REFUSALS), String(messageOf(res) ?? res)).toBe(!DATA_ENTRY.has(name));
  });
});

describe.each([
  ["a staff viewer with every section", { role: "viewer" as const, sections: [...ALL_SECTIONS] }],
  ["an editor who must set their own password", { role: "editor" as const, sections: [...ALL_SECTIONS], mustChange: true }],
])("every server action, called by %s", (_who, person) => {
  it.each(actions)("%s is refused and changes nothing", async (_label, fn) => {
    await signInAsStaff(h.store, h.jar, person);
    const res = await callUnchanged(fn);
    expect(refusedWith(res, PERSON_REFUSALS), String(messageOf(res) ?? res)).toBe(true);
  });
});

// Positive control: the refusals above come from who is asking, not from the junk form.
describe("every server action, called by the admin", () => {
  it.each(actions)("%s gets past the guard", async (_label, fn) => {
    await signInAsAdmin(h.store, h.jar);
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    const res = await callWithJunk(fn).finally(() => quiet.mockRestore());
    expect(refusedWith(res, PERSON_REFUSALS), String(messageOf(res) ?? res)).toBe(false);
  });
});
