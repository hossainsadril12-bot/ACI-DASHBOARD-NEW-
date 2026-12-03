import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { parsePaste } from "@/lib/ooh/edits";
import { PastePreview, addLabel, pasteUnknown } from "./paste-dialog";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("../actions", () => ({ saveOohSiteAction: vi.fn() }));

// Paste from Excel: the browser parses with parsePaste for the preview only (the server parses again). Rows to add are
// listed; skipped rows show their line, what was pasted and the reason as parsePaste gives it.

const TEXT = [
  "SL\tLocation\tBrand\tSize\tStart\tEnd\tAmount\tVendor\tLatitude\tLongitude",
  "1\tGulshan 1\tACI Pure Salt\t20x10 ft\t2026-12-01\t2026-12-31\t31,000\tAd Media\t23.79\t90.41",
  "x\tBanani 11",
  "\t\tMojo",
  "2\tMirpur 10\tMojo\t\t\t\t5000\tAd Media\t\t",
].join("\n");
const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&#x27;/g, "'").replace(/\s+/g, " ").trim();

describe("paste preview", () => {
  const result = parsePaste(TEXT);
  const html = renderToStaticMarkup(<PastePreview result={result} />);

  it("lists the rows to add", () => {
    const t = text(html);
    expect(t).toContain("2 rows to add");
    expect(t).toMatch(/Gulshan 1.*ACI Pure Salt.*31,000/);
    expect(t).toMatch(/Mirpur 10.*Mojo.*5,000/);
  });

  it("lists the skipped rows with their line and the reason as given", () => {
    const t = text(html);
    expect(t).toContain("2 rows skipped");
    expect(t).toMatch(/Line 3.*Banani 11.*SL isn't a number\./);
    expect(t).toMatch(/Line 4.*Mojo.*No location\./);
  });

  it("names the button by the rows to add", () => {
    expect(addLabel(2)).toBe("Add 2 sites");
    expect(addLabel(1)).toBe("Add 1 site");
  });

  it("finds the pasted brands that aren't on the list, once each", () => {
    expect(pasteUnknown(result.rows, new Map([["aci pure salt", "Salt"]]))).toEqual(["Mojo"]);
  });
});
