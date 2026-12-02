import { describe, expect, it } from "vitest";
import { brandParts, siteBusiness } from "./business";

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
