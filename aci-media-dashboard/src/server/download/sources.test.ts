import { describe, expect, it } from "vitest";
import { createTestStore } from "@/store/test-store";
import { publishVersion } from "@/store/datasets";
import { isSourceKey, pageSources } from "./sources";

const pub = (datasetKey: string, file?: string) =>
  ({ datasetKey, kind: datasetKey.split(":")[0], label: "L", source: file ? "upload" : "manual", summary: {}, data: {}, file: file ? { name: file, bytes: Buffer.from("PK") } : undefined }) as const;

describe("isSourceKey", () => {
  it("accepts the known families", () => {
    for (const k of ["fy", "calendar", "channel", "billing", "billboard", "ooh-sites", "atl:Savlon Soap", "digital:salt"]) expect(isSourceKey(k)).toBe(true);
  });
  it("refuses anything else", () => {
    for (const k of ["../fy", "atl:", "x:y", "atl:" + "a".repeat(101), "atl:a\u0001b", "atl:a/b", "atl:a\\b", "fy ", "FY", "spend"]) expect(isSourceKey(k)).toBe(false);
  });
  it("refuses keys longer than 200 characters", () => {
    expect(isSourceKey("atl:" + "a".repeat(100))).toBe(true);
    expect(isSourceKey("x".repeat(201))).toBe(false);
  });
});

describe("pageSources", () => {
  async function seeded() {
    const store = await createTestStore();
    await publishVersion(store, pub("fy", "fy.xlsx"));
    await publishVersion(store, pub("channel"));
    await publishVersion(store, pub("atl:Savlon Soap", "savlon.xlsx"));
    await publishVersion(store, pub("atl:Lux", "lux.xlsx"));
    return store;
  }
  it("home lists fy and the atl keys", async () => {
    const r = await pageSources(await seeded(), "home", {});
    expect(r.map((x) => x.dataset)).toEqual(["fy", "atl:Lux", "atl:Savlon Soap"]);
    expect(r[0]).toEqual({ dataset: "fy", fileName: "fy.xlsx", edited: false });
  });
  it("channel pages give a greyed channel item", async () => {
    expect(await pageSources(await seeded(), "channel-digital", {})).toEqual([{ dataset: "channel", fileName: null, edited: false }]);
  });
  it("atl puts atlFirst first", async () => {
    const r = await pageSources(await seeded(), "atl", { atlFirst: "Savlon Soap" });
    expect(r.map((x) => x.dataset)).toEqual(["atl:Savlon Soap", "atl:Lux"]);
  });
  it("ooh with no ooh-sites dataset is empty", async () => {
    expect(await pageSources(await seeded(), "ooh", {})).toEqual([]);
  });
  it("digital pages follow the given slugs and skip inactive ones", async () => {
    const store = await seeded();
    await publishVersion(store, pub("digital:salt", "salt.xlsx"));
    expect((await pageSources(store, "influencer", { digitalBusinesses: ["salt", "none"] })).map((x) => x.dataset)).toEqual(["digital:salt"]);
    expect((await pageSources(store, "digital-performance", { digitalBusinesses: null })).map((x) => x.dataset)).toEqual(["digital:salt"]);
  });
});
