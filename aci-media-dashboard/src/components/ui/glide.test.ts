import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SPRING_LAYOUT } from "./animated-sidebar-utils/ease";
import {
  boxWithin, glideAnimate, glideTransition, HIDDEN_GLIDE, HIGHLIGHTED_ATTR, markerTransition, nextGlide, trackHighlight, type GlideBox,
} from "./glide";

const box = (top: number, extra: Partial<GlideBox> = {}): GlideBox => ({ top, left: 6, width: 200, height: 36, destructive: false, disabled: false, ...extra });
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
  it("changes when only the tone changes (a destructive or a disabled item)", () => {
    const on = { box: box(6), appear: false };
    expect(nextGlide(on, box(6, { destructive: true }))).toEqual({ box: box(6, { destructive: true }), appear: false });
    expect(nextGlide(on, box(6, { disabled: true }))).toEqual({ box: box(6, { disabled: true }), appear: false });
  });
  it("changes when only the width changes (the popup reaching its final width), unlike the sidebar's nextHover", () => {
    const on = { box: box(6, { width: 70 }), appear: false };
    expect(nextGlide(on, box(6, { width: 406 }))).toEqual({ box: box(6, { width: 406 }), appear: false });
  });
});

describe("glideAnimate", () => {
  it("sits on the item's box at full strength", () => {
    expect(glideAnimate(box(42))).toEqual({ x: 6, y: 42, width: 200, height: 36, opacity: 1 });
  });
  it("is dimmed under a disabled (50% dimmed) item", () => {
    expect(glideAnimate(box(42, { disabled: true })).opacity).toBe(0.5);
  });
  it("is transparent when hidden", () => {
    expect(glideAnimate(null)).toEqual({ opacity: 0 });
  });
});

describe("HIGHLIGHTED_ATTR", () => {
  // base-ui's own constants, read from the installed package (they are not exported).
  const baseUi = (file: string) =>
    /highlighted = '([^']+)'/.exec(readFileSync(new URL(`../../../node_modules/@base-ui/react/${file}`, import.meta.url), "utf8"))?.[1];
  it("is the attribute base-ui puts on the highlighted menu and select item", () => {
    expect(HIGHLIGHTED_ATTR).toBe(baseUi("menu/item/MenuItemDataAttributes.mjs"));
    expect(HIGHLIGHTED_ATTR).toBe(baseUi("select/item/SelectItemDataAttributes.mjs"));
  });
});

