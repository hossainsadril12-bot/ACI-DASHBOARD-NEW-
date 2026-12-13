import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { renderSpied } from "@/lib/test-support/form-select-spy";
import { FilterBar } from "./filter-bar";

vi.mock("@/components/ui/form-select", async () => (await import("@/lib/test-support/form-select-spy")).spyModule());

describe("FilterBar", () => {
  const html = renderToStaticMarkup(<FilterBar month="2026-12" brands={[{ id: 1, name: "B" }, { id: 2, name: "C" }]} brandId={2} />);

  it("draws a 40px month pill, a 40px brand dropdown and a 40px Apply button", () => {
    const labels = [...html.matchAll(/<label class="([^"]*)"/g)].map((m) => m[1].split(" "));
    expect(labels).toHaveLength(1); // the month pill; the brand is the design-system dropdown
    for (const cls of labels) expect(cls).toContain("h-10");
    const trigger = html.match(/<button[^>]*data-slot="select-trigger"[^>]*class="([^"]*)"/)![1].split(" ");
    expect(trigger).toContain("h-10");
    const apply = html.match(/<button[^>]*class="([^"]*)"[^>]*>Apply<\/button>/)![1].split(" ");
    expect(apply).toContain("h-10");
  });

  it("monthField={false} (Plan, whose arrows move the month) drops the month box and Apply, and keeps the month as a hidden field", () => {
    const plan = renderToStaticMarkup(<FilterBar month="2026-12" monthField={false} brands={[{ id: 1, name: "B" }]} keep={{ view: "list", month: "2026-12" }} />);
    expect(plan).not.toContain('type="month"');
    expect(plan).not.toContain(">Apply<");
    expect(plan).toMatch(/<input type="hidden" name="month" value="2026-12"/);
    expect(plan).toMatch(/<button[^>]*role="combobox"[^>]*aria-label="Brand"/);
  });

  it("the brand is a labelled combobox that submits name=brand with the chosen id", () => {
    expect(html).not.toContain("<select");
    expect(html).toMatch(/<button[^>]*role="combobox"[^>]*aria-label="Brand"/);
    expect(html).toMatch(/<input[^>]*name="brand"[^>]*value="2"/);
    expect(html).toContain(">C<"); // the chosen brand's name is what shows
  });

  it("the brand dropdown has an All brands entry unless allowAll is false", () => {
    expect(renderToStaticMarkup(<FilterBar month="2026-12" brands={[]} />)).toContain("All brands");
    expect(renderToStaticMarkup(<FilterBar month="2026-12" brands={[{ id: 1, name: "B" }]} brandId={1} allowAll={false} />)).not.toContain("All brands");
  });

  it("choosing a brand applies at once (submitOnChange), as the native select did", () => {
    const r = renderSpied(() => renderToStaticMarkup(<FilterBar month="2026-12" brands={[{ id: 1, name: "B" }]} />));
    expect(r.props("brand").submitOnChange).toBe(true);
  });
});
