import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ListGlider } from "./list-glider";

const source = (file: string) => readFileSync(new URL(file, import.meta.url), "utf8");
const classesOf = (html: string) => (/class="([^"]*)"/.exec(html)?.[1] ?? "").split(/\s+/);

describe("list glider", () => {
  const html = renderToStaticMarkup(<ListGlider />);
  it("is one hidden, pointer-transparent, aria-hidden highlight", () => {
    expect(html).toMatch(/^<span[^>]*aria-hidden="true"/);
    expect(html).toMatch(/opacity:\s*0/);
    expect(classesOf(html)).toEqual(expect.arrayContaining(["pointer-events-none", "absolute", "top-0", "left-0", "rounded-md", "bg-accent"]));
  });
  it("takes the destructive tint on a destructive item", () => {
    expect(classesOf(html)).toEqual(expect.arrayContaining(["data-[variant=destructive]:bg-destructive/10", "dark:data-[variant=destructive]:bg-destructive/20"]));
  });
});

describe("dropdown menu", () => {
  const src = source("./dropdown-menu.tsx");
  it("leaves the item highlight to the glider: no item paints its own focus or highlighted background", () => {
    expect(src).not.toMatch(/focus:bg-|data-highlighted:bg-/);
  });
  // The text colour on focus equals the resting colour, so the glider alone shows keyboard focus (it re-measures
  // and follows data-highlighted: glide.test.ts trackHighlight).
  it("keeps the items' text tokens on focus (destructive stays destructive)", () => {
    expect(src.match(/focus:text-accent-foreground/g)?.length).toBeGreaterThanOrEqual(4);
    expect(src).toContain("data-[variant=destructive]:focus:text-destructive");
  });
  it("puts one glider in the positioned popup, under the items", () => {
    expect(src).toMatch(/<ListGlider \/>\s*\{children\}/);
    expect(src).toMatch(/"z-50 relative /);
    // The sub trigger is positioned, so it paints above the glider like the other items.
    expect(src).toMatch(/data-slot="dropdown-menu-sub-trigger"[\s\S]*?"relative flex/);
  });
  it("positions labels and separators, so they paint above the glider passing under them", () => {
    expect(src).toMatch(/data-slot="dropdown-menu-label"(?:(?!data-slot=)[\s\S])*?className=\{cn\(\s*"relative /);
    expect(src).toMatch(/data-slot="dropdown-menu-separator"(?:(?!data-slot=)[\s\S])*?className=\{cn\("relative /);
  });
});

describe("select", () => {
  const src = source("./select.tsx");
  it("leaves the item highlight to the glider", () => {
    expect(src).not.toMatch(/focus:bg-|data-highlighted:bg-/);
    expect(src).toContain("focus:text-accent-foreground");
  });
  it("puts the glider inside the list, which is the scroll box when the popup aligns to the trigger", () => {
    expect(src).toMatch(/<SelectPrimitive\.List className="relative">\s*(\{\/\*[^*]*\*\/\}\s*)?<ListGlider \/>\s*\{children\}/);
  });
  it("positions labels and separators, so they paint above the glider passing under them", () => {
    expect(src).toMatch(/data-slot="select-label"(?:(?!data-slot=)[\s\S])*?className=\{cn\("relative /);
    expect(src).toMatch(/data-slot="select-separator"(?:(?!data-slot=)[\s\S])*?className=\{cn\("relative /);
  });
});
