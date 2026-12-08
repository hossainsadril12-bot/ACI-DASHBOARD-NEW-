import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { FilterBar } from "./filter-bar";

describe("FilterBar", () => {
  it("draws 40px pills and a 40px Apply button", () => {
    const html = renderToStaticMarkup(<FilterBar month="2026-12" brands={[{ id: 1, name: "B" }]} />);
    const labels = [...html.matchAll(/<label class="([^"]*)"/g)].map((m) => m[1].split(" "));
    expect(labels).toHaveLength(2);
    for (const cls of labels) expect(cls).toContain("h-10");
    const apply = html.match(/<button[^>]*class="([^"]*)"[^>]*>Apply<\/button>/)![1].split(" ");
    expect(apply).toContain("h-10");
  });
});
