import { afterEach, describe, expect, it, vi } from "vitest";
import { liveRender } from "./live-render";

afterEach(() => vi.unstubAllGlobals());

describe("liveRender's unmount", () => {
  it("takes its window and document away again when there were none", async () => {
    const live = await liveRender("/plan", () => <b>x</b>);
    expect(live.text()).toBe("x");
    expect("window" in globalThis && "document" in globalThis).toBe(true); // positive control: they were set
    await live.unmount();
    expect("window" in globalThis).toBe(false);
    expect("document" in globalThis).toBe(false);
  });

  it("puts back the ones that were there before", async () => {
    const win = { mine: "window" }, doc = { mine: "document" };
    vi.stubGlobal("window", win);
    vi.stubGlobal("document", doc);
    const live = await liveRender("/plan", () => <b>x</b>);
    expect(globalThis.window).not.toBe(win);
    await live.unmount();
    expect(globalThis.window).toBe(win);
    expect(globalThis.document).toBe(doc);
  });
});
