import { describe, expect, it } from "vitest";
import { googleMapEmbedUrl, googleMapsLink } from "./google-map";

// The site pop-up's Google map: a keyless embed at street level, and a link that opens the same spot in Google Maps.

describe("googleMapEmbedUrl", () => {
  it("centres the embed on the pin at zoom 17, in English", () => {
    expect(googleMapEmbedUrl({ lat: 24.5826, lng: 90.3948 })).toBe("https://maps.google.com/maps?q=24.5826,90.3948&z=17&hl=en&output=embed");
  });
  it("keeps up to 6 decimals and drops trailing zeros", () => {
    expect(googleMapEmbedUrl({ lat: 23.123456789, lng: 90.1 })).toBe("https://maps.google.com/maps?q=23.123457,90.1&z=17&hl=en&output=embed");
    expect(googleMapEmbedUrl({ lat: 23.75, lng: 90.400000 })).toBe("https://maps.google.com/maps?q=23.75,90.4&z=17&hl=en&output=embed");
  });
});

describe("googleMapsLink", () => {
  it("opens a search at the pin", () => {
    expect(googleMapsLink({ lat: 24.5826, lng: 90.3948 })).toBe("https://www.google.com/maps/search/?api=1&query=24.5826,90.3948");
  });
  it("uses the same 6-decimal coordinates as the embed", () => {
    expect(googleMapsLink({ lat: 23.123456789, lng: 90.1 })).toBe("https://www.google.com/maps/search/?api=1&query=23.123457,90.1");
  });
});
