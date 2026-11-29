import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Store } from "@/store/client";
import { createTestStore } from "@/store/test-store";

// Only the in-memory store: getStore is swapped for a fresh test store per test.
const h = vi.hoisted(() => ({ store: undefined as unknown as Store, jar: new Map<string, string>(), revalidated: [] as string[][] }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: (n: string) => (h.jar.has(n) ? { name: n, value: h.jar.get(n)! } : undefined) }) }));
vi.mock("next/cache", () => ({ revalidatePath: (...args: string[]) => { h.revalidated.push(args); } }));
vi.mock("@/store/client", async (o) => ({ ...(await o<typeof import("@/store/client")>()), getStore: async () => h.store }));

const { saveUsdRateAction } = await import("./actions");
const { NOT_ADMIN_MESSAGE } = await import("@/auth/admin");
const { SESSION_COOKIE, createSession } = await import("@/auth/session");
const { DEFAULT_USD_RATE, getUsdRate, setUsdRate } = await import("@/store/settings");
const { RATE_MESSAGE } = await import("@/lib/pages/settings");

const opened: Store[] = [];
afterAll(() => { for (const s of opened.splice(0)) s.$client.close(); });

const form = (rate: string) => {
  const fd = new FormData();
  fd.set("rate", rate);
  return fd;
};
const idle = { error: null };

beforeEach(async () => {
  h.store = await createTestStore();
  opened.push(h.store);
  h.jar.clear();
  h.revalidated = [];
});

describe("saveUsdRateAction, called by a viewer", () => {
  it("is refused and the stored rate does not change", async () => {
    await setUsdRate(h.store, 118);
    expect(await saveUsdRateAction(idle, form("110"))).toEqual({ error: NOT_ADMIN_MESSAGE });
    expect(await getUsdRate(h.store)).toBe(118);
    expect(h.revalidated).toEqual([]);
  });

  it("is refused with a forged session cookie", async () => {
    h.jar.set(SESSION_COOKIE, "not-a-real-session");
    expect(await saveUsdRateAction(idle, form("110"))).toEqual({ error: NOT_ADMIN_MESSAGE });
    expect(await getUsdRate(h.store)).toBe(DEFAULT_USD_RATE);
  });
});

describe("saveUsdRateAction, called by the admin", () => {
  beforeEach(async () => { h.jar.set(SESSION_COOKIE, (await createSession(h.store)).token); });

  it("stores the rate, refreshes every page and says so", async () => {
    expect(await saveUsdRateAction(idle, form("110"))).toEqual({ error: null, ok: true, message: "Saved. Digital spend now uses BDT 110 per USD." });
    expect(await getUsdRate(h.store)).toBe(110);
    expect(h.revalidated).toEqual([["/", "layout"]]);
  });

  it("keeps two decimals as typed", async () => {
    expect((await saveUsdRateAction(idle, form("121.75"))).message).toBe("Saved. Digital spend now uses BDT 121.75 per USD.");
    expect(await getUsdRate(h.store)).toBe(121.75);
  });

  it.each(["50", "500", "", "abc", "-1", "1e9", "1000"])("refuses %j and keeps the stored rate", async (raw) => {
    await setUsdRate(h.store, 118);
    expect(await saveUsdRateAction(idle, form(raw))).toEqual({ error: RATE_MESSAGE });
    expect(await getUsdRate(h.store)).toBe(118);
    expect(h.revalidated).toEqual([]);
  });
});
