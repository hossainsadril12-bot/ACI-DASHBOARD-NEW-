import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { ReactNode } from "react";
import { Dialog } from "@/components/ui/dialog";
import { STALE_MESSAGE } from "@/lib/messages";
import type { OohSite } from "@/lib/ooh/site";
import type { OohAdmin } from "./admin-context";
import { SaveError } from "./save-error";
import { DeleteConfirmBody, Field, SiteForm } from "./site-form-dialog";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("../actions", () => ({ saveOohSiteAction: vi.fn() }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

// The Add billboard / Edit form, rendered as it opens. The dialog's popup only renders in a browser, so the form is
// mounted straight under an open Dialog root, which renders its children.

const V1: OohSite = {
  id: "a".repeat(32), sl: 12, location: "Trishal Bus Stand", city: "Mymensingh", brand: "ACI Pure Salt", size: "20x10 ft",
  start: "2026-05-04", end: "2027-05-03", cost: 326094, vendor: "Ad Media", lat: 24.5826, lng: 90.3948, photos: [],
};
const ADMIN: OohAdmin = {
  baseVersionId: 4, pageVersionId: 4, businesses: [{ slug: "salt", name: "Salt" }], sites: [V1],
  brands: new Map([["aci pure salt", "Salt"]]), businessOf: (t) => (t.toLowerCase().includes("aci pure salt") ? "Salt" : null),
  noteVersion: () => {}, dialog: null, open: () => {}, close: () => {},
};
const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&#x27;/g, "'").replace(/\s+/g, " ").trim();
const inDialog = (node: ReactNode) => renderToStaticMarkup(<Dialog open>{node}</Dialog>);
const form = (site: OohSite | null) => inDialog(<SiteForm admin={ADMIN} site={site} focusPhotos={false} onClose={() => {}} onReload={() => {}} />);
const valueOf = (html: string, id: string) => html.match(new RegExp(`<input[^>]*id="${id}"[^>]*value="([^"]*)"`))?.[1] ?? html.match(new RegExp(`<input[^>]*value="([^"]*)"[^>]*id="${id}"`))?.[1];

describe("site form", () => {
  it("fills every box from the site it is given (a reload's new generation gets the refreshed site)", () => {
    expect(valueOf(form(V1), "ooh-site-location")).toBe("Trishal Bus Stand");
    expect(valueOf(form(V1), "ooh-site-city")).toBe("Mymensingh");
    const v2 = form({ ...V1, location: "Trishal Bypass", city: "Mymensingh Sadar", cost: 400000 });
    expect(valueOf(v2, "ooh-site-location")).toBe("Trishal Bypass");
    expect(valueOf(v2, "ooh-site-city")).toBe("Mymensingh Sadar");
    expect(valueOf(v2, "ooh-site-cost")).toBe("400000");
  });

  it("names the business found for the brand, or says it is not on the list", () => {
    expect(text(form(V1))).toContain("Business: Salt");
    expect(text(form({ ...V1, brand: "Mojo" }))).toContain("Business: not on your list");
  });

  it("describes the brand box by the business line only when the line is there", () => {
    expect(form(V1)).toMatch(/<input[^>]*id="ooh-site-brand"[^>]*aria-describedby="ooh-site-business"/);
    const blank = form({ ...V1, brand: "" });
    expect(blank).not.toContain('id="ooh-site-business"');
    expect(blank).not.toMatch(/<input[^>]*id="ooh-site-brand"[^>]*aria-describedby/);
  });

  it("lists a brand not on the list with Add it, named by its visible words", () => {
    expect(form({ ...V1, brand: "Mojo" })).toMatch(/<button[^>]*aria-label="Add it: Mojo to the Brands list"[^>]*>Add it<\/button>/);
  });

  it("offers no Add it for a brand part too long for the Brands list (121+ characters), and says why", () => {
    const long = "X".repeat(121);
    const html = form({ ...V1, brand: `${long} / Mojo` });
    expect(html).not.toContain(`aria-label="Add it: ${long} to the Brands list"`);
    expect(text(html)).toContain("Too long for the Brands list (120 characters at most).");
    expect(html).toContain('aria-label="Add it: Mojo to the Brands list"');
    expect(text(form({ ...V1, brand: "X".repeat(120) }))).not.toContain("Too long for the Brands list");
  });

  it("an edit shows the photos, with No photos yet; Add has no photos and no 'open Edit' hint", () => {
    expect(text(form(V1))).toContain("No photos yet");
    expect(text(form(V1))).toContain("Upload photo");
    const add = text(form(null));
    expect(add).toContain("Add billboard");
    expect(add).not.toContain("No photos yet");
    expect(add).not.toMatch(/Open Edit|from Edit/);
  });

  it("gives Start and End a full row each on a phone, a third each from sm", () => {
    for (const id of ["ooh-site-start", "ooh-site-end"]) {
      expect(form(V1)).toMatch(new RegExp(`<div class="[^"]*\\bcol-span-6 sm:col-span-2\\b[^"]*"><label[^>]*for="${id}"`));
    }
  });
});

describe("site form parts", () => {
  it("puts a field's error under it, and points the box at it", () => {
    const html = renderToStaticMarkup(<Field id="ooh-site-location" label="Location*" error="Location is required." input={{ value: "", onChange: () => {} }} />);
    expect(html).toMatch(/<input[^>]*aria-invalid="true"[^>]*aria-describedby="ooh-site-location-error"[^>]*>\s*<p id="ooh-site-location-error"[^>]*>Location is required\.<\/p>/);
    expect(renderToStaticMarkup(<Field id="x" label="City" input={{ value: "", onChange: () => {} }} />)).not.toMatch(/\saria-(invalid|describedby)="/);
  });

  it("asks before deleting, in the exact words", () => {
    const html = inDialog(<DeleteConfirmBody location="Trishal Bus Stand" busy={false} onDelete={() => {}} />);
    expect(text(html)).toContain("Delete Trishal Bus Stand? You can restore it from Upload History.");
    expect(html).toMatch(/<button[^>]*>Delete<\/button>/);
    expect(html).toMatch(/<button[^>]*>Cancel<\/button>/);
  });

  it("a stale refusal offers Reload; any other refusal does not", () => {
    expect(renderToStaticMarkup(<SaveError error={STALE_MESSAGE} />)).toMatch(/This data changed after you opened it\.[\s\S]*<button[^>]*>Reload<\/button>/);
    expect(renderToStaticMarkup(<SaveError error="Location is required." />)).not.toContain("Reload");
    expect(renderToStaticMarkup(<SaveError error={null} />)).toBe("");
  });
});