describe("trackHighlight", () => {
  type Handler = () => void;
  class Target {
    handlers = new Map<string, Set<Handler>>();
    addEventListener(type: string, h: Handler) {
      if (!this.handlers.has(type)) this.handlers.set(type, new Set());
      this.handlers.get(type)!.add(h);
    }
    removeEventListener(type: string, h: Handler) {
      this.handlers.get(type)?.delete(h);
    }
    fire(type: string) {
      for (const h of this.handlers.get(type) ?? []) h();
    }
    count() {
      return [...this.handlers.values()].reduce((n, s) => n + s.size, 0);
    }
  }
  class FakeMutationObserver {
    static all: FakeMutationObserver[] = [];
    observed: [unknown, MutationObserverInit | undefined][] = [];
    disconnected = false;
    constructor(public callback: () => void) {
      FakeMutationObserver.all.push(this);
    }
    observe(node: unknown, options?: MutationObserverInit) {
      this.observed.push([node, options]);
    }
    disconnect() {
      this.disconnected = true;
    }
  }
  class FakeResizeObserver {
    static all: FakeResizeObserver[] = [];
    targets = new Set<unknown>();
    disconnected = false;
    constructor(public callback: () => void) {
      FakeResizeObserver.all.push(this);
    }
    observe(t: unknown) {
      this.targets.add(t);
    }
    unobserve(t: unknown) {
      this.targets.delete(t);
    }
    disconnect() {
      this.targets.clear();
      this.disconnected = true;
    }
  }
  type Item = { offsetTop: number; offsetLeft: number; offsetWidth: number; offsetHeight: number; offsetParent: unknown; dataset: Record<string, string> };

  const list = ({ hovered = false } = {}) => {
    const doc = new Target();
    const root = Object.assign(new Target(), {
      offsetTop: 0, offsetLeft: 0, offsetWidth: 300, offsetHeight: 200, offsetParent: null, dataset: {},
      ownerDocument: doc,
      hovered,
      highlighted: null as Item | null,
      matches(selector: string) {
        return selector === ":hover" && root.hovered;
      },
      querySelector(selector: string) {
        // Only base-ui's real attribute finds the item: a wrong selector finds nothing.
        return selector === "[data-highlighted]" ? root.highlighted : null;
      },
    });
    const item = (offsetTop: number, extra: Partial<Item> = {}): Item => ({
      offsetTop, offsetLeft: 6, offsetWidth: 200, offsetHeight: 36, offsetParent: root, dataset: {}, ...extra,
    });
    const report = vi.fn<(b: GlideBox | null | undefined) => void>();
    const start = () => trackHighlight(root as unknown as HTMLElement, report);
    const last = () => report.mock.lastCall?.[0];
    return { doc, root, item, report, start, last, mo: () => FakeMutationObserver.all.at(-1)!, ro: () => FakeResizeObserver.all.at(-1)! };
  };

  beforeEach(() => {
    FakeMutationObserver.all = [];
    FakeResizeObserver.all = [];
    vi.stubGlobal("MutationObserver", FakeMutationObserver);
    vi.stubGlobal("ResizeObserver", FakeResizeObserver);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("reports the highlighted item at once and follows base-ui's data-highlighted from item to item", () => {
    const l = list();
    const a = l.item(6);
    const b = l.item(42);
    l.root.highlighted = a;
    l.start();
    expect(l.last()).toEqual(box(6));
    expect(l.mo().observed).toEqual([[l.root, { subtree: true, attributes: true, attributeFilter: [HIGHLIGHTED_ATTR] }]]);
    l.root.highlighted = b;
    l.mo().callback();
    expect(l.last()).toEqual(box(42));
  });

  it("re-measures when the popup reaches its final width after opening, without the highlight moving", () => {
    const l = list();
    const a = l.item(6, { offsetWidth: 70 });
    l.root.highlighted = a;
    l.start();
    expect(l.last()).toEqual(box(6, { width: 70 }));
    expect(l.ro().targets).toEqual(new Set([l.root, a]));
    a.offsetWidth = 406;
    l.ro().callback();
    expect(l.last()).toEqual(box(6, { width: 406 }));
  });

  it("watches the size of the highlighted item only, moving with the highlight", () => {
    const l = list();
    const a = l.item(6);
    const b = l.item(42);
    l.root.highlighted = a;
    l.start();
    l.root.highlighted = b;
    l.mo().callback();
    expect(l.ro().targets).toEqual(new Set([l.root, b]));
    l.root.highlighted = null;
    l.mo().callback();
    expect(l.ro().targets).toEqual(new Set([l.root]));
  });

  it("keeps its place in a gap while the pointer is in the list, hides when it leaves", () => {
    const l = list({ hovered: true });
    l.start();
    expect(l.last(), "opened under the pointer, nothing highlighted yet").toBeUndefined();
    l.root.highlighted = l.item(6);
    l.mo().callback();
    l.root.highlighted = null;
    l.mo().callback();
    expect(l.last()).toBeUndefined();
    l.root.fire("pointerleave");
    expect(l.last()).toBeNull();
  });

  it("hides when a scroll clears the highlight, even with the pointer in the list (either order)", () => {
    const l = list({ hovered: true });
    l.root.highlighted = l.item(6);
    l.start();
    l.doc.fire("scroll");
    expect(l.last(), "still highlighted: stays on its item").toEqual(box(6));
    l.root.highlighted = null;
    l.mo().callback();
    expect(l.last()).toBeNull();

    const m = list();
    m.root.highlighted = m.item(6);
    m.start();
    m.root.fire("pointerenter");
    m.root.highlighted = null;
    m.mo().callback();
    expect(m.last()).toBeUndefined();
    m.doc.fire("scroll");
    expect(m.last()).toBeNull();
    // The pointer highlights another item: gaps keep the glider again.
    m.root.highlighted = m.item(42);
    m.mo().callback();
    m.root.highlighted = null;
    m.mo().callback();
    expect(m.last()).toBeUndefined();
  });

  it("stops watching when cleaned up", () => {
    const l = list();
    l.root.highlighted = l.item(6);
    const stop = l.start();
    expect(l.root.count()).toBeGreaterThan(0);
    expect(l.doc.count()).toBeGreaterThan(0);
    stop();
    expect(l.mo().disconnected).toBe(true);
    expect(l.ro().disconnected).toBe(true);
    expect(l.root.count()).toBe(0);
    expect(l.doc.count()).toBe(0);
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
  it("marks a disabled item (base-ui data-disabled)", () => {
    const el = node(42, root, { dataset: { disabled: "" } });
    expect(boxWithin(el as unknown as HTMLElement, root as unknown as HTMLElement)?.disabled).toBe(true);
    expect(boxWithin(node(42, root) as unknown as HTMLElement, root as unknown as HTMLElement)?.disabled).toBe(false);
  });
  it("is null when the root is not among the item's offset parents", () => {
    expect(boxWithin(node(42, node(0, null)) as unknown as HTMLElement, root as unknown as HTMLElement)).toBeNull();
  });
});
