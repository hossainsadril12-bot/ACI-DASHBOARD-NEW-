import { describe, expect, it } from "vitest";
import { inScope, YOUR_BUSINESSES, type BusinessScope } from "./business-scope";

describe("business-scope", () => {
  it("null (all businesses) lets every row through, known or not", () => {
    expect(inScope(null, "salt")).toBe(true);
    expect(inScope(null, null)).toBe(true);
    expect(inScope(null, undefined)).toBe(true);
  });
  it("one business: only its slug", () => {
    const one: BusinessScope = { slug: "salt", name: "Salt" };
    expect(inScope(one, "salt")).toBe(true);
    expect(inScope(one, "toiletries")).toBe(false);
    expect(inScope(one, null)).toBe(false);
  });
  it("a set: only its slugs; an unknown business is hidden", () => {
    const set: BusinessScope = { slugs: ["salt", "hygiene"], name: YOUR_BUSINESSES };
    expect(inScope(set, "salt")).toBe(true);
    expect(inScope(set, "hygiene")).toBe(true);
    expect(inScope(set, "toiletries")).toBe(false);
    expect(inScope(set, null)).toBe(false);
    expect(inScope(set, undefined)).toBe(false);
    expect(inScope(set, "")).toBe(false);
  });
  it("an empty set shows nothing", () => {
    expect(inScope({ slugs: [], name: YOUR_BUSINESSES }, "salt")).toBe(false);
  });
  it("the set's name", () => {
    expect(YOUR_BUSINESSES).toBe("Your businesses");
  });
});
