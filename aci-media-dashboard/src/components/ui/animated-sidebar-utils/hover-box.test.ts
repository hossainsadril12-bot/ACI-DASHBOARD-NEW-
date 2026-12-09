import { describe, expect, it } from "vitest";
import { HIDDEN, nextHover, pillTransition, type HoverState } from "./hover-box";

const row1 = { top: 0, left: 0, height: 40 };
const row2 = { top: 42, left: 0, height: 40 };

describe("hover highlight tracking", () => {
  it("first row hovered: shows the pill there and marks it as appearing (placed, not slid in)", () => {
    expect(nextHover(HIDDEN, row1)).toEqual({ box: row1, appear: true });
  });

  it("a gap between rows (no row under the pointer) keeps the pill where it is", () => {
    const on: HoverState = { box: row1, appear: false };
    expect(nextHover(on, undefined)).toBe(on);
  });

  it("a gap while hidden stays hidden", () => {
    expect(nextHover(HIDDEN, undefined)).toBe(HIDDEN);
  });

  it("leaving the list hides the pill", () => {
    expect(nextHover({ box: row1, appear: false }, null)).toEqual({ box: null, appear: false });
    expect(nextHover(HIDDEN, null)).toBe(HIDDEN);
  });

  it("the same row again gives back the same state (no re-render)", () => {
    const on: HoverState = { box: row1, appear: true };
    expect(nextHover(on, { ...row1 })).toBe(on);
    expect(nextHover(on, { top: 0.2, left: 0, height: 40.3 }), "sub-pixel noise is the same row").toBe(on);
  });

  it("another row: moves the pill there with the glide (not an appear)", () => {
    expect(nextHover({ box: row1, appear: true }, row2)).toEqual({ box: row2, appear: false });
  });

  it("transitions: appear places instantly and only fades; a move glides; reduced motion is instant", () => {
    const appear = pillTransition(false, true);
    expect(appear.top).toEqual({ duration: 0 });
    expect(appear.left).toEqual({ duration: 0 });
    expect(appear.height).toEqual({ duration: 0 });
    expect((appear.opacity as { duration: number }).duration).toBeGreaterThan(0);
    const move = pillTransition(false, false);
    expect(move.top).toMatchObject({ type: "spring" });
    const reduced = pillTransition(true, false);
    for (const key of ["top", "left", "height", "opacity"] as const) expect(reduced[key]).toEqual({ duration: 0 });
  });
});
