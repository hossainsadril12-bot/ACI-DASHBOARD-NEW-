import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { BillingCards } from "./billing-parts";

describe("BillingCards", () => {
  it("uses the shared card gap, 12px on a phone and 24px from md", () => {
    const cards = [{ key: "billed", label: "Billed", text: "1" }, { key: "unbilled", label: "Unbilled", text: "2" }];
    const html = renderToStaticMarkup(<BillingCards prefix="bo" cards={cards as never} />);
    expect(html).toMatch(/^<div data-card-grid="" class="[^"]*\bgap-3 md:gap-6\b/);
    expect(html).not.toMatch(/md:gap-4/);
  });
});
