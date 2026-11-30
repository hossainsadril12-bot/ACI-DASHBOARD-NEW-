import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { prdPage } from "./nav-items";
import { BeingBuiltBody } from "./being-built";

describe("BeingBuiltBody", () => {
  it("names the file; with no upload card the admin gets no link", () => {
    const html = renderToStaticMarkup(<BeingBuiltBody page={prdPage("/ooh")!} admin />);
    expect(html).toContain("This page is being built.");
    expect(html).toContain("It will read: the Billboard master sheet");
    expect(html).not.toContain("/data-entry#card-");
  });
  it("links the admin to the page's upload card when it has one", () => {
    // Every page that reads an uploaded file is built now, so the card is set on a copy of an unbuilt page.
    const html = renderToStaticMarkup(<BeingBuiltBody page={{ ...prdPage("/ooh")!, card: "billing" }} admin />);
    expect(html).toContain('href="/data-entry#card-billing"');
    const link = html.match(/<a [^>]*href="\/data-entry#card-billing"[^>]*>/)?.[0] ?? "";
    expect(link).toMatch(/\bh-10\b/);
    expect(link).not.toMatch(/\bh-9\b/);
  });
  it("gives a viewer no link", () => {
    const html = renderToStaticMarkup(<BeingBuiltBody page={{ ...prdPage("/ooh")!, card: "billing" }} admin={false} />);
    expect(html).toContain("This page is being built.");
    expect(html).not.toContain("/data-entry#card-billing");
  });
  it("shows the note when the page reads no file", () => {
    // Every page with a note is built now, so the note is set on a copy of an unbuilt page.
    const html = renderToStaticMarkup(<BeingBuiltBody page={{ ...prdPage("/ooh")!, files: null, note: "Shows the OOH sites later." }} admin />);
    expect(html).toContain("Shows the OOH sites later.");
    expect(html).not.toContain("It will read");
  });
});
