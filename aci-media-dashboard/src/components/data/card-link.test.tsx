import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { CARD_LIFT, CardLink } from "./card-link";

// Tailwind 4 moves a card with the `translate` property, not `transform`, so that is what must transition.
describe("CARD_LIFT", () => {
  const cls = CARD_LIFT.split(/\s+/);
  it("rises 2px over 200ms on ease, with its shadow and border", () => {
    for (const c of ["transition-[translate,box-shadow,border-color]", "duration-200", "ease-[ease]", "motion-safe:hover:-translate-y-0.5", "hover:border-ring/30"]) expect(cls).toContain(c);
  });
  it("deepens to a lighter navy shadow of the menu popup's family, and a black one in dark mode", () => {
    expect(cls).toContain("hover:shadow-[0_8px_20px_-8px_rgb(14_42_71/0.16),0_1px_4px_rgb(14_42_71/0.05)]");
    expect(cls).toContain("dark:hover:shadow-[0_8px_20px_-8px_rgb(0_0_0/0.45)]");
  });
  it("never moves under reduced motion and changes at once", () => {
    // Only a motion-safe hover moves it; a bare hover:-translate would beat motion-reduce:translate-none on specificity.
    expect(cls.filter((c) => c.includes("translate") && !c.startsWith("motion-safe:") && !c.startsWith("transition-"))).toEqual([]);
    expect(cls).toContain("motion-reduce:transition-none");
  });
  it("is not put on the small header link", () => {
    expect(renderToStaticMarkup(<CardLink href="/x">Open</CardLink>)).not.toContain("translate");
  });
});
