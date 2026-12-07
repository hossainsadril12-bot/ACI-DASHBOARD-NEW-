import { describe, expect, it } from "vitest";
import { createTestStore } from "@/store/test-store";
import { DOWNLOAD_PAGE_IDS, buildReport, isDownloadPage, registerBuilders } from "./pages";

const ctx = async () => ({ store: await createTestStore(), business: null, query: new URLSearchParams(), today: "2026-12-07" });

describe("download pages", () => {
  it("accepts all 14 ids and refuses anything else", () => {
    expect(DOWNLOAD_PAGE_IDS).toHaveLength(14);
    for (const id of DOWNLOAD_PAGE_IDS) expect(isDownloadPage(id)).toBe(true);
    for (const bad of ["ooh/../x", "OOH", "", "ooh ", "__proto__", "constructor", "toString"]) expect(isDownloadPage(bad)).toBe(false);
  });
  it("has a builder slot for every page and gives null for a page not built yet", async () => {
    expect(Object.keys(registerBuilders()).sort()).toEqual([...DOWNLOAD_PAGE_IDS].sort());
    expect(await buildReport("home", await ctx())).toBeNull();
  });
});
