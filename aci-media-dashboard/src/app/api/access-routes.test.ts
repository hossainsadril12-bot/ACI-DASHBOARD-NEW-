import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Store } from "@/store/client";
import { createTestStore } from "@/store/test-store";

// The export, sample and template downloads follow the page rules: refused for whoever may not open the page behind them.

const h = vi.hoisted(() => ({ store: undefined as unknown as Store, jar: new Map<string, string>() }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: (n: string) => (h.jar.has(n) ? { name: n, value: h.jar.get(n)! } : undefined) }) }));
vi.mock("@/store/client", async (o) => ({ ...(await o<typeof import("@/store/client")>()), getStore: async () => h.store }));
vi.mock("@/db/client", () => ({ getDb: () => ({}) }));
vi.mock("@/server/export", async (o) => ({
  ...(await o<typeof import("@/server/export")>()),
  billsWorkbook: async () => new Uint8Array([80, 75]),
  spendWorkbook: async () => new Uint8Array([80, 75]),
}));

const bills = await import("./export/bills/route");
const spend = await import("./export/spend/route");
const samples = await import("./samples/[kind]/route");
const templates = await import("./templates/[kind]/route");
const { setRequireSignIn } = await import("@/store/staff");
const { signInAsAdmin, signInAsStaff } = await import("@/auth/test-people");

const ALL = ["home", "campaign", "plan", "spend", "channel", "billing"] as const;
const kind = { params: Promise.resolve({ kind: "spend" }) };
const ROUTES = {
  "export bills": () => bills.GET(new Request("http://x/api/export/bills")),
  "export spend": () => spend.GET(new Request("http://x/api/export/spend")),
  samples: () => samples.GET(new Request("http://x/api/samples/spend"), kind),
  templates: () => templates.GET(new Request("http://x/api/templates/spend"), kind),
};
type Name = keyof typeof ROUTES;
const NAMES = Object.keys(ROUTES) as Name[];
const DATA_ENTRY: Name[] = ["samples", "templates"];

beforeEach(async () => { h.store = await createTestStore(); h.jar.clear(); });

async function statusOf(name: Name) {
  const res = await ROUTES[name]();
  return { status: res.status, text: res.status === 200 ? "" : await res.text() };
}

describe.each(NAMES)("GET %s", (name) => {
  it("serves a visitor while sign-in is not required, and 401s once it is", async () => {
    expect((await statusOf(name)).status).toBe(200);
    await setRequireSignIn(h.store, true);
    expect(await statusOf(name)).toEqual({ status: 401, text: "Please sign in." });
  });
  it("serves the admin, also with Require sign-in on", async () => {
    await setRequireSignIn(h.store, true);
    await signInAsAdmin(h.store, h.jar);
    expect((await statusOf(name)).status).toBe(200);
  });
  it("refuses a viewer who has every section", async () => {
    await signInAsStaff(h.store, h.jar, { role: "viewer", sections: [...ALL] });
    expect(await statusOf(name)).toEqual({ status: 403, text: "You do not have access to this page." });
  });
  it(DATA_ENTRY.includes(name) ? "serves an editor" : "refuses an editor (an old page)", async () => {
    await signInAsStaff(h.store, h.jar, { role: "editor", sections: [...ALL] });
    expect((await statusOf(name)).status).toBe(DATA_ENTRY.includes(name) ? 200 : 403);
  });
  it("refuses an editor who must set their own password", async () => {
    await signInAsStaff(h.store, h.jar, { role: "editor", sections: [...ALL], mustChange: true });
    expect(await statusOf(name)).toEqual({ status: 403, text: "Please set your own password first." });
  });
});
