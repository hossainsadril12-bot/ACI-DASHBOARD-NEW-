import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { Select, SelectTrigger, SelectValue, SELECT_POPUP, SELECT_ITEM_TEXT } from "./select";

const popup = SELECT_POPUP.split(/\s+/);

describe("select popup sizing", () => {
  it("is at least the trigger width and grows to fit, capped", () => {
    expect(popup).toContain("w-auto");
    expect(popup).toContain("min-w-(--anchor-width)");
    expect(popup).not.toContain("w-(--anchor-width)");
    expect(popup).not.toContain("min-w-36");
    expect(popup).toContain("max-w-[min(22rem,var(--available-width))]");
  });
  it("caps height and scrolls inside", () => {
    expect(popup).toContain("max-h-[min(var(--available-height),20rem)]");
    expect(popup).toContain("overflow-y-auto");
  });
  it("keeps the popup styling and animations", () => {
    expect(popup).toContain("origin-(--transform-origin)");
    expect(popup).toContain("data-open:animate-in");
  });
  it("item text truncates and can shrink so it never sits under the check", () => {
    const t = SELECT_ITEM_TEXT.split(/\s+/);
    expect(t).toContain("truncate");
    expect(t).toContain("min-w-0");
  });
});

describe("select trigger on a phone", () => {
  it("is at least 44 px tall below 640 px at either size, even beside its size height", () => {
    for (const size of ["default", "sm"] as const) {
      const html = renderToStaticMarkup(<Select><SelectTrigger size={size}><SelectValue /></SelectTrigger></Select>);
      const cls = (/<button[^>]*class="([^"]*)"/.exec(html)?.[1] ?? "").split(/\s+/);
      // min-height, so it beats the data-[size] height (a stronger selector) without fighting it.
      expect(cls, size).toContain("max-sm:min-h-11");
      expect(cls, size).toContain("data-[size=default]:h-10");
    }
  });
});
