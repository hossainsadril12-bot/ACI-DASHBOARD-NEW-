import { describe, expect, it } from "vitest";
import { buttonVariants } from "./button";

describe("buttonVariants Delta Navy", () => {
  const variants = ["default", "outline", "secondary", "ghost", "destructive", "link"] as const;
  const sizes = ["default", "xs", "sm", "lg", "icon", "icon-xs", "icon-sm", "icon-lg"] as const;
  it("is 8 px rounded everywhere, never a pill", () => {
    for (const variant of variants) {
      for (const size of sizes) {
        const cls = buttonVariants({ variant, size }).split(/\s+/);
        expect(cls, `${variant}/${size}`).toContain("rounded-lg");
        expect(cls, `${variant}/${size}`).not.toContain("rounded-full");
        expect(cls.join(" "), `${variant}/${size}`).not.toContain("rounded-full");
      }
    }
  });
  it("default is primary with hover and pressed shades", () => {
    const cls = buttonVariants({ variant: "default" }).split(/\s+/);
    for (const c of ["bg-primary", "hover:bg-primary-hover", "active:bg-primary-pressed"]) expect(cls).toContain(c);
  });
  it("has an offset focus ring", () => {
    const cls = buttonVariants().split(/\s+/);
    for (const c of ["focus-visible:ring-2", "focus-visible:ring-ring", "focus-visible:ring-offset-2", "focus-visible:ring-offset-background"]) expect(cls).toContain(c);
  });
  it("outline and secondary are card surfaces with an input border", () => {
    for (const variant of ["outline", "secondary"] as const) {
      const cls = buttonVariants({ variant }).split(/\s+/);
      for (const c of ["border-input", "bg-card", "hover:bg-secondary"]) expect(cls, variant).toContain(c);
    }
  });
});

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
