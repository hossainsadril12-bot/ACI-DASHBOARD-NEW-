import { describe, expect, it } from "vitest";
import { BAD_COST, COORD_MESSAGE, END_BEFORE_START, LOCATION_REQUIRED, SL_MESSAGE, tooLong } from "@/lib/ooh/edits";
import type { OohSite } from "@/lib/ooh/site";
import { EMPTY_FORM, clearedErrors, fieldOfMessage, firstInvalid, formFromSite, formView, readForm, reloadStep, splitLatLng, versionAhead } from "./site-form-values";

// The Add billboard / Edit form keeps every box as text; readForm turns it into the site fields with the same rules and
// messages the server uses (SiteFieldsSchema), so an error shows under its box before and after the round trip.

const SITE: OohSite = {
  id: "a".repeat(32), sl: 12, location: "Trishal Bus Stand", city: "Mymensingh", brand: "ACI Pure Salt", size: "20x10 ft",
  start: "2026-05-04", end: "2027-05-03", cost: 326094.5, vendor: "Ad Media", lat: 24.582612, lng: 90.394811, photos: ["b".repeat(32)],
};

describe("site form values", () => {
  it("fills the boxes from the stored site, full precision", () => {
    expect(formFromSite(SITE)).toEqual({
      sl: "12", location: "Trishal Bus Stand", city: "Mymensingh", brand: "ACI Pure Salt", size: "20x10 ft", start: "2026-05-04",
      end: "2027-05-03", cost: "326094.5", vendor: "Ad Media", lat: "24.582612", lng: "90.394811",
    });
    expect(formFromSite({ ...SITE, sl: null, cost: null, lat: null, lng: null })).toMatchObject({ sl: "", cost: "", lat: "", lng: "" });
  });

  it("reads the boxes back into the same fields (photos and id are not form fields)", () => {
    expect(readForm(formFromSite(SITE))).toEqual({
      ok: true,
      fields: {
        sl: 12, location: "Trishal Bus Stand", city: "Mymensingh", brand: "ACI Pure Salt", size: "20x10 ft", start: "2026-05-04",
        end: "2027-05-03", cost: 326094.5, vendor: "Ad Media", lat: 24.582612, lng: 90.394811,
      },
    });
  });

  it("reads blanks as null and a cost with Indian grouping commas as a number", () => {
    const r = readForm({ ...EMPTY_FORM, location: "Gulshan 1", cost: "3,26,094" });
    expect(r).toEqual({ ok: true, fields: { ...readFormFields(), location: "Gulshan 1", cost: 326094 } });
  });

  it("puts each rule's exact message under its box", () => {
    expect(readForm(EMPTY_FORM)).toEqual({ ok: false, errors: { location: LOCATION_REQUIRED } });
    expect(readForm({ ...EMPTY_FORM, location: "X", lat: "24.5" })).toEqual({ ok: false, errors: { lat: COORD_MESSAGE } });
    expect(readForm({ ...EMPTY_FORM, location: "X", lat: "24.5", lng: "120" })).toEqual({ ok: false, errors: { lat: COORD_MESSAGE } });
    expect(readForm({ ...EMPTY_FORM, location: "X", start: "2026-05-04", end: "2026-05-01" })).toEqual({ ok: false, errors: { end: END_BEFORE_START } });
    expect(readForm({ ...EMPTY_FORM, location: "X", cost: "-5" })).toEqual({ ok: false, errors: { cost: BAD_COST } });
    expect(readForm({ ...EMPTY_FORM, location: "X", cost: "abc" })).toEqual({ ok: false, errors: { cost: BAD_COST } });
    expect(readForm({ ...EMPTY_FORM, location: "X", sl: "1.5" })).toEqual({ ok: false, errors: { sl: SL_MESSAGE } });
  });

  it("finds the box for a message the server sent back", () => {
    expect(fieldOfMessage(LOCATION_REQUIRED)).toBe("location");
    expect(fieldOfMessage(COORD_MESSAGE)).toBe("lat");
    expect(fieldOfMessage(END_BEFORE_START)).toBe("end");
    expect(fieldOfMessage(BAD_COST)).toBe("cost");
    expect(fieldOfMessage(SL_MESSAGE)).toBe("sl");
    expect(fieldOfMessage(tooLong("Vendor", 200))).toBe("vendor");
    expect(fieldOfMessage("This data changed after you opened it. Reload to see the latest, then make your change again.")).toBeNull();
  });

  it("a changed box clears its own error, and the errors it shares (lat/lng, start/end)", () => {
    const all = { sl: SL_MESSAGE, lat: COORD_MESSAGE, end: END_BEFORE_START, cost: BAD_COST };
    expect(clearedErrors(all, "sl")).toEqual({ lat: COORD_MESSAGE, end: END_BEFORE_START, cost: BAD_COST });
    expect(clearedErrors(all, "lng")).toEqual({ sl: SL_MESSAGE, end: END_BEFORE_START, cost: BAD_COST });
    expect(clearedErrors(all, "lat")).toEqual({ sl: SL_MESSAGE, end: END_BEFORE_START, cost: BAD_COST });
    expect(clearedErrors(all, "start")).toEqual({ sl: SL_MESSAGE, lat: COORD_MESSAGE, cost: BAD_COST });
    expect(clearedErrors(all, "end")).toEqual({ sl: SL_MESSAGE, lat: COORD_MESSAGE, cost: BAD_COST });
  });

  it("finds the first box with an error, in the form's order", () => {
    expect(firstInvalid({ cost: BAD_COST, location: LOCATION_REQUIRED, lat: COORD_MESSAGE })).toBe("location");
    expect(firstInvalid({ lat: COORD_MESSAGE, end: END_BEFORE_START })).toBe("end");
    expect(firstInvalid({})).toBeNull();
  });

  it("splits a Google Maps 'lat, lng' copy into the two boxes", () => {
    expect(splitLatLng("24.582612, 90.394811")).toEqual({ lat: "24.582612", lng: "90.394811" });
    expect(splitLatLng(" 23.79,90.41 ")).toEqual({ lat: "23.79", lng: "90.41" });
    expect(splitLatLng("24.58")).toBeNull();
    expect(splitLatLng("Gulshan, Dhaka")).toBeNull();
  });
});

