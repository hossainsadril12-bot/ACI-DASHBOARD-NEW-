import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// Whitespace collapsed, so the assertions read the rules and not the indentation.
const css = fs.readFileSync(path.join(process.cwd(), "src/app/globals.css"), "utf8").replace(/\s+/g, " ");
const layoutSource = fs.readFileSync(path.join(process.cwd(), "src/app/layout.tsx"), "utf8");

// Pages render [PageHeader <header>, one body <div>]: the header is one block, the body's children are the next blocks.
const BLOCKS = "[data-page-enter] > :not(div), [data-page-enter] > div > *";
const ANIMATE = `${BLOCKS} { animation: page-enter 240ms cubic-bezier(0.23, 1, 0.32, 1) backwards; }`;

describe("page appear", () => {
  it("the keyframes fade in and rise 8px to rest", () => {
    expect(css).toContain("@keyframes page-enter { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: none; } }");
  });

  it("the header and each block of the page body animate 240ms on the sidebar ease", () => {
    expect(css).toContain(ANIMATE);
  });

  it("sits in the base layer, so a block with its own animation (the skeleton's pulse) keeps it", () => {
    expect(css).toMatch(new RegExp(`@layer base \\{ ${ANIMATE.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`));
  });

  it("fills backwards only, so no block keeps a transform or a stacking context once it has landed", () => {
    expect(css).not.toMatch(/animation:\s*page-enter[^;]*\b(both|forwards)\b/);
  });

  it("the header leads at 0ms, then the body's blocks follow 40ms apart, capped at 200ms", () => {
    expect(css).not.toMatch(/\[data-page-enter\] > :not\(div\)[^{,]*\{[^}]*animation-delay/);
    [40, 80, 120, 160].forEach((ms, i) => {
      expect(css).toContain(`[data-page-enter] > div > :nth-child(${i + 1}) { animation-delay: ${ms}ms; }`);
    });
    expect(css).toContain("[data-page-enter] > div > :nth-child(n + 5) { animation-delay: 200ms; }");
  });

  it("reduced motion removes the animation from every block", () => {
    expect(css).toContain(`@media (prefers-reduced-motion: reduce) { ${BLOCKS} { animation: none; } }`);
  });

  // The marker sits on the root layout's page container, the direct parent of every page's header and body div (no
  // nested layout, loading or template adds DOM in between). A new route segment mounts a new page subtree, and a
  // bfcache reveal lifts display:none; both restart the CSS animation, so no remount key is needed.
  it("the root layout's page container carries the marker and wraps the page output directly", () => {
    expect(layoutSource).toMatch(/<div className="mx-auto max-w-\[1440px\][^"]*" data-page-enter="">\{children\}<\/div>/);
  });

  it("the page-enter script runs right after the page container, as its sibling, so it sees content streamed in on the first load", () => {
    expect(layoutSource).toMatch(/data-page-enter="">\{children\}<\/div>\s*<script dangerouslySetInnerHTML=\{\{ __html: PAGE_ENTER_SCRIPT \}\} \/>/);
  });

  it("no route template or layout sits between the container and the pages, so the marker stays their direct parent", () => {
    const extra = fs
      .readdirSync(path.join(process.cwd(), "src/app"), { recursive: true, encoding: "utf8" })
      .map((f) => f.replace(/\\/g, "/"))
      .filter((f) => /(^|\/)(template|layout|loading)\.(tsx|jsx|ts|js)$/.test(f) && f !== "layout.tsx");
    expect(extra).toEqual([]);
  });

  it("nothing keys the page by usePathname, which would remount hidden bfcache pages and wipe their state", () => {
    expect(layoutSource).not.toMatch(/usePathname|key=\{/);
  });
});
