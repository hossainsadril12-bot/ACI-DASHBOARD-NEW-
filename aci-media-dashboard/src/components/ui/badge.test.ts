import { describe, expect, it } from "vitest";
import { badgeVariants } from "./badge";

describe("badgeVariants", () => {
  it("has a 24 px, 6 px rounded, semibold base", () => {
    const cls = badgeVariants().split(/\s+/);
    for (const c of ["rounded-md", "h-6", "font-semibold"]) expect(cls).toContain(c);
    expect(cls).not.toContain("rounded-4xl");
  });
  it("has toned variants", () => {
    const pairs: Record<string, string[]> = {
      success: ["bg-success", "text-success-foreground"],
      warning: ["bg-warning", "text-warning-foreground"],
      danger: ["bg-danger", "text-danger-foreground"],
      neutral: ["bg-accent", "text-accent-foreground"],
      navy: ["bg-foreground", "text-background"],
    };
    for (const [variant, want] of Object.entries(pairs)) {
      const cls = badgeVariants({ variant: variant as keyof typeof pairs & "success" }).split(/\s+/);
      for (const c of want) expect(cls, variant).toContain(c);
    }
  });
});
