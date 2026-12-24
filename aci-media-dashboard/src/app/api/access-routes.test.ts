import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Store } from "@/store/client";
import { createTestStore } from "@/store/test-store";

// Every API route in the app, found by a scan, so a new route without an access check fails here. Which person may open
// which route is proved in each route's own test; this proves that none of them is open to everyone.

const h = vi.hoisted(() => ({ store: undefined as unknown as Store, jar: new Map<string, string>() }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: (n: string) => (h.jar.has(n) ? { name: n, value: h.jar.get(n)! } : undefined) }) }));
vi.mock("next/cache", () => ({ revalidatePath: () => {}, revalidateTag: () => {}, updateTag: () => {} }));
vi.mock("@/store/client", async (o) => ({ ...(await o<typeof import("@/store/client")>()), getStore: async () => h.store }));

const { setRequireSignIn } = await import("@/store/staff");
const { signInAsAdmin, signInAsStaff } = await import("@/auth/test-people");

const ALL = ["home", "campaign", "plan", "spend", "channel", "billing"] as const;
const METHODS = ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE"] as const;
/** Well-formed values for the dynamic segments, so a route answers from its access check and not with "Not found". */
const PARAMS: Record<string, Record<string, string>> = {
  "download/[page]/[format]": { page: "ooh", format: "csv" },
  "download/source/[dataset]": { dataset: "fy" },
  "ooh/photos/[id]": { id: "a".repeat(32) },
  "uploads/[fileId]": { fileId: "1" },
};

type Handler = (req: Request, ctx: { params: Promise<Record<string, string>> }) => Promise<Response>;
const API = path.resolve("src/app/api");
const routes: [string, () => Promise<Response>][] = [];
for (const file of fs.readdirSync(API, { recursive: true, encoding: "utf8" }).filter((f) => /(^|[\\/])route\.tsx?$/.test(f)).sort()) {
  const route = path.dirname(file).replaceAll("\\", "/");
  const mod = (await import(pathToFileURL(path.join(API, file)).href)) as Partial<Record<(typeof METHODS)[number], Handler>>;
  for (const method of METHODS) {
    const handler = mod[method];
    if (!handler) continue;
    // An empty form: a write route that lets the caller in then refuses it as a bad upload.
    const body = method === "POST" ? new FormData() : undefined;
    const headers = { host: "x", ...(body ? { "content-length": "10" } : {}) };
    routes.push([`${method} ${route}`, () =>
      handler(new Request(`http://x/api/${route}`, { method, headers, body }), { params: Promise.resolve(PARAMS[route] ?? {}) })]);
  }
}

beforeEach(async () => { vi.unstubAllEnvs(); h.store = await createTestStore(); h.jar.clear(); });

/** The status; the body is read to its end, so the backup's temp copy is removed. */
const statusOf = async (call: () => Promise<Response>) => {
  const res = await call();
  await res.arrayBuffer();
  return res.status;
};

describe("every API route", () => {
  it("finds them all", () => {
    expect(routes.map(([label]) => label)).toEqual([
      "GET backup", "HEAD backup", "GET download/[page]/[format]", "GET download/source/[dataset]",
      "POST ooh/master/preview", "POST ooh/master/publish", "GET ooh/photos/[id]", "POST ooh/photos",
      "GET uploads/[fileId]", "POST uploads/preview", "POST uploads/publish",
    ]);
  });

  it.each(routes)("%s: 401 for a visitor once Require sign-in is on", async (_label, call) => {
    await setRequireSignIn(h.store, true);
    expect(await statusOf(call)).toBe(401);
  });

  it.each(routes)("%s: 401 for a visitor when the server requires sign-in, with the setting off", async (_label, call) => {
    vi.stubEnv("REQUIRE_SIGN_IN", "1");
    await setRequireSignIn(h.store, false);
    expect(await statusOf(call)).toBe(401);
  });

  it.each(routes)("%s: 403 for an editor with every section who must set their own password", async (_label, call) => {
    await signInAsStaff(h.store, h.jar, { role: "editor", sections: [...ALL], mustChange: true });
    expect(await statusOf(call)).toBe(403);
  });

  // Positive control: the same requests get past the access check for the admin.
  it.each(routes)("%s: lets the admin in, also with Require sign-in on", async (_label, call) => {
    await setRequireSignIn(h.store, true);
    await signInAsAdmin(h.store, h.jar);
    expect([401, 403]).not.toContain(await statusOf(call));
  });
});
