import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MOBILE_QUERY } from "@/components/ui/animated-sidebar";
import { SIDEBAR_KEY } from "./sidebar-state";
import { createEarlySidebar, foldedBeforeSettle, resolveEarlyRequest, type SettledSidebar } from "./early-sidebar";

// The page's stream settles when the test says so.
const stream = vi.hoisted(() => ({ settled: false, callbacks: [] as (() => void)[] }));
vi.mock("@/components/ui/animated-sidebar-utils/stream-settled", () => ({
  isStreamSettled: () => stream.settled,
  onStreamSettled: (callback: () => void) => {
    if (stream.settled) {
      callback();
      return () => {};
    }
    stream.callbacks.push(callback);
    return () => {
      stream.callbacks = stream.callbacks.filter((c) => c !== callback);
    };
  },
}));

function settle() {
  stream.settled = true;
  for (const callback of stream.callbacks.splice(0)) callback();
}

let store: Map<string, string>;
let writes: string[];
function setUp({ stored, phone }: { stored: "collapsed" | "expanded" | null; phone: boolean }) {
  store = new Map(stored ? [[SIDEBAR_KEY, stored]] : []);
  writes = [];
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => {
      writes.push(v);
      store.set(k, v);
    },
  });
  vi.stubGlobal("window", { matchMedia: (q: string) => ({ matches: phone && q === MOBILE_QUERY }) });
}

/** Starts a shell's early-request keeper and returns what it applies at settle. */
function start() {
  const early = createEarlySidebar();
  const applied: SettledSidebar[] = [];
  early.whenSettled((s) => applied.push(s));
  return { early, applied };
}

beforeEach(() => {
  stream.settled = false;
  stream.callbacks = [];
});
afterEach(() => vi.unstubAllGlobals());

describe("sidebar requests made before the page settles", () => {
  it("1. remembered fold + toggle: the rail on screen expands at settle and the choice is saved", () => {
    setUp({ stored: "collapsed", phone: false });
    const { early, applied } = start();
    expect(early.hold({ kind: "toggle" }), "held, not applied").toBe(true);
    expect(writes).toEqual([]);
    settle();
    expect(applied).toEqual([{ open: true, openMobile: false, instant: false }]);
    expect(store.get(SIDEBAR_KEY)).toBe("expanded");
  });

  it("2. expanded + toggle: folds at settle, instantly (nothing springs under the first-paint rule)", () => {
    setUp({ stored: "expanded", phone: false });
    const { early, applied } = start();
    early.hold({ kind: "toggle" });
    settle();
    expect(applied).toEqual([{ open: false, openMobile: false, instant: true }]);
    expect(store.get(SIDEBAR_KEY)).toBe("collapsed");
  });

  it("3. phone + Menu: the drawer opens at settle and nothing is saved", () => {
    setUp({ stored: null, phone: true });
    const { early, applied } = start();
    early.hold({ kind: "toggle" });
    settle();
    expect(applied).toEqual([{ open: true, openMobile: true, instant: false }]);
    expect(writes).toEqual([]);
    expect(store.has(SIDEBAR_KEY)).toBe(false);
  });

  it("3b. phone + Menu with a remembered fold: the drawer opens and the fold is kept as stored", () => {
    setUp({ stored: "collapsed", phone: true });
    const { early, applied } = start();
    early.hold({ kind: "toggle" });
    settle();
    expect(applied).toEqual([{ open: false, openMobile: true, instant: true }]);
    expect(writes).toEqual([]);
  });

  it("4. several requests: the latest wins (a repeated toggle is one toggle, not two)", () => {
    setUp({ stored: "expanded", phone: false });
    let { early, applied } = start();
    early.hold({ kind: "toggle" });
    early.hold({ kind: "toggle" });
    settle();
    expect(applied).toEqual([{ open: false, openMobile: false, instant: true }]);
    expect(store.get(SIDEBAR_KEY)).toBe("collapsed");

    stream.settled = false;
    setUp({ stored: "expanded", phone: false });
    ({ early, applied } = start());
    early.hold({ kind: "toggle" });
    early.hold({ kind: "desktop", open: true });
    settle();
    expect(applied).toEqual([{ open: true, openMobile: false, instant: false }]);
    expect(store.get(SIDEBAR_KEY)).toBe("expanded");

    stream.settled = false;
    setUp({ stored: null, phone: true });
    ({ early, applied } = start());
    early.hold({ kind: "toggle" });
    early.hold({ kind: "mobile", open: false });
    settle();
    expect(applied[0].openMobile).toBe(false);
    expect(writes).toEqual([]);
  });

  it("with no request, a remembered fold is applied instantly and not re-saved", () => {
    setUp({ stored: "collapsed", phone: false });
    const { applied } = start();
    settle();
    expect(applied).toEqual([{ open: false, openMobile: false, instant: true }]);
    expect(writes).toEqual([]);
  });

  it("after settle nothing is held: the caller applies the request at once", () => {
    setUp({ stored: "expanded", phone: false });
    const { early } = start();
    settle();
    expect(early.hold({ kind: "toggle" })).toBe(false);
  });

  it("the resolution is a pure function of the request and what is on screen", () => {
    expect(resolveEarlyRequest(null, { stored: "expanded", phone: false })).toEqual({
      state: { open: true, openMobile: false, instant: false },
      write: null,
    });
    expect(resolveEarlyRequest({ kind: "desktop", open: false }, { stored: "collapsed", phone: false })).toEqual({
      state: { open: false, openMobile: false, instant: true },
      write: "collapsed",
    });
  });
});

describe("the desktop toggle's state before settle", () => {
  it("reads as folded when the fold is remembered, and follows React once settled", () => {
    setUp({ stored: "collapsed", phone: false });
    expect(foldedBeforeSettle()).toBe(true);
    stream.settled = true;
    expect(foldedBeforeSettle()).toBe(false);
  });

  it("reads as expanded when nothing is remembered", () => {
    setUp({ stored: null, phone: false });
    expect(foldedBeforeSettle()).toBe(false);
  });
});
