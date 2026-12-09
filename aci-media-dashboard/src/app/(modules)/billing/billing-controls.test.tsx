import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { BillingControls, SearchForm } from "./billing-controls";
import { FIELD, SELECT } from "../atl/controls";

describe("billing filter rows on a phone", () => {
  it("give each labelled select the full width below sm and let the form's buttons join the header row", () => {
    const html = renderToStaticMarkup(
      <BillingControls path="/billing/overview" fy={2026} fyOptions={[{ value: "2026", label: "FY 2026-27" }]} />,
    );
    expect(FIELD.split(" ")).toEqual(expect.arrayContaining(["max-sm:w-full"]));
    expect(SELECT.split(" ")).toEqual(expect.arrayContaining(["max-sm:w-full"]));
    expect(html).toMatch(/data-slot="select-trigger"[^>]*class="[^"]*max-sm:w-full/);
    const form = html.match(/^<form[^>]*class="([^"]*)"/)![1].split(" ");
    expect(form).toContain("max-sm:contents");
    expect(html).toContain(`<label class="${FIELD}">`);
  });

  it("gives the search box the full width below sm", () => {
    const html = renderToStaticMarkup(<SearchForm path="/billing/sheet" id="q" q="" placeholder="p" keep={[]} />);
    const input = html.match(/<input id="q"[^>]*class="([^"]*)"/)![1].split(" ");
    expect(input).toEqual(expect.arrayContaining(["max-sm:w-full", "sm:w-72"]));
  });
});
