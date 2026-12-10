import { beforeEach, describe, expect, it, vi } from "vitest";
import { PAGE_ENTER_SCRIPT } from "./page-enter-script";

// The vitest environment is node (no DOM), so the script runs against fake globals: a document with one container, a
// mutable location and a MutationObserver whose records the test fires by hand. The real browser is proven by e2e.

type Fake = {
  animationName: string;
  finish: ReturnType<typeof vi.fn>;
  effect: {
    setKeyframes: ReturnType<typeof vi.fn>;
    updateTiming: ReturnType<typeof vi.fn>;
    getKeyframes: () => { easing: string }[];
  };
};
type El = {
  nodeType: 1;
  tagName: string;
  children: El[];
  parentNode: El | null;
  style: { display: string };
  getAnimations?: () => Fake[];
};
type Rec = { type: string; target: El; addedNodes?: unknown[]; removedNodes?: unknown[]; attributeName?: string };

/** The page ease, as a CSS animation carries it on each of its keyframes. */
const EASE = "cubic-bezier(0.23, 1, 0.32, 1)";

const fake = (animationName = "page-enter"): Fake => ({
  animationName,
  finish: vi.fn(),
  effect: { setKeyframes: vi.fn(), updateTiming: vi.fn(), getKeyframes: () => [{ easing: EASE }, { easing: EASE }] },
});
const anims = new Map<El, Fake[]>();
const animOf = (e: El) => {
  if (!anims.has(e)) anims.set(e, [fake()]);
  return anims.get(e)![0];
};

/** A fake element with a page-enter animation (made on first read), and its children linked to it. */
const el = (tagName: string, ...children: El[]): El => {
  const e: El = { nodeType: 1, tagName, children, parentNode: null, style: { display: "" }, getAnimations: () => (animOf(e), anims.get(e)!) };
  children.forEach((c) => (c.parentNode = e));
  return e;
};

class FakeObserver {
  static last: FakeObserver | null = null;
  target: unknown = null;
  options: unknown = null;
  constructor(public callback: (records: Rec[]) => void) {
    FakeObserver.last = this;
  }
  observe(target: unknown, options: unknown) {
    this.target = target;
    this.options = options;
  }
}

let box: El;
let header: El;
let body: El;
let location: { pathname: string; search: string };

const run = (doc: { querySelector: (sel: string) => unknown }, observer: unknown = FakeObserver) =>
  new Function("document", "location", "MutationObserver", PAGE_ENTER_SCRIPT)(doc, location, observer);
const fire = (...records: Rec[]) => FakeObserver.last!.callback(records);
/** Hides or shows a direct child of the container by its style, as React Activity does, and fires the record. */
const styled = (target: El, display: string): Rec => {
  target.style.display = display;
  return { type: "attributes", target, attributeName: "style" };
};
const rec = (target: El, addedNodes: unknown[], removedNodes: unknown[] = []): Rec => ({ type: "childList", target, addedNodes, removedNodes });
/** Puts new children on the container in place of the old ones, as React's swap does, and fires the one record. */
const swap = (...next: El[]) => {
  const old = box.children;
  box.children = next;
  next.forEach((c) => (c.parentNode = box));
  fire(rec(box, next, old));
};

beforeEach(() => {
  anims.clear();
  FakeObserver.last = null;
  location = { pathname: "/atl", search: "" };
  header = el("HEADER", el("H1"));
  body = el("DIV", el("SECTION"));
  box = el("DIV", header, body);
  run({ querySelector: (sel) => (sel === "[data-page-enter]" ? box : null) });
});

const faded = (a: Fake) =>
  a.effect.setKeyframes.mock.calls.length === 1 &&
  JSON.stringify(a.effect.setKeyframes.mock.calls[0][0]) === JSON.stringify([{ opacity: 0, easing: EASE }, { opacity: 1 }]) &&
  a.effect.updateTiming.mock.calls[0]?.[0]?.delay === 0 &&
  a.finish.mock.calls.length === 0;
const untouched = (a: Fake) =>
  a.finish.mock.calls.length === 0 && a.effect.setKeyframes.mock.calls.length === 0 && a.effect.updateTiming.mock.calls.length === 0;

