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

async function expectRefused(res: Response | null, status: number, message: string) {
  expect(res).not.toBeNull();
  expect(res!.status).toBe(status);
  expect(res!.headers.get("cache-control")).toBe("no-store");
  expect(await res!.text()).toBe(message);
}

describe("routeGate", () => {
  it("lets a visitor through when sign-in is not required, and refuses with 401 when it is", async () => {
    expect(await routeGate("/atl")).toBeNull();
    await setRequireSignIn(h.store, true);
    await expectRefused(await routeGate("/atl"), 401, "Please sign in.");
  });

  it("lets the admin through everywhere, also with Require sign-in on", async () => {
    await setRequireSignIn(h.store, true);
    await signInAsAdmin(h.store, h.jar);
    for (const p of ["/atl", "/billing", "/data-entry", "/businesses"]) expect(await routeGate(p)).toBeNull();
  });

  it("lets a person open their own section only", async () => {
    await signInAsStaff(h.store, h.jar, { role: "viewer", sections: ["campaign"] });
    expect(await routeGate("/atl")).toBeNull();
    await expectRefused(await routeGate("/billing/overview"), 403, "You do not have access to this page.");
    await expectRefused(await routeGate("/billing"), 403, "You do not have access to this page.");
  });

  it("passes when any one of several pages is open to the person", async () => {
    await signInAsStaff(h.store, h.jar, { role: "viewer", sections: ["spend"] });
    expect(await routeGate(["/", "/fy-spend"])).toBeNull();
    await expectRefused(await routeGate(["/", "/atl"]), 403, "You do not have access to this page.");
    await expectRefused(await routeGate([]), 403, "You do not have access to this page.");
  });

  it("refuses a person who must set their own password first", async () => {
    await signInAsStaff(h.store, h.jar, { role: "editor", sections: ["campaign"], mustChange: true });
    await expectRefused(await routeGate("/atl"), 403, "Please set your own password first.");
  });

  it("treats a switched-off person as a visitor", async () => {
    await setRequireSignIn(h.store, true);
    await signInAsStaff(h.store, h.jar, { role: "viewer", sections: ["campaign"], active: false });
    await expectRefused(await routeGate("/atl"), 401, "Please sign in.");
  });
});
