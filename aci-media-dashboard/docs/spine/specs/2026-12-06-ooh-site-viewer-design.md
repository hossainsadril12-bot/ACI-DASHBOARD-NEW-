# OOH site viewer: big photo, Google map, details

Date: 6 Dec 2026. Approved by Sadril in chat on 6 Dec 2026 ("Yes, build it"), after two sketches.

## Why

The client asked for a bigger billboard pop-up. The photo shows large on the left. The right side shows the exact
location on a Google map, with the site's details below the map.

Today the pop-up (`src/app/(modules)/ooh/site-dialog.tsx`) is `sm:max-w-2xl`: photo on top, every field listed below.

## Scope

In scope:
- The site pop-up on the OOH Media Performance page (2.3). It opens as it does today: a site row's "Photos of <site>" button, or a
  map pin.
- Layout, photo viewer, Google map with link, empty states, phone and dark mode.
- Tests: unit (static render, URL helpers) and the e2e checks that touch the pop-up.

Out of scope:
- The Home OOH snapshot map, the division map on 2.3, photo upload, the edit form, any data or store change.

## Design

### Size and layout

- The pop-up grows to `sm:max-w-6xl` (about 1150 px), still `max-h-[calc(100dvh-2rem)]` and scrolling inside.
- At `lg` (1024 px) and up: two columns, `minmax(0,1.45fr)` for the photo and `minmax(0,1fr)` for the right side.
- Below `lg`: one column, in this order: photo, map, details.
- The header stays: location as the title, city beside it, the Live pill when live.
- The footer stays: Move pin / Set on map and Edit for the admin only, then Close.

### Left: photo viewer

- The current photo, large, `aspect-[4/3]`, `object-contain` on a muted background, so the whole billboard shows
  whatever the photo's shape. Alt text: `Billboard at <location>`.
- More than one photo: Previous and Next buttons over the photo's left and right edges (icon buttons with
  `aria-label` "Previous photo" / "Next photo", wrapping round), and the thumbnail strip below, as today
  (`aria-label` "Photo n of m", `aria-pressed`).
- No photo: the same dashed box as today, "No billboard photo yet", at the same 4:3 size.

### Right, top: Google map

- A site with a pin: an embedded Google map in an `iframe`, street level (zoom 17), road map, centred on the pin with
  Google's own marker.
  - URL: `https://maps.google.com/maps?q=<lat>,<lng>&z=17&hl=en&output=embed` (no API key). Lat and lng use up to
    6 decimals.
  - `title="Google map of <location>"`, `loading="lazy"`, `referrerPolicy="no-referrer"`, rounded, bordered, 4:3 on
    a phone, fixed height on a computer.
- Under the map: a link "Open in Google Maps", opening
  `https://www.google.com/maps/search/?api=1&query=<lat>,<lng>` in a new tab (`target="_blank"`,
  `rel="noopener noreferrer"`), with an external-link icon.
- A site with no pin: a dashed box the map's size, "Location not set yet". No link. The admin still has Set on map in
  the footer.
- The map needs internet on the viewing computer. Offline, the frame shows the browser's own error and the link is
  still there.

### Right, below the map: details

- The same fields as today, in a 2-column grid: Brand, Location, City / district, Size / format, Vendor, Business,
  Division (pill), Start, End, Cost (BDT), Latitude, Longitude. Numbers tabular.

### Security

- Content-Security-Policy for every page gains `frame-src https://maps.google.com https://www.google.com`. No other
  page uses an iframe today.
- The iframe sends no referrer. Only the site's coordinates go to Google, and only when someone opens a pop-up.
- No new route, data, cookie or dependency. Icons come from `lucide-react`, already used here.

### Copy

No em-dashes in any new visible text.

## Tests

- Unit: the two URL helpers (format, decimals, encoding); the pop-up's static render: a pinned site has the iframe with
  the embed URL and the Open in Google Maps link; a site with no pin has "Location not set yet" and no iframe; one
  photo has no Previous / Next; two photos have both; admin and viewer buttons stay as today.
- e2e (existing OOH specs updated where they touch the pop-up): at 1440 the photo sits left of the map and the map
  sits above the details; at 375 the pop-up fits with no sideways page scroll; Previous / Next switch photos.
  Tests check the iframe's `src`, never Google's content, so they pass offline.

## Assumed

- Road map, not satellite.
- Esc does not close the pop-up while keyboard focus is inside the Google map (the frame keeps the key). The X and
  Close still work. Accepted.

## Change 2: empty fields in words, white division pill text

Date: 6 Dec 2026. Asked by Sadril in chat after testing the viewer ("Why this is empty", "why business is empty",
"Text color must be white").

Why the fields were empty: the data has no value. 3 sites have no vendor saved. A site's business comes from matching
its brand to the Brands list (Phase 4 rule); "Savlon All Brand" is not on that list, so those sites have no business.
The pop-up showed a bare "–", which reads as broken.

In the pop-up's details:
- An empty field shows "Not given" in muted text instead of "–".
- Business, when the site has brand text but no business: "No business", with a muted line below:
  "Brand not on the Brands list". When the brand text is empty too: "Not given".
- Division with no pin: the "Not on map" pill (the same pill the sites table uses) instead of "–".
- The title keeps its current text.

Division pills (pop-up and sites table, one shared pill): the text is always white (`#ffffff`) on the division's
colour. Map labels keep their current colours.
- Update, same day: white on three division colours was under the 4.5:1 readability rule the app tests (Dhaka 2.7,
  Chattogram 3.8, Mymensingh 4.2). Sadril chose deeper pill-only shades: Dhaka `#a66616`, Chattogram `#35843f`,
  Mymensingh `#10837c`. The other five keep the division colour. Every pill reaches 4.5:1; the map is unchanged.

Out of scope: the sites table's empty cells, the data itself, the Brands list.

Tests: unit tests on the pop-up's static render for "Not given", "No business" with its hint, no hint when the brand
is empty, "Not on map" for no pin, and white pill text; the sites table colour test updated to white.