describe("page enter script", () => {
  it("watches the page container for added and removed children at every depth, and style changes", () => {
    expect(FakeObserver.last!.target).toBe(box);
    expect(FakeObserver.last!.options).toEqual({ childList: true, subtree: true, attributes: true, attributeFilter: ["style"] });
  });

  it("a fade keeps the page ease: the first new keyframe carries the easing of the old ones", () => {
    const block = el("SECTION");
    fire(rec(body, [block]));
    expect(animOf(block).effect.setKeyframes.mock.calls[0][0][0].easing).toBe(EASE);
  });

  it("a fade falls back to linear when the old keyframes carry no easing", () => {
    const block = el("SECTION");
    animOf(block).effect.getKeyframes = () => [];
    fire(rec(body, [block]));
    expect(animOf(block).effect.setKeyframes.mock.calls[0][0]).toEqual([{ opacity: 0, easing: "linear" }, { opacity: 1 }]);
  });

  it("a kept page shown again while its fallback loads: its content swap at that address shows the header at once", () => {
    // /atl shows its fallback, then /billing is opened before ATL loads; the ATL fallback is kept, hidden.
    const atl = box.children;
    location.pathname = "/billing";
    const billing = [el("HEADER", el("H1")), el("DIV", el("SECTION"))];
    box.children = [...atl, ...billing];
    billing.forEach((c) => (c.parentNode = box));
    fire(rec(box, billing), ...atl.map((c) => styled(c, "none")));
    // Back to /atl: the kept page is shown again by its style only, no node is added.
    location.pathname = "/atl";
    fire(...billing.map((c) => styled(c, "none")), ...atl.map((c) => styled(c, "")));
    // ATL content replaces its fallback at /atl.
    const next = el("HEADER", el("H1"), el("P"));
    const nextBody = el("DIV", el("SECTION"));
    box.children = [next, nextBody, ...billing];
    [next, nextBody].forEach((c) => (c.parentNode = box));
    fire(rec(box, [next, nextBody], atl));
    expect(animOf(next).finish).toHaveBeenCalledTimes(1);
    expect(faded(animOf(nextBody.children[0]))).toBe(true);
  });

  it("a style change that hides a page, or one deeper inside a block, does not move the address", () => {
    const deep = body.children[0];
    location.pathname = "/billing";
    fire(styled(header, "none"), styled(deep, ""));
    const next = el("HEADER", el("H1"));
    swap(next, el("DIV", el("SECTION")));
    expect(untouched(animOf(next))).toBe(true);
  });

  it("content replacing its fallback at the same address: the header shows at once, the body blocks fade with no delay or rise", () => {
    const next = el("HEADER", el("H1"), el("P"));
    const nextBody = el("DIV", el("SECTION"), el("SECTION"));
    swap(next, nextBody);
    expect(animOf(next).finish).toHaveBeenCalledTimes(1);
    expect(animOf(next).effect.setKeyframes).not.toHaveBeenCalled();
    for (const block of nextBody.children) expect(faded(animOf(block))).toBe(true);
  });

  it("a new page (the address changed) keeps the full appear", () => {
    location.pathname = "/billing";
    const next = el("HEADER", el("H1"));
    const nextBody = el("DIV", el("SECTION"));
    swap(next, nextBody);
    expect(untouched(animOf(next))).toBe(true);
    expect(untouched(animOf(nextBody.children[0]))).toBe(true);
  });

  it("a new query string is a new page too", () => {
    location.search = "?cat=aci-savlon-soap";
    const next = el("HEADER", el("H1"));
    swap(next, el("DIV", el("SECTION")));
    expect(untouched(animOf(next))).toBe(true);
  });

  it("after a new page, its own fallback swap at the new address is a stream again", () => {
    location.pathname = "/billing";
    swap(el("HEADER", el("H1")), el("DIV", el("DIV")));
    const next = el("HEADER", el("H1"));
    swap(next, el("DIV", el("SECTION")));
    expect(animOf(next).finish).toHaveBeenCalledTimes(1);
  });

  it("a block that streams into the page body later fades in with no delay", () => {
    const late = el("SECTION");
    body.children.push(late);
    late.parentNode = body;
    fire(rec(body, [late]));
    expect(faded(animOf(late))).toBe(true);
  });

  it("a header added with no header removed fades like a block, it is not skipped", () => {
    box.children = [body];
    fire(rec(box, [], [header]));
    const next = el("HEADER", el("H1"));
    box.children = [next, body];
    next.parentNode = box;
    fire(rec(box, [next]));
    expect(faded(animOf(next))).toBe(true);
  });

  it("changes deeper inside a block are left alone, in a div or not", () => {
    const section = body.children[0];
    const inside = el("DIV");
    section.children.push(inside);
    inside.parentNode = section;
    const deep = el("P");
    const deeper = el("P");
    fire(rec(section, [deep]), rec(inside, [deeper]));
    expect(untouched(animOf(deep))).toBe(true);
    expect(untouched(animOf(deeper))).toBe(true);
  });

  it("only touches page-enter animations, not a block's own (the skeleton pulse)", () => {
    const nextBody = el("DIV", el("SECTION"));
    const pulse = fake("pulse");
    anims.set(nextBody.children[0], [pulse]);
    swap(nextBody);
    expect(untouched(pulse)).toBe(true);
  });

  it("skips text nodes and elements with no getAnimations (older browsers), and still adjusts the rest", () => {
    const old = el("SECTION");
    delete old.getAnimations;
    const block = el("SECTION");
    expect(() => fire(rec(body, [{ nodeType: 3 }, old, block]))).not.toThrow();
    expect(faded(animOf(block))).toBe(true);
  });

  it("a failure inside the watcher never breaks the page", () => {
    const block = el("SECTION");
    animOf(block).effect.setKeyframes.mockImplementation(() => {
      throw new Error("not supported");
    });
    expect(() => fire(rec(body, [block]))).not.toThrow();
  });

  it("a failure while starting never breaks the page", () => {
    const Broken = class {
      constructor() {
        throw new Error("no observer");
      }
    };
    expect(() => run({ querySelector: () => box }, Broken)).not.toThrow();
  });

  it("does nothing on a page with no container", () => {
    FakeObserver.last = null;
    expect(() => run({ querySelector: () => null })).not.toThrow();
    expect(FakeObserver.last).toBeNull();
  });

  it("does nothing in a browser with no MutationObserver", () => {
    // It stops before it reads the address or makes an observer, so nothing is watched.
    const read = vi.fn(() => "/atl");
    const watched = { get pathname() { return read(); }, search: "" };
    const start = (mo: unknown) =>
      new Function("document", "location", "MutationObserver", PAGE_ENTER_SCRIPT)({ querySelector: () => box }, watched, mo);
    expect(() => start(undefined)).not.toThrow();
    expect(read).not.toHaveBeenCalled();
  });

  it("is a static constant: no template interpolation of values", () => {
    expect(PAGE_ENTER_SCRIPT).not.toMatch(/process\.env|\$\{/);
  });
});
