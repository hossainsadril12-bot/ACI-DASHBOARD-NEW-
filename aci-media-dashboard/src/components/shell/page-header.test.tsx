import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { PageHeader } from "./page-header";

describe("PageHeader actions row", () => {
  it("is marked and bottom-aligned, so a labelled select lines up with the buttons beside it", () => {
    const html = renderToStaticMarkup(<PageHeader title="T"><button>A</button></PageHeader>);
    const cls = html.match(/<div data-slot="page-actions" class="([^"]*)"/)![1].split(" ");
    expect(cls).toContain("items-end");
    expect(cls).not.toContain("items-center");
  });
});
