import fs from "node:fs";
import { describe, expect, it } from "vitest";

// Owner feedback, 13 Dec: on a short page (/sign-in) the top bar stopped 15 px short of the right edge, because html
// kept a stable scrollbar gutter that nothing filled. Painting it is impossible (Chrome fills an empty gutter with one
// flat colour), so the owner chose to drop it (spec: docs/spine/specs/2026-12-13-topbar-gutter-design.md).

const css = fs.readFileSync("src/app/globals.css", "utf8");

describe("the top bar reaches the right edge on short pages", () => {
  it("html keeps no scrollbar gutter", () => {
    const start = css.indexOf("  html {");
    expect(start).toBeGreaterThan(-1);
    const htmlRule = css.slice(start, css.indexOf("}", start));
    expect(htmlRule).not.toMatch(/scrollbar-gutter/);
    expect(css).not.toMatch(/scrollbar-gutter:\s*stable/);
  });
});
