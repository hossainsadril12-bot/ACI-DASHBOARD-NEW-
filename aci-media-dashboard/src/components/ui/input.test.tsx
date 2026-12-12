import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Input } from "./input";

const classes = (html: string) => (/<input[^>]*class="([^"]*)"/.exec(html)?.[1] ?? "").split(/\s+/);

describe("Input on a phone", () => {
  it("is 40 px on a computer and 44 px below 640 px", () => {
    const cls = classes(renderToStaticMarkup(<Input />));
    expect(cls).toContain("h-10");
    expect(cls).toContain("max-sm:h-11");
  });
  it("keeps the phone floor when a caller sets a smaller height", () => {
    const cls = classes(renderToStaticMarkup(<Input className="h-8" />));
    expect(cls).toContain("h-8");
    expect(cls).not.toContain("h-10");
    expect(cls).toContain("max-sm:h-11");
  });
});
