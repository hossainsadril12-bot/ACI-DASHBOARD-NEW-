import { describe, expect, it } from "vitest";
import { brandBusinessPairs, brandParts, businessFromPairs, siteBusiness } from "./business";

// A catalog stub: brands by any of their names (lower-cased) → business slug.
const BRANDS: Record<string, string> = {
  "aci pure salt": "salt", "freedom sanitary napkin": "hygiene", "twinkle baby diaper": "hygiene",
  "twinkle baby dipaer": "hygiene", // a same-as name for his typo
  "savlon soap": "toiletries",
};
const catalog = {
  businesses: [{ slug: "toiletries", name: "Toiletries", hidden: false, names: [] }, { slug: "hygiene", name: "Hygiene", hidden: false, names: [] }, { slug: "salt", name: "Salt", hidden: false, names: [] }],
  brandOf: (n: string) => (BRANDS[n.trim().toLowerCase()] ? { id: 1, name: n, businessSlug: BRANDS[n.trim().toLowerCase()], hidden: false, names: [] } : null),
};

describe("site business", () => {
  it("splits brand text on slashes and line breaks", () => {
    expect(brandParts("Twinkle Baby Dipaer/\nFreedom Sanitary Napkin/\nSavlon Respect Adult Diaper")).toEqual(["Twinkle Baby Dipaer", "Freedom Sanitary Napkin", "Savlon Respect Adult Diaper"]);
    expect(brandParts("  ")).toEqual([]);
  });
  it("takes the first brand found on the list, same-as names included", () => {
    expect(siteBusiness("ACI Pure Salt", catalog)).toEqual({ slug: "salt", name: "Salt" });
    expect(siteBusiness("Unknown / Twinkle Baby Dipaer / Savlon Soap", catalog)).toEqual({ slug: "hygiene", name: "Hygiene" });
  });
  it("never guesses: no brand on the list means no business", () => {
    expect(siteBusiness("Savlon All Brand", catalog)).toBeNull();
    expect(siteBusiness("", catalog)).toBeNull();
  });
});

describe("brand lookup for the browser", () => {
  // Every name of every brand, as the store's catalog lists them; "Gone Brand" points at a business that isn't there.
  const brands = [
    { name: "ACI Pure Salt", businessSlug: "salt", names: ["ACI Pure Salt"] },
    { name: "Twinkle Baby Diaper", businessSlug: "hygiene", names: ["Twinkle Baby Diaper", "Twinkle Baby Dipaer"] },
    { name: "Freedom Sanitary Napkin", businessSlug: "hygiene", names: ["Freedom Sanitary Napkin"] },
    { name: "Savlon Soap", businessSlug: "toiletries", names: ["Savlon Soap"] },
    { name: "Gone Brand", businessSlug: "gone", names: ["Gone Brand"] },
  ];
  const pairs = brandBusinessPairs({ brands, businesses: catalog.businesses });

  it("pairs each normalised brand name with its business name, same-as names included", () => {
    expect(pairs).toContainEqual(["twinkle baby dipaer", "Hygiene"]);
    expect(pairs).toContainEqual(["aci pure salt", "Salt"]);
    expect(pairs.some(([n]) => n === "gone brand")).toBe(false);
  });

  it("finds the same business as siteBusiness, for any brand text", () => {
    const map = new Map(pairs);
    for (const t of ["ACI Pure Salt", "  aci   PURE salt ", "Unknown / Twinkle Baby Dipaer / Savlon Soap", "Savlon All Brand", "", "Gone Brand / Savlon Soap"]) {
      expect(businessFromPairs(t, map), t).toBe(siteBusiness(t, catalog)?.name ?? null);
    }
  });
});
