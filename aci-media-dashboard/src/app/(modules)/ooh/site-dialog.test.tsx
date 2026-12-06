import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { Dialog } from "@/components/ui/dialog";
import type { OohSiteView } from "@/lib/pages/ooh";
import { googleMapEmbedUrl, googleMapsLink } from "@/lib/ooh/google-map";
import { OohAdminProvider } from "./admin/admin-context";
import { SiteDetails } from "./site-dialog";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

// The site pop-up as it opens (mounted under an open Dialog root, since the popup itself only renders in a browser):
// the admin gets Edit beside Close; a viewer gets Close only.

const SITE: OohSiteView = {
  id: "a".repeat(32), sl: "12", location: "Trishal Bus Stand", city: "Mymensingh", brand: "ACI Pure Salt", size: "20x10 ft", vendor: "Ad Media",
  business: "Salt", division: "Mymensingh", start: "2026-05-04", end: "2027-05-03", period: "2026-05-04 → 2027-05-03", live: true, status: "live",
  costText: "3,26,094", perMonthText: "27,175", fyText: "2,74,282", pin: { lat: 24.5826, lng: 90.3948 }, pinText: "24.5826, 90.3948",
  latText: "24.5826", lngText: "90.3948", photos: [],
};
const DATA = { baseVersionId: 4, businesses: [], brandBusiness: [], sites: [] };
const popup = (admin: boolean, site: OohSiteView = SITE) => renderToStaticMarkup(
  <OohAdminProvider data={admin ? DATA : null}>
    <Dialog open><SiteDetails site={site} onClose={() => {}} onPick={() => {}} /></Dialog>
  </OohAdminProvider>,
);
const NO_PIN: OohSiteView = { ...SITE, division: null, pin: null, pinText: "", latText: "", lngText: "" };
const buttons = (html: string) => [...html.matchAll(/<button[^>]*>([^<]*)<\/button>/g)].map((m) => m[1]);

describe("site pop-up", () => {
  it("shows the site's details either way", () => {
    for (const admin of [false, true]) expect(popup(admin)).toContain("Trishal Bus Stand");
  });
  it("the admin gets Edit beside Close", () => {
    expect(buttons(popup(true))).toEqual(expect.arrayContaining(["Edit", "Close"]));
  });
  it("a viewer gets Close and no Edit", () => {
    const b = buttons(popup(false));
    expect(b).toContain("Close");
    expect(b).not.toContain("Edit");
  });
  it("the admin gets Move pin for a pinned site and Set on map for one with no pin", () => {
    expect(buttons(popup(true))).toEqual(expect.arrayContaining(["Move pin", "Edit", "Close"]));
    expect(buttons(popup(true))).not.toContain("Set on map");
    expect(buttons(popup(true, NO_PIN))).toEqual(expect.arrayContaining(["Set on map", "Edit", "Close"]));
  });
  it("a viewer gets neither, pinned or not", () => {
    for (const s of [SITE, NO_PIN]) {
      const b = buttons(popup(false, s));
      expect(b).toContain("Close");
      expect(b).not.toContain("Set on map");
      expect(b).not.toContain("Move pin");
    }
  });
});

const PIN = { lat: 24.5826, lng: 90.3948 };
const amp = (s: string) => s.replaceAll("&", "&amp;");
const ONE_PHOTO: OohSiteView = { ...SITE, photos: ["b".repeat(32)] };
const TWO_PHOTOS: OohSiteView = { ...SITE, photos: ["b".repeat(32), "c".repeat(32)] };

describe("site viewer layout", () => {
  it("a pinned site gets Google's embed at the pin and an Open in Google Maps link in a new tab", () => {
    for (const admin of [false, true]) {
      const html = popup(admin);
      expect(html).toContain(`src="${amp(googleMapEmbedUrl(PIN))}"`);
      expect(html).toContain('title="Google map of Trishal Bus Stand"');
      expect(html).toContain(`href="${amp(googleMapsLink(PIN))}"`);
      expect(html).toMatch(/<a [^>]*target="_blank"/);
      expect(html).toMatch(/<a [^>]*rel="noopener noreferrer"/);
      expect(html).toContain("Open in Google Maps");
      expect(html).not.toContain("Location not set yet");
    }
  });
  it("a site with no pin says Location not set yet, with no map and no link", () => {
    const html = popup(false, NO_PIN);
    expect(html).toContain("Location not set yet");
    expect(html).not.toContain("<iframe");
    expect(html).not.toContain("Open in Google Maps");
  });
  it("photo first, then the map, then the details", () => {
    const html = popup(false);
    const at = (id: string) => html.indexOf(`data-testid="${id}"`);
    expect(at("ooh-site-photo")).toBeGreaterThan(-1);
    expect(at("ooh-site-photo")).toBeLessThan(at("ooh-site-map"));
    expect(at("ooh-site-map")).toBeLessThan(at("ooh-site-details"));
  });
  it("no photo shows the empty box; one photo has no Previous or Next", () => {
    expect(popup(false)).toContain("No billboard photo yet");
    const one = popup(false, ONE_PHOTO);
    expect(one).toContain('alt="Billboard at Trishal Bus Stand"');
    expect(one).not.toContain('aria-label="Previous photo"');
    expect(one).not.toContain('aria-label="Next photo"');
  });
  it("two photos get Previous, Next and a thumbnail each", () => {
    const two = popup(false, TWO_PHOTOS);
    expect(two).toContain('aria-label="Previous photo"');
    expect(two).toContain('aria-label="Next photo"');
    expect(two).toContain('aria-label="Photo 1 of 2"');
    expect(two).toContain('aria-label="Photo 2 of 2"');
  });
  it("every field is still listed", () => {
    const html = popup(false);
    for (const label of ["Brand", "Location", "City / district", "Size / format", "Vendor", "Business", "Division", "Start", "End", "Cost (BDT)", "Latitude", "Longitude"]) {
      expect(html).toContain(`>${label}</dt>`);
    }
  });
});

const details = (html: string) => html.match(/data-testid="ooh-site-details"[\s\S]*?<\/dl>/)![0];

describe("site pop-up empty fields and division pill", () => {
  it("an empty field says Not given, never a bare dash", () => {
    const d = details(popup(false, { ...SITE, vendor: "", size: "  " }));
    expect(d).toContain("Not given");
    expect(d).not.toMatch(/>–</);
  });
  it("brand text with no business says No business and why", () => {
    const d = details(popup(false, { ...SITE, brand: "Savlon All Brand", business: "–" }));
    expect(d).toContain("No business");
    expect(d).toContain("Brand not on the Brands list");
  });
  it("no brand text and no business says Not given, with no hint", () => {
    const d = details(popup(false, { ...SITE, brand: "", business: "–" }));
    expect(d).not.toContain("No business");
    expect(d).not.toContain("Brand not on the Brands list");
    expect(d).toContain("Not given");
  });
  it("a site with no pin shows the Not on map pill for Division", () => {
    const d = details(popup(false, NO_PIN));
    expect(d).toContain("Not on map");
    expect(d).not.toMatch(/>–</);
  });
  it("the division pill has white text on the division colour", () => {
    expect(details(popup(false))).toMatch(/background-color:#10837c;color:#ffffff/i);
  });
});
