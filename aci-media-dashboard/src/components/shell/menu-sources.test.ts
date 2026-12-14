import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Person } from "@/auth/access";

// The Source Excel entries of a page's Download menu: never for a person limited to some businesses (spec decision 5).
const h = vi.hoisted(() => ({ person: { kind: "visitor" } as Person, calls: [] as unknown[][] }));
vi.mock("@/auth/access", async (o) => ({ ...(await o<typeof import("@/auth/access")>()), getPerson: async () => h.person }));
vi.mock("@/store/client", () => ({ getStore: async () => "store" }));
vi.mock("@/server/download/sources", () => ({
  pageSources: async (...args: unknown[]) => { h.calls.push(args); return [{ dataset: "fy", fileName: "FY.xlsx", edited: false }]; },
}));

const { getMenuSources } = await import("./menu-sources");
const staff = (businesses: string[] | null): Person =>
  ({ kind: "staff", id: "ACI-1", name: "Rahim", role: "viewer", sections: ["spend"], businesses, brands: null, mustChange: false });
const SCOPE = { slugs: ["salt"], name: "Your businesses" };

beforeEach(() => { h.calls = []; });

describe("getMenuSources", () => {
  it("lists the files, under the page's scope, for the admin, a visitor and a person with all businesses", async () => {
    for (const p of [{ kind: "admin" } as const, { kind: "visitor" } as const, staff(null)]) {
      h.person = p;
      h.calls = [];
      expect(await getMenuSources("fy-spend", {}, { slug: "salt", name: "Salt" })).toHaveLength(1);
      expect(h.calls).toEqual([["store", "fy-spend", {}, { slug: "salt", name: "Salt" }]]);
    }
  });

  it("lists none for a person limited to some businesses, and never reads them", async () => {
    h.person = staff(["salt"]);
    expect(await getMenuSources("fy-spend", {}, SCOPE)).toEqual([]);
    expect(await getMenuSources("channel-digital", {}, null)).toEqual([]);
    expect(h.calls).toEqual([]);
  });
});
