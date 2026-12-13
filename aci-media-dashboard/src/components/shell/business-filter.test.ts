import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Store } from "@/store/client";
import { createTestStore } from "@/store/test-store";

// getBusinessScope: the Business filter's choice, limited to the person's own businesses. Only the in-memory store.
const h = vi.hoisted(() => ({ store: undefined as unknown as Store, jar: new Map<string, string>() }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: (n: string) => (h.jar.has(n) ? { name: n, value: h.jar.get(n)! } : undefined) }) }));
vi.mock("next/server", () => ({ connection: async () => {} }));
vi.mock("@/store/client", async (o) => ({ ...(await o<typeof import("@/store/client")>()), getStore: async () => h.store }));

const { getBusinessScope } = await import("./business-filter");
const { BUSINESS_COOKIE } = await import("@/lib/business-filter");
const { SESSION_COOKIE, createSession } = await import("@/auth/session");
const { createStaff } = await import("@/store/staff");
const { createBusiness } = await import("@/store/catalog");

const opened: Store[] = [];
afterAll(() => { for (const s of opened.splice(0)) s.$client.close(); });

let slugs: string[] = [];
beforeEach(async () => {
  h.store = await createTestStore();
  opened.push(h.store);
  h.jar.clear();
  slugs = [];
  for (const name of ["Salt", "Toiletries", "Foods"]) slugs.push((await createBusiness(h.store, name)).slug);
});

const signInAs = async (businesses: string[] | null) => {
  await createStaff(h.store, { id: "ACI-1", name: "Rahim", password: "a-long-password-1", role: "viewer", sections: ["home"], businesses }, "admin");
  // A person who has set their own password: mustChange off.
  await h.store.$client.execute("UPDATE staff SET must_change = 0");
  h.jar.set(SESSION_COOKIE, (await createSession(h.store, new Date(), "ACI-1")).token);
};

describe("getBusinessScope", () => {
  it("is the chosen business for a visitor, or all", async () => {
    expect(await getBusinessScope()).toBeNull();
    h.jar.set(BUSINESS_COOKIE, slugs[1]);
    expect(await getBusinessScope()).toEqual({ slug: slugs[1], name: "Toiletries" });
  });

  it("is all of theirs for a person limited to some, and never another business's", async () => {
    await signInAs([slugs[0], slugs[2]]);
    expect(await getBusinessScope()).toEqual({ slugs: [slugs[0], slugs[2]], name: "Your businesses" });
    h.jar.set(BUSINESS_COOKIE, slugs[1]); // not theirs
    expect(await getBusinessScope()).toEqual({ slugs: [slugs[0], slugs[2]], name: "Your businesses" });
    h.jar.set(BUSINESS_COOKIE, slugs[2]); // theirs (positive control)
    expect(await getBusinessScope()).toEqual({ slug: slugs[2], name: "Foods" });
  });

  it("is their one business when they have only one", async () => {
    await signInAs([slugs[1]]);
    expect(await getBusinessScope()).toEqual({ slug: slugs[1], name: "Toiletries" });
  });

  it("is the choice for a person with all businesses", async () => {
    await signInAs(null);
    h.jar.set(BUSINESS_COOKIE, slugs[0]);
    expect(await getBusinessScope()).toEqual({ slug: slugs[0], name: "Salt" });
  });
});
