import { describe, expect, it } from "vitest";
import { createTestStore } from "@/store/test-store";
import { DOWNLOAD_PAGE_IDS, buildReport, isDownloadPage, queryToSearchParams, registerBuilders } from "./pages";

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

describe("queryToSearchParams", () => {
  it("gives a single value as a string, as Next does", () => {
    expect(queryToSearchParams(new URLSearchParams("fy=2027&metric=cost"))).toEqual({ fy: "2027", metric: "cost" });
  });
  it("gives only a repeated key as an array, in order", () => {
    expect(queryToSearchParams(new URLSearchParams("fy=2027&fy=2026&a=1"))).toEqual({ fy: ["2027", "2026"], a: "1" });
  });
  it("keeps an empty value as an empty string and gives {} for no query", () => {
    expect(queryToSearchParams(new URLSearchParams("fy="))).toEqual({ fy: "" });
    expect(queryToSearchParams(new URLSearchParams(""))).toEqual({});
  });
  it("has no key that was not sent", () => {
    expect("fy" in queryToSearchParams(new URLSearchParams("a=1"))).toBe(false);
  });
});
