import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { renderSpied } from "@/lib/test-support/form-select-spy";
import { FilterBar } from "./filter-bar";

vi.mock("@/components/ui/form-select", async () => (await import("@/lib/test-support/form-select-spy")).spyModule());

describe("FilterBar", () => {
  const html = renderToStaticMarkup(<FilterBar brands={[{ id: 1, name: "B" }, { id: 2, name: "C" }]} brandId={2} keep={{ view: "list", month: "2031-03" }} />);

  it("draws a 40px brand dropdown and nothing else to fill in: no month box, no Apply button", () => {
    const trigger = html.match(/<button[^>]*data-slot="select-trigger"[^>]*class="([^"]*)"/)![1].split(" ");
    expect(trigger).toContain("h-10");
    expect(html).not.toContain('type="month"');
    expect(html).not.toContain(">Apply<");
  });

  it("carries the page's own view and month along as hidden fields", () => {
    expect(html).toMatch(/<input type="hidden" name="view" value="list"/);
    expect(html).toMatch(/<input type="hidden" name="month" value="2031-03"/);
  });

  it("the brand is a labelled combobox that submits name=brand with the chosen id", () => {
    expect(html).not.toContain("<select");
    expect(html).toMatch(/<button[^>]*role="combobox"[^>]*aria-label="Brand"/);
    expect(html).toMatch(/<input[^>]*name="brand"[^>]*value="2"/);
    expect(html).toContain(">C<"); // the chosen brand's name is what shows
  });

  it("offers All brands first, then each brand, and a choice applies at once", () => {
    const r = renderSpied(() => renderToStaticMarkup(<FilterBar brands={[{ id: 1, name: "B" }]} />));
    expect(r.options("brand")).toEqual([["", "All brands"], ["1", "B"]]);
    expect(r.props("brand").submitOnChange).toBe(true);
  });
});
