import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Store } from "@/store/client";
import { createTestStore } from "@/store/test-store";
import { publishVersion } from "@/store/datasets";
import { applyCatalogChanges, setAtlHidden } from "@/store/catalog";

const h = vi.hoisted(() => ({ store: undefined as unknown as Store }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }) }));
vi.mock("@/store/client", async (o) => ({ ...(await o<typeof import("@/store/client")>()), getStore: async () => h.store }));

const { GET } = await import("./route");
const { resetNamedRateLimiters } = await import("@/server/rate-limit");
const call = (dataset: string, ip = "1.1.1.1") =>
  GET(new Request("http://x/api/download/source/x", { headers: { "x-forwarded-for": ip } }), { params: Promise.resolve({ dataset }) });

beforeEach(async () => { h.store = await createTestStore(); resetNamedRateLimiters(); });

describe("GET /api/download/source/:dataset", () => {
  it("gives a signed-out viewer the exact original bytes with safe headers", async () => {
    await publishVersion(h.store, { datasetKey: "atl:Savlon Soap", kind: "atl", label: "L", source: "upload", summary: {}, data: {}, file: { name: "Savlon.xlsx", bytes: Buffer.from("PKabc") } });
    const res = await call("atl:Savlon Soap");
    expect(res.status).toBe(200);
    expect(Buffer.from(await res.arrayBuffer()).toString()).toBe("PKabc");
    expect(res.headers.get("content-type")).toBe("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    expect(res.headers.get("content-disposition")).toContain('filename="Savlon.xlsx"');
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
  });
  it("never serves a file of a different dataset", async () => {
    await publishVersion(h.store, { datasetKey: "fy", kind: "fy", label: "L", source: "upload", summary: {}, data: {}, file: { name: "fy.xlsx", bytes: Buffer.from("FY") } });
    await publishVersion(h.store, { datasetKey: "calendar", kind: "calendar", label: "L", source: "manual", summary: {}, data: {} });
    expect((await call("calendar")).status).toBe(404);
  });
  it("404s for a traversal key, an unknown family, and a key outside the allowlist that has a file", async () => {
    await publishVersion(h.store, { datasetKey: "spend", kind: "spend", label: "L", source: "upload", summary: {}, data: {}, file: { name: "s.xlsx", bytes: Buffer.from("S") } });
    for (const k of ["../etc", "x:y", "spend"]) {
      const res = await call(k);
      expect(res.status).toBe(404);
      expect(await res.text()).toBe("Not found.");
    }
  });
  it("404s with a plain message for a known key with no file", async () => {
    const res = await call("fy");
    expect(res.status).toBe(404);
    expect(await res.text()).toBe("No uploaded file for this data yet.");
  });
  it("does not decode the segment a second time", async () => {
    await publishVersion(h.store, { datasetKey: "atl:100%25", kind: "atl", label: "L", source: "upload", summary: {}, data: {}, file: { name: "a.xlsx", bytes: Buffer.from("PK1") } });
    await publishVersion(h.store, { datasetKey: "atl:100%", kind: "atl", label: "L", source: "upload", summary: {}, data: {}, file: { name: "b.xlsx", bytes: Buffer.from("PK2") } });
    expect(Buffer.from(await (await call("atl:100%25")).arrayBuffer()).toString()).toBe("PK1");
  });
  it("404s \"Not found.\" for a key whose ATL category is hidden in the catalog, and serves it again once shown", async () => {
    await h.store.transaction((tx) => applyCatalogChanges(tx, [{ op: "addBusiness", name: "Hygiene" }, { op: "addAtl", name: "Lux", businessSlug: "hygiene", ownBrands: ["Lux"] }]));
    await publishVersion(h.store, { datasetKey: "atl:lux", kind: "atl", label: "L", source: "upload", summary: {}, data: {}, file: { name: "lux.xlsx", bytes: Buffer.from("PKlux") } });
    expect((await call("atl:lux")).status).toBe(200);
    await setAtlHidden(h.store, "lux", true);
    const res = await call("atl:lux");
    expect(res.status).toBe(404);
    expect(await res.text()).toBe("Not found.");
    await setAtlHidden(h.store, "lux", false);
    expect((await call("atl:lux")).status).toBe(200);
  });
  it("500s with a plain message, no stack, when the store fails", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    h.store = { query: () => { throw new Error("db down at C:\secret"); } } as unknown as Store;
    const res = await call("fy");
    expect(res.status).toBe(500);
    expect(await res.text()).toBe("Could not get this file.");
    expect(spy).toHaveBeenCalled();
    spy.mockRestore();
  });
  it("429s on the 121st call in a minute from one IP, not for another IP", async () => {
    for (let i = 0; i < 120; i++) expect((await call("fy")).status).toBe(404);
    const res = await call("fy");
    expect(res.status).toBe(429);
    expect(await res.text()).toBe("Too many downloads. Try again in a minute.");
    expect(Number(res.headers.get("retry-after"))).toBeGreaterThan(0);
    expect((await call("fy", "2.2.2.2")).status).toBe(404);
  });
});
