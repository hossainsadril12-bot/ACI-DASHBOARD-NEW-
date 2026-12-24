import { prerender } from "react-dom/static";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Store } from "@/store/client";
import { createTestStore } from "@/store/test-store";

const h = vi.hoisted(() => ({ store: undefined as unknown as Store, jar: new Map<string, string>(), search: {} as Record<string, string> }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: (n: string) => (h.jar.has(n) ? { name: n, value: h.jar.get(n)! } : undefined) }) }));
vi.mock("next/server", () => ({ connection: async () => {} }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh() {}, push() {} }), useSearchParams: () => new URLSearchParams(h.search) }));
vi.mock("@/store/client", async (o) => ({ ...(await o<typeof import("@/store/client")>()), getStore: async () => h.store }));

const { default: PlanPage } = await import("./page");
const { SECTION_KEYS } = await import("@/auth/sections");
const { signInAsAdmin, signInAsStaff } = await import("@/auth/test-people");
const { createBrand, createBusiness, setBrandHidden } = await import("@/store/catalog");
const { createCampaign, setBudget } = await import("@/store/plan");

// The page is an async server component, so `prerender` waits for its Suspense boundary.
async function page(search: Record<string, string> = {}): Promise<string> {
  h.search = search;
  const { prelude } = await prerender(<PlanPage searchParams={Promise.resolve({ month: "2026-10", ...search })} />);
  return new Response(prelude).text();
}

let soap: number;
let salt: number;

beforeEach(async () => {
  h.store = await createTestStore();
  h.jar.clear();
  await createBusiness(h.store, "Toiletries");
  soap = (await createBrand(h.store, "toiletries", "Savlon Soap")).id;
  salt = (await createBrand(h.store, "toiletries", "Pure Salt")).id;
  for (const [brandId, name] of [[soap, "Soap burst"], [salt, "Salt burst"]] as const) {
    await createCampaign(h.store, { brandId, name, startDate: "2026-10-01", endDate: "2026-10-31", status: "planned", lines: [{ channel: "TV", plannedAmount: 1_000_000 }] });
  }
  await setBudget(h.store, { brandId: soap, month: "2026-10", amount: 2_000_000, reason: "Puja push" });
});

describe("the Plan page", () => {
  it("draws the month's campaigns and budgets from the store, without the old upload panel", async () => {
    const html = await page();
    for (const text of ["October 2026", "Soap burst", "Salt burst", "Puja push", "2.00", "No spend data yet"]) expect(html).toContain(text);
    expect(html).not.toContain('type="file"');
    expect(await page({ month: "2026-12" })).toContain("No campaigns this month");
  });

  it("shows one brand when the address picks it, and all for a hidden one", async () => {
    const one = await page({ brand: String(soap) });
    expect(one).toContain("Soap burst");
    expect(one).not.toContain("Salt burst");
    await setBrandHidden(h.store, soap, true);
    const all = await page({ brand: String(soap) });
    expect(all).toContain("Salt burst");
    expect(all).not.toMatch(/Soap burst|Savlon Soap|Puja push/);
  });

  it.each<[string, boolean, () => Promise<void>]>([
    ["a visitor", true, async () => {}],
    ["a viewer", false, () => signInAsStaff(h.store, h.jar, { role: "viewer", sections: [...SECTION_KEYS] })],
    ["an editor", false, () => signInAsStaff(h.store, h.jar, { role: "editor", sections: [...SECTION_KEYS] })],
  ])("%s reads it without any edit control; only a visitor is sent to Sign in", async (_who, visitor, signIn) => {
    await signIn();
    const html = await page({ new: "campaign" });
    expect(html).toContain("Soap burst");
    expect(html).not.toMatch(/Add campaign|Set budget|Budget amount|<button[^>]*>Soap burst/);
    expect(html).toContain("Only the admin can edit the plan.");
    expect(html.includes("Sign in to edit.")).toBe(visitor);
    expect(html.includes('href="/sign-in"')).toBe(visitor);
  });

  it("the admin gets the edit controls (positive control)", async () => {
    await signInAsAdmin(h.store, h.jar);
    const html = await page();
    expect(html).toContain("Add campaign");
    expect(html).toContain('aria-label="Budget amount"');
    expect(html).toMatch(/<button[^>]*>Soap burst/);
  });
});
