import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Person } from "@/auth/access";
import type { Store } from "@/store/client";
import { createTestStore } from "@/store/test-store";

// Sign in, and an address with a dot (which the proxy skips), show the page frame to a visitor who may read nothing.
const h = vi.hoisted(() => ({ store: undefined as unknown as Store, person: { kind: "visitor" } as Person }));
vi.mock("next/server", async (o) => ({ ...(await o<typeof import("next/server")>()), connection: async () => {} }));
vi.mock("@/store/client", async (o) => ({ ...(await o<typeof import("@/store/client")>()), getStore: async () => h.store }));
vi.mock("@/auth/access", async (o) => ({ ...(await o<typeof import("@/auth/access")>()), getPerson: async () => h.person }));
vi.mock("@/store/datasets", async (o) => ({
  ...(await o<typeof import("@/store/datasets")>()),
  listActiveVersions: async () => [{ datasetKey: "fy", kind: "fy", label: "fy", fileName: null, createdAt: new Date("2026-10-27T05:00:00Z"), source: "upload" }],
}));

const { DataUpdatedLine } = await import("./data-updated-line");
const { setRequireSignIn } = await import("@/store/staff");
const LINE = "Data updated: FY spend 27 Oct 2026";
const renderFor = async (person: Person) => {
  h.person = person;
  return renderToStaticMarkup(await DataUpdatedLine());
};

beforeEach(async () => {
  vi.stubEnv("REQUIRE_SIGN_IN", "");
  h.store = await createTestStore();
});
afterEach(() => {
  vi.unstubAllEnvs();
  h.store.$client.close();
});

describe("DataUpdatedLine", () => {
  it("shows a visitor nothing when the setting requires sign-in", async () => {
    await setRequireSignIn(h.store, true);
    expect(await renderFor({ kind: "visitor" })).toBe("");
  });
  it("shows a visitor nothing when the server requires sign-in", async () => {
    vi.stubEnv("REQUIRE_SIGN_IN", "1");
    expect(await renderFor({ kind: "visitor" })).toBe("");
  });
  it("shows the line to a visitor when sign-in is not required, and to the admin always", async () => {
    expect(await renderFor({ kind: "visitor" })).toContain(LINE);
    vi.stubEnv("REQUIRE_SIGN_IN", "1");
    expect(await renderFor({ kind: "admin" })).toContain(LINE);
  });
});
