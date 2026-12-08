import { describe, expect, it } from "vitest";
import { BUSINESS_ITEM } from "./business-filter-control";

describe("Business filter dropdown items", () => {
  const cls = BUSINESS_ITEM.split(/\s+/);

  it("are 36 px tall", () => {
    expect(cls).toContain("min-h-9");
  });

  it("keep a hover tint, since the menu does not highlight on hover", () => {
    expect(cls).toContain("hover:bg-accent");
    expect(cls).toContain("hover:text-accent-foreground");
  });
});
