import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Store } from "@/store/client";
import { createTestStore } from "@/store/test-store";

// 7.1 checks the admin in the page itself, not only in the proxy: anyone else gets the refusal and no data at all.
const h = vi.hoisted(() => ({ store: undefined as unknown as Store, jar: new Map<string, string>() }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: (n: string) => (h.jar.has(n) ? { name: n, value: h.jar.get(n)! } : undefined) }) }));
vi.mock("next/server", () => ({ connection: async () => {} }));
vi.mock("@/store/client", async (o) => ({ ...(await o<typeof import("@/store/client")>()), getStore: async () => h.store }));
vi.mock("./actions", () => ({
  addPersonAction: vi.fn(), editPersonAction: vi.fn(), setPersonActiveAction: vi.fn(), givePasswordAction: vi.fn(), setRequireSignInAction: vi.fn(),
}));

const { UsersContent } = await import("./users-content");
const { SESSION_COOKIE, createSession } = await import("@/auth/session");
const { createStaff } = await import("@/store/staff");

const opened: Store[] = [];
afterAll(() => { for (const s of opened.splice(0)) s.$client.close(); });

const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
const render = async () => text(renderToStaticMarkup(await UsersContent()));
const REFUSAL = "Only the admin can open User Settings.";

beforeEach(async () => {
  h.store = await createTestStore();
  opened.push(h.store);
  h.jar.clear();
  await createStaff(h.store, { id: "ACI-101", name: "Rahim Uddin", password: "first-password-1", role: "editor", sections: ["home"], businesses: null }, "admin");
  await h.store.$client.execute("UPDATE staff SET must_change = 0");
});

describe("UsersContent (7.1)", () => {
  it("shows the admin the switch and the people (positive control)", async () => {
    h.jar.set(SESSION_COOKIE, (await createSession(h.store)).token);
    const html = await render();
    expect(html).toContain("Require sign-in");
    expect(html).toContain("ACI-101 Rahim Uddin");
    expect(html).not.toContain(REFUSAL);
  });

  it("tells the admin when the server requires sign-in", async () => {
    const NOTE = "This server requires sign-in, so it stays on.";
    h.jar.set(SESSION_COOKIE, (await createSession(h.store)).token);
    expect(await render()).not.toContain(NOTE); // positive control
    vi.stubEnv("REQUIRE_SIGN_IN", "1");
    try {
      expect(await render()).toContain(NOTE);
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("lists a brand-limited person with their brand count", async () => {
    const { createBusiness, createBrand } = await import("@/store/catalog");
    const { slug } = await createBusiness(h.store, "Salt");
    const { id } = await createBrand(h.store, slug, "Pure Salt");
    await createStaff(h.store, { id: "ACI-102", name: "Karim", password: "first-password-1", role: "viewer", sections: ["home"], businesses: [slug], brands: { [slug]: [id] } }, "admin");
    h.jar.set(SESSION_COOKIE, (await createSession(h.store)).token);
    expect(await render()).toContain("ACI-102 Karim Viewer Home Salt 1 brand");
  });

  it("shows a visitor only the refusal and a Sign in link", async () => {
    const html = await render();
    expect(html).toBe(`${REFUSAL} Sign in as the admin to add people or change their access. Sign in`);
  });

  it("shows a signed-in person only the refusal, never the list", async () => {
    h.jar.set(SESSION_COOKIE, (await createSession(h.store, new Date(), "ACI-101")).token);
    const html = await render();
    expect(html).toContain(REFUSAL);
    expect(html).not.toContain("Rahim Uddin");
    expect(html).not.toContain("Require sign-in");
  });
});
