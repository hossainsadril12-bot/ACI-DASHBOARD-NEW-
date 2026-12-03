import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { Dialog } from "@/components/ui/dialog";
import type { OohSiteView } from "@/lib/pages/ooh";
import { OohAdminProvider } from "./admin/admin-context";
import { SiteDetails } from "./site-dialog";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

// The site pop-up as it opens (mounted under an open Dialog root, since the popup itself only renders in a browser):
// the admin gets Edit beside Close; a viewer gets Close only.

const SITE: OohSiteView = {
  id: "a".repeat(32), sl: "12", location: "Trishal Bus Stand", city: "Mymensingh", brand: "ACI Pure Salt", size: "20x10 ft", vendor: "Ad Media",
  business: "Salt", division: "Mymensingh", start: "2026-05-04", end: "2027-05-03", period: "2026-05-04 → 2027-05-03", live: true,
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
