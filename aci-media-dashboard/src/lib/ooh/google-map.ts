// The site pop-up's Google map. A keyless embed centred on the pin (Google draws its own marker) and a link that opens
// the same spot in Google Maps in a new tab. The pop-up is the only caller; the site CSP allows frames from these two
// Google hosts only (next.config.ts).

export type LatLng = { lat: number; lng: number };

/** Up to 6 decimals (about 10 cm), no trailing zeros: 90.400000 → "90.4". */
const coord = (n: number) => String(Number(n.toFixed(6)));
const query = (pin: LatLng) => `${coord(pin.lat)},${coord(pin.lng)}`;

export function googleMapEmbedUrl(pin: LatLng): string {
  return `https://maps.google.com/maps?q=${query(pin)}&z=17&hl=en&output=embed`;
}

export function googleMapsLink(pin: LatLng): string {
  return `https://www.google.com/maps/search/?api=1&query=${query(pin)}`;
}
