import fs from "node:fs";
import path from "node:path";
import { isValidElement, type ReactElement } from "react";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ usePathname: () => "/billing/vendors" }));

import Template from "./(modules)/template";

// Whitespace collapsed, so the assertions read the rules and not the indentation.
const css = fs.readFileSync(path.join(process.cwd(), "src/app/globals.css"), "utf8").replace(/\s+/g, " ");
const templateSource = fs.readFileSync(path.join(process.cwd(), "src/app/(modules)/template.tsx"), "utf8");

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

  it("the template is a client component", () => {
    expect(templateSource.trimStart().startsWith('"use client";')).toBe(true);
  });

  it("the template marks the page container and keys it by pathname, so it remounts on every page change", () => {
    const child = "page";
    const el = Template({ children: child }) as ReactElement<Record<string, unknown>>;
    expect(isValidElement(el)).toBe(true);
    expect(el.type).toBe("div");
    expect(el.key).toBe("/billing/vendors");
    expect(el.props["data-page-enter"]).toBe("");
    expect(el.props.children).toBe(child);
  });
});
