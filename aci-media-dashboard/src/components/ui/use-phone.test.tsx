import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { PhoneMoreCellOnPhone } from "./phone-more-client";
import { phoneStore, usePhone } from "./use-phone";
import { PhoneMoreCell } from "./table-parts";

// The phone query for components that draw something on a phone only (5.3's line Show all cells). Its store is
// tested on a fake MediaQueryList: the test env has no DOM.

const fakeMedia = (matches: boolean) => {
  const listeners = new Set<() => void>();
  return {
    matches,
    listeners,
    addEventListener: (_: "change", fn: () => void) => void listeners.add(fn),
    removeEventListener: (_: "change", fn: () => void) => void listeners.delete(fn),
  };
};

describe("phoneStore", () => {
  it("reads the query's answer, and no matchMedia means not a phone", () => {
    expect(phoneStore(() => fakeMedia(true)).isPhone()).toBe(true);
    expect(phoneStore(() => fakeMedia(false)).isPhone()).toBe(false);
    expect(phoneStore(() => null).isPhone()).toBe(false);
    expect(() => phoneStore(() => null).subscribe(() => {})()).not.toThrow();
  });

  it("many subscribers share one listener on the query, removed with the last; a change reaches each", () => {
    const media = fakeMedia(false);
    const store = phoneStore(() => media);
    const heard: number[] = [];
    const stops = [1, 2, 3].map((n) => store.subscribe(() => heard.push(n)));
    expect(media.listeners.size).toBe(1);
    media.matches = true;
    media.listeners.forEach((fn) => fn());
    expect(heard).toEqual([1, 2, 3]);
    expect(store.isPhone()).toBe(true);
    stops[0]();
    stops[1]();
    expect(media.listeners.size).toBe(1);
    stops[2]();
    expect(media.listeners.size).toBe(0);
  });
});

describe("usePhone and PhoneMoreCellOnPhone on the server", () => {
  it("the server (and so the first client paint) answers not a phone, and draws no Show all cell", () => {
    const Probe = () => <i>{String(usePhone())}</i>;
    expect(renderToStaticMarkup(<Probe />)).toBe("<i>false</i>");
    expect(renderToStaticMarkup(<table><tbody><tr><PhoneMoreCellOnPhone /></tr></tbody></table>)).toBe("<table><tbody><tr></tr></tbody></table>");
    // On a phone it is the shared cell itself (sheet-body.test.tsx draws the lines with the query on).
    expect(renderToStaticMarkup(<PhoneMoreCell />)).toContain('data-slot="phone-more"');
  });
});
