import { describe, expect, it } from "vitest";
import { SPRING_LAYOUT } from "./animated-sidebar-utils/ease";
import { boxWithin, glideTransition, HIDDEN_GLIDE, markerTransition, nextGlide, type GlideBox } from "./glide";

const box = (top: number, extra: Partial<GlideBox> = {}): GlideBox => ({ top, left: 6, width: 200, height: 36, destructive: false, ...extra });
const NOW = { duration: 0 };

describe("nextGlide", () => {
  it("appears (placed, not slid) when it comes out of hidden", () => {
    expect(nextGlide(HIDDEN_GLIDE, box(6))).toEqual({ box: box(6), appear: true });
  });
  it("glides from one item to the next", () => {
    expect(nextGlide({ box: box(6), appear: true }, box(42))).toEqual({ box: box(42), appear: false });
  });
  it("keeps its place in a gap (undefined) and hides when the pointer leaves (null)", () => {
    const on = { box: box(6), appear: false };
    expect(nextGlide(on, undefined)).toBe(on);
    expect(nextGlide(on, null)).toEqual(HIDDEN_GLIDE);
    expect(nextGlide(HIDDEN_GLIDE, null)).toBe(HIDDEN_GLIDE);
  });
  it("returns the same state for the same item (half-pixel rounding), so React skips the render", () => {
    const on = { box: box(6), appear: false };
    expect(nextGlide(on, box(6.3))).toBe(on);
  });
  it("changes when only the tone changes (a destructive item)", () => {
    const on = { box: box(6), appear: false };
    expect(nextGlide(on, box(6, { destructive: true }))).toEqual({ box: box(6, { destructive: true }), appear: false });
  });
});

describe("glideTransition", () => {
  it("springs x and y with the sidebar spring between items, sizes at once", () => {
    const t = glideTransition(false, { box: box(42), appear: false });
    expect(t.x).toEqual(SPRING_LAYOUT);
    expect(t.y).toEqual(SPRING_LAYOUT);
    expect(t.width).toEqual(NOW);
    expect(t.height).toEqual(NOW);
    expect(t.opacity).toEqual(NOW);
  });
  it("is placed and shown at once when it appears", () => {
    const t = glideTransition(false, { box: box(6), appear: true });
    expect([t.x, t.y, t.opacity]).toEqual([NOW, NOW, NOW]);
  });
  it("fades out quickly when hidden", () => {
    const t = glideTransition(false, HIDDEN_GLIDE);
    expect(t.opacity).toMatchObject({ duration: 0.15 });
  });
  it("is instant in every value with reduced motion", () => {
    for (const s of [HIDDEN_GLIDE, { box: box(6), appear: true }, { box: box(42), appear: false }]) {
      const t = glideTransition(true, s);
      expect([t.x, t.y, t.width, t.height, t.opacity]).toEqual([NOW, NOW, NOW, NOW, NOW]);
    }
  });
});

describe("markerTransition", () => {
  it("slides with the sidebar spring, or at once with reduced motion", () => {
    expect(markerTransition(false)).toEqual(SPRING_LAYOUT);
    expect(markerTransition(true)).toEqual(NOW);
  });
});

describe("boxWithin", () => {
  type Fake = { offsetTop: number; offsetLeft: number; offsetWidth: number; offsetHeight: number; offsetParent: Fake | null; dataset: Record<string, string> };
  const node = (offsetTop: number, offsetParent: Fake | null, extra: Partial<Fake> = {}): Fake => ({
    offsetTop, offsetLeft: 6, offsetWidth: 200, offsetHeight: 36, offsetParent, dataset: {}, ...extra,
  });
  const root = node(0, null);
  it("reads the item's layout box (not its transformed rect) relative to the root", () => {
    expect(boxWithin(node(42, root) as unknown as HTMLElement, root as unknown as HTMLElement)).toEqual(box(42));
  });
  it("adds the offsets of positioned wrappers between the item and the root", () => {
    const group = node(100, root, { offsetLeft: 4 });
    expect(boxWithin(node(10, group, { offsetLeft: 2 }) as unknown as HTMLElement, root as unknown as HTMLElement)).toEqual(box(110));
  });
  it("marks a destructive item", () => {
    const el = node(42, root, { dataset: { variant: "destructive" } });
    expect(boxWithin(el as unknown as HTMLElement, root as unknown as HTMLElement)?.destructive).toBe(true);
  });
  it("is null when the root is not among the item's offset parents", () => {
    expect(boxWithin(node(42, node(0, null)) as unknown as HTMLElement, root as unknown as HTMLElement)).toBeNull();
  });
});
