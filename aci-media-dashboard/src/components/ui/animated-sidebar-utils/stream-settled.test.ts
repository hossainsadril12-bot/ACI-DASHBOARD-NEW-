import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// The test env has no DOM: just the parts of the page the watcher reads. `comments` are React's boundary markers.
let comments: string[];
let ready: boolean;
let stream: typeof import("./stream-settled");

beforeEach(async () => {
  vi.useFakeTimers();
  comments = [];
  ready = false;
  vi.stubGlobal("NodeFilter", { SHOW_COMMENT: 128 });
  vi.stubGlobal("window", {}); // no requestIdleCallback: the watcher falls back to a timer
  vi.stubGlobal("document", {
    readyState: "complete",
    body: {},
    documentElement: { setAttribute: () => { ready = true; } },
    createTreeWalker: () => {
      let i = 0;
      return { nextNode: () => (i < comments.length ? { data: comments[i++] } : null) };
    },
  });
  vi.resetModules(); // the page settles once per load, so each test loads the module afresh
  stream = await import("./stream-settled");
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("onStreamSettled", () => {
  it("waits for the menu to hydrate, not only for its content to be revealed", () => {
    const settled = vi.fn();
    stream.onStreamSettled(settled);
    vi.advanceTimersByTime(3_000);
    expect(settled).not.toHaveBeenCalled();
    expect(stream.isStreamSettled()).toBe(false);
    expect(ready).toBe(false);

    stream.markMenuHydrated();
    vi.advanceTimersByTime(500);
    expect(settled).toHaveBeenCalledTimes(1);
    expect(stream.isStreamSettled()).toBe(true);
    expect(ready).toBe(true);
  });

  it("still waits for a boundary that is not revealed yet when the menu has hydrated", () => {
    const settled = vi.fn();
    comments = ["$?"];
    stream.markMenuHydrated();
    stream.onStreamSettled(settled);
    vi.advanceTimersByTime(3_000);
    expect(settled).not.toHaveBeenCalled();
    comments = ["$"];
    vi.advanceTimersByTime(500);
    expect(settled).toHaveBeenCalledTimes(1);
  });

  it("gives up after 10 seconds, so a menu that never hydrates does not lock the sidebar", () => {
    const settled = vi.fn();
    stream.onStreamSettled(settled);
    vi.advanceTimersByTime(9_000);
    expect(settled).not.toHaveBeenCalled();
    vi.advanceTimersByTime(2_000);
    expect(settled).toHaveBeenCalledTimes(1);
  });
});
