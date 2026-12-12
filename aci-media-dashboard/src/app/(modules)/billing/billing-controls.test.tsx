import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { BillingControls, LinkGroup, SearchForm } from "./billing-controls";
import { FIELD, SELECT, SHOW } from "../atl/controls";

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
    // The form holds the box, so it must span the row too, or the box is only as wide as the form's content.
    const form = html.match(/^<form[^>]*class="([^"]*)"/)![1].split(" ");
    expect(form).toContain("max-sm:w-full");
  });

  it("makes the fields and their buttons 44 px touch targets below sm", () => {
    expect(SELECT.split(" ")).toContain("max-sm:h-11");
    expect(SHOW.split(" ")).toContain("max-sm:h-11");
  });

  it("lets a field's button fill its own row, or share it in equal halves, below sm", () => {
    // flex-1 (basis 0): alone on a line it fills it; beside another flex-1 control (Download) both get half.
    expect(SHOW.split(" ")).toContain("max-sm:flex-1");
  });

  it("makes the view switch links 44 px tall below sm and keeps 40 px from sm", () => {
    const html = renderToStaticMarkup(<LinkGroup label="Lines" items={[{ key: "a", label: "All lines", href: "/a", active: true }]} />);
    const link = html.match(/<a[^>]*class="([^"]*)"/)![1].split(" ");
    expect(link).toEqual(expect.arrayContaining(["h-10", "max-sm:h-11"]));
  });
});
