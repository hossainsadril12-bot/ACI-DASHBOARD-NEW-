import { describe, expect, it } from "vitest";
import { buttonVariants } from "./button";

describe("buttonVariants", () => {
  it("gives outline and secondary the secondary-foreground text, the same gray-800 in light and light text in dark", () => {
    for (const variant of ["outline", "secondary"] as const) {
      const cls = buttonVariants({ variant }).split(/\s+/);
      expect(cls, variant).toContain("text-secondary-foreground");
      expect(cls, variant).not.toContain("text-gray-800");
      expect(cls.filter((c) => c.startsWith("dark:text-")), variant).toEqual([]);
    }
  });
});
