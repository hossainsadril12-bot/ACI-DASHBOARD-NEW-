import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Store } from "@/store/client";
import { createTestStore } from "@/store/test-store";
import { setRequireSignIn } from "@/store/staff";
import { signInAsAdmin, signInAsStaff } from "@/auth/test-people";

const h = vi.hoisted(() => ({ store: undefined as unknown as Store, jar: new Map<string, string>() }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: (n: string) => (h.jar.has(n) ? { name: n, value: h.jar.get(n)! } : undefined) }) }));
vi.mock("@/store/client", async (o) => ({ ...(await o<typeof import("@/store/client")>()), getStore: async () => h.store }));

const { routeGate } = await import("./route-access");

beforeEach(async () => { h.store = await createTestStore(); h.jar.clear(); });

type G = Awaited<ReturnType<typeof routeGate>>;
async function expectRefused(g: G, status: number, message: string) {
  const res = g.refused;
  expect(res).not.toBeNull();
  expect(g.person).toBeUndefined();
  expect(res!.status).toBe(status);
  expect(res!.headers.get("cache-control")).toBe("no-store");
  expect(await res!.text()).toBe(message);
}
const passed = (g: G) => g.refused === null;

describe("routeGate", () => {
  it("lets a visitor through when sign-in is not required, and refuses with 401 when it is", async () => {
    expect(passed(await routeGate("/atl"))).toBe(true);
    await setRequireSignIn(h.store, true);
    await expectRefused(await routeGate("/atl"), 401, "Please sign in.");
  });

  it("lets the admin through everywhere, also with Require sign-in on", async () => {
    await setRequireSignIn(h.store, true);
    await signInAsAdmin(h.store, h.jar);
    for (const p of ["/atl", "/billing/overview", "/data-entry", "/businesses"]) expect(passed(await routeGate(p))).toBe(true);
  });

  it("lets a person open their own section only", async () => {
    await signInAsStaff(h.store, h.jar, { role: "viewer", sections: ["campaign"] });
    expect(passed(await routeGate("/atl"))).toBe(true);
    await expectRefused(await routeGate("/billing/overview"), 403, "You do not have access to this page.");
    await expectRefused(await routeGate("/billing"), 403, "You do not have access to this page.");
  });

  it("passes when any one of several pages is open to the person", async () => {
    await signInAsStaff(h.store, h.jar, { role: "viewer", sections: ["spend"] });
    expect(passed(await routeGate(["/", "/fy-spend"]))).toBe(true);
    await expectRefused(await routeGate(["/", "/atl"]), 403, "You do not have access to this page.");
    await expectRefused(await routeGate([]), 403, "You do not have access to this page.");
  });

  it("refuses a person who must set their own password first", async () => {
    await signInAsStaff(h.store, h.jar, { role: "editor", sections: ["campaign"], mustChange: true });
    await expectRefused(await routeGate("/atl"), 403, "Please set your own password first.");
  });

  it("hands back the person it checked, so a route need not read the session again", async () => {
    expect((await routeGate("/atl")).person).toEqual({ kind: "visitor" });
    await signInAsAdmin(h.store, h.jar);
    expect((await routeGate("/atl")).person).toEqual({ kind: "admin" });
    h.jar.clear();
    await signInAsStaff(h.store, h.jar, { role: "viewer", sections: ["campaign"] });
    expect((await routeGate("/atl")).person).toMatchObject({ kind: "staff", id: "ACI-1", sections: ["campaign"] });
  });

  it("treats a switched-off person as a visitor", async () => {
    await setRequireSignIn(h.store, true);
    await signInAsStaff(h.store, h.jar, { role: "viewer", sections: ["campaign"], active: false });
    await expectRefused(await routeGate("/atl"), 401, "Please sign in.");
  });
});
