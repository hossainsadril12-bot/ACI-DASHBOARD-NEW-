import { describe, expect, it } from "vitest";
import { brandInScope, hasBrandLimit, inScope, isOneBusiness, rowInScope, scopeText, YOUR_BUSINESSES, type BusinessScope } from "./business-scope";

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
  it("isOneBusiness: true only for one business", () => {
    expect(isOneBusiness({ slug: "salt", name: "Salt" })).toBe(true);
    expect(isOneBusiness({ slugs: ["salt"], name: YOUR_BUSINESSES })).toBe(false);
    expect(isOneBusiness(null)).toBe(false);
  });
  it("scopeText reads mid-sentence: all businesses, the one name, or your businesses", () => {
    expect(scopeText(null)).toBe("all businesses");
    expect(scopeText({ slug: "salt", name: "Salt" })).toBe("Salt");
    expect(scopeText({ slugs: ["salt", "hygiene"], name: YOUR_BUSINESSES })).toBe("your businesses");
  });
});

describe("brand limits", () => {
  // Toiletries limited to brands 1 and 2; Hygiene with all its brands.
  const SET: BusinessScope = { slugs: ["toiletries", "hygiene"], name: YOUR_BUSINESSES, brands: { toiletries: [1, 2] } };

  it("a business with a list shows only its brands; an unknown brand (no id) is hidden", () => {
    expect(brandInScope(SET, "toiletries", 1)).toBe(true);
    expect(brandInScope(SET, "toiletries", 3)).toBe(false);
    expect(brandInScope(SET, "toiletries", null)).toBe(false);
    expect(brandInScope(SET, "toiletries", undefined)).toBe(false);
  });
  it("a business without a list, and a scope without limits, show every brand", () => {
    expect(brandInScope(SET, "hygiene", 9)).toBe(true);
    expect(brandInScope(SET, "hygiene", null)).toBe(true);
    expect(brandInScope(null, "toiletries", null)).toBe(true);
    expect(brandInScope({ slug: "toiletries", name: "Toiletries" }, "toiletries", 3)).toBe(true);
  });
  it("only a business's own key is a limit, never an inherited one", () => {
    expect(hasBrandLimit(SET, "toiletries")).toBe(true);
    expect(hasBrandLimit(SET, "hygiene")).toBe(false);
    expect(hasBrandLimit(SET, "__proto__")).toBe(false);
    expect(hasBrandLimit(SET, "constructor")).toBe(false);
    expect(hasBrandLimit(SET, null)).toBe(false);
    expect(brandInScope({ ...SET, brands: {} }, "constructor", 1)).toBe(true);
  });
  it("rowInScope needs both: the business in the scope and the brand in its list", () => {
    expect(rowInScope(SET, "toiletries", 2)).toBe(true);
    expect(rowInScope(SET, "toiletries", 3)).toBe(false);
    expect(rowInScope(SET, "foods", 1)).toBe(false);
    expect(rowInScope(SET, null, 1)).toBe(false);
    expect(rowInScope(SET, "hygiene", null)).toBe(true);
    expect(rowInScope(null, null, null)).toBe(true);
  });
  it("the one-business scope keeps the limit", () => {
    const one: BusinessScope = { slug: "toiletries", name: "Toiletries", brands: { toiletries: [1] } };
    expect(isOneBusiness(one)).toBe(true);
    expect(rowInScope(one, "toiletries", 1)).toBe(true);
    expect(rowInScope(one, "toiletries", 2)).toBe(false);
    expect(scopeText(one)).toBe("Toiletries");
  });
});
