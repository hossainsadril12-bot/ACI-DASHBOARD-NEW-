import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Store } from "@/store/client";
import { createTestStore } from "@/store/test-store";

const h = vi.hoisted(() => ({ store: undefined as unknown as Store, jar: new Map<string, string>(), revalidated: [] as string[] }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: (n: string) => (h.jar.has(n) ? { name: n, value: h.jar.get(n)! } : undefined) }) }));
vi.mock("next/cache", () => ({ revalidatePath: (path: string) => { h.revalidated.push(path); } }));
vi.mock("@/store/client", async (o) => ({ ...(await o<typeof import("@/store/client")>()), getStore: async () => h.store }));

const a = await import("./actions");
const { NOT_ADMIN_MESSAGE } = await import("@/auth/admin");
const { SESSION_COOKIE, createSession } = await import("@/auth/session");
const { STALE_MESSAGE, getActiveData, listHistory } = await import("@/store/datasets");

const INVALID_INPUT = "Some values could not be saved. Check them and try again.";

const opened: Store[] = [];
afterAll(() => { for (const s of opened.splice(0)) s.$client.close(); });

const fields = {
  sl: 1, location: "Gulshan 1", city: "Dhaka", brand: "", size: "", start: "", end: "", cost: 1000, vendor: "", lat: 23.78, lng: 90.41,
};
const add = (base: number | null = null) => ({ op: "add", baseVersionId: base, fields, newBrands: [] });

beforeEach(async () => {
  h.store = await createTestStore();
  opened.push(h.store);
  h.jar.clear();
  h.revalidated = [];
});

describe("saveOohSiteAction, called by a viewer", () => {
  it.each([
    ["a valid add", add()],
    ["input it cannot read", { nonsense: true }],
  ])("refuses %s before reading it, and changes nothing", async (_name, input) => {
    expect(await a.saveOohSiteAction(input)).toEqual({ error: NOT_ADMIN_MESSAGE });
    expect(await listHistory(h.store)).toEqual([]);
    expect(h.revalidated).toEqual([]);
  });
});

describe("saveOohSiteAction, called by the admin", () => {
  beforeEach(async () => { h.jar.set(SESSION_COOKIE, (await createSession(h.store)).token); });

  it("adds a site as a manual version, returns its id and refreshes OOH and Data Entry", async () => {
    const res = await a.saveOohSiteAction(add());
    expect(res).toEqual({ error: null, ok: true, versionId: expect.any(Number), summary: "Added Gulshan 1", siteId: expect.stringMatching(/^[0-9a-f]{32}$/) });
    const active = await getActiveData<{ id: string }[]>(h.store, "ooh-sites");
    expect(active?.versionId).toBe(res.versionId);
    expect(active?.data.map((s) => s.id)).toEqual([res.siteId]);
    expect((await listHistory(h.store))[0]).toMatchObject({ source: "manual" });
    expect(h.revalidated).toEqual(["/ooh", "/data-entry"]);
  });

  it("returns no siteId for a change that isn't an add", async () => {
    const first = await a.saveOohSiteAction(add());
    const res = await a.saveOohSiteAction({ op: "delete", baseVersionId: first.versionId, siteId: first.siteId });
    expect(res).toEqual({ error: null, ok: true, versionId: expect.any(Number), summary: "Deleted Gulshan 1" });
  });

  it("returns the data-changed message and refreshes nothing", async () => {
    await a.saveOohSiteAction(add());
    h.revalidated = [];
    expect(await a.saveOohSiteAction(add())).toEqual({ error: STALE_MESSAGE });
    expect(h.revalidated).toEqual([]);
  });

  it("returns plain messages for bad input", async () => {
    expect(await a.saveOohSiteAction({ nonsense: true })).toEqual({ error: INVALID_INPUT });
    expect(await a.saveOohSiteAction({ ...add(), fields: { ...fields, location: " " } })).toEqual({ error: "Location is required." });
  });
});
