import { describe, expect, it } from "vitest";
import { BAD_COST, COORD_MESSAGE, END_BEFORE_START, LOCATION_REQUIRED, SL_MESSAGE, tooLong } from "@/lib/ooh/edits";
import type { OohSite } from "@/lib/ooh/site";
import { EMPTY_FORM, fieldOfMessage, formFromSite, readForm, splitLatLng } from "./site-form-values";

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

  it("splits a Google Maps 'lat, lng' copy into the two boxes", () => {
    expect(splitLatLng("24.582612, 90.394811")).toEqual({ lat: "24.582612", lng: "90.394811" });
    expect(splitLatLng(" 23.79,90.41 ")).toEqual({ lat: "23.79", lng: "90.41" });
    expect(splitLatLng("24.58")).toBeNull();
    expect(splitLatLng("Gulshan, Dhaka")).toBeNull();
  });
});

/** The empty form's fields, written out by hand. */
function readFormFields() {
  return { sl: null, location: "", city: "", brand: "", size: "", start: "", end: "", cost: null, vendor: "", lat: null, lng: null };
}