// Reload after a stale refusal: the form waits for the page's new version, then starts again from the refreshed site
// (a new generation remounts it with the other person's values and no stale message).
describe("reload and the edit form", () => {
  it("waits while the page still shows the version the stale refusal came from", () => {
    const s = { gen: 0, awaiting: 5 };
    expect(reloadStep(s, 5)).toBe(s);
  });
  it("starts a new generation once the refreshed version arrives", () => {
    expect(reloadStep({ gen: 0, awaiting: 5 }, 6)).toEqual({ gen: 1, awaiting: null });
    expect(reloadStep({ gen: 3, awaiting: null }, 9)).toEqual({ gen: 3, awaiting: null });
  });
  it("keeps the same object when nothing changes, so the render does not loop", () => {
    const s = { gen: 2, awaiting: null };
    expect(reloadStep(s, 7)).toBe(s);
  });
  it("shows the form, waits for a just-added site, or says the site is gone", () => {
    expect(formView({ siteId: null, found: false, pageVersion: 4, awaitVersion: null })).toBe("form");
    expect(formView({ siteId: "a", found: true, pageVersion: 4, awaitVersion: null })).toBe("form");
    expect(formView({ siteId: "a", found: false, pageVersion: 4, awaitVersion: 5 })).toBe("loading");
    expect(formView({ siteId: "a", found: false, pageVersion: null, awaitVersion: 1 })).toBe("loading");
    expect(formView({ siteId: "a", found: false, pageVersion: 5, awaitVersion: 5 })).toBe("gone");
    expect(formView({ siteId: "a", found: false, pageVersion: 6, awaitVersion: null })).toBe("gone");
  });
  // Edit opened right after this page's own write (a pin, an earlier edit): the page still shows the old site, but the
  // save would go against the new version and write the old values back. The form waits for the page to catch up.
  it("waits when the site is found but the page is still behind the version a save would go against", () => {
    expect(formView({ siteId: "a", found: true, pageVersion: 4, awaitVersion: 5 })).toBe("loading");
    expect(formView({ siteId: "a", found: true, pageVersion: null, awaitVersion: 5 })).toBe("loading");
  });
  it("shows the form once the page has caught up (or gone past)", () => {
    expect(formView({ siteId: "a", found: true, pageVersion: 5, awaitVersion: 5 })).toBe("form");
    expect(formView({ siteId: "a", found: true, pageVersion: 7, awaitVersion: 5 })).toBe("form");
  });
  it("Add never waits: it sends no values from the page", () => {
    expect(formView({ siteId: null, found: false, pageVersion: 4, awaitVersion: 5 })).toBe("form");
  });
  it("the version the page is behind: this page's last write when the page has not caught up yet, else none", () => {
    expect(versionAhead(5, 4)).toBe(5);
    expect(versionAhead(5, null)).toBe(5);
    expect(versionAhead(5, 5)).toBeNull();
    expect(versionAhead(5, 6)).toBeNull();
    expect(versionAhead(null, null)).toBeNull();
  });
});

/** The empty form's fields, written out by hand. */
function readFormFields() {
  return { sl: null, location: "", city: "", brand: "", size: "", start: "", end: "", cost: null, vendor: "", lat: null, lng: null };
}
