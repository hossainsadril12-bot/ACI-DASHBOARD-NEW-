# OOH Site Viewer Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use subagent-driven-dev (recommended) or executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Turn the OOH site pop-up into a large viewer: the photo on the left, an embedded Google map on the top right, the site's details below the map.

**Spec:** `docs/spine/specs/2026-12-06-ooh-site-viewer-design.md` (approved by Sadril, 6 Dec 2026).

**Architecture:** Two pure URL helpers in `src/lib/ooh/google-map.ts` build the Google embed and link URLs from a pin. The site-wide Content-Security-Policy allows frames from Google only. `site-dialog.tsx` keeps its exports (`SiteDialog`, `SiteDetails`, `photoUrl`) and gets a new layout: a two-column grid at `lg`, one column below.

**Tech Stack:** Next.js 16 App Router, React 19, Tailwind 4, shadcn on base-ui, lucide-react, Vitest (static `renderToStaticMarkup`, no DOM env), Playwright.

## Global Constraints

- The pop-up opens as today (a site row's "Photos of <site>" button, or a map pin). Admin-only buttons (Move pin / Set on map, Edit) stay admin-only; a viewer gets Close only.
- Size: `sm:max-w-6xl`, `max-h-[calc(100dvh-2rem)]`, scrolls inside.
- At `lg` and up: grid `lg:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)]`; photo left; right column = map on top, details below. Below `lg`: one column: photo, map, details.
- Photo: `aspect-[4/3]`, `object-contain` on `bg-muted`; alt `Billboard at <location>`. More than one photo: Previous / Next icon buttons (`aria-label` "Previous photo" / "Next photo", wrapping round) and the thumbnail strip (`aria-label` "Photo n of m", `aria-pressed`). No photo: dashed box "No billboard photo yet".
- Map with a pin: `iframe` src `https://maps.google.com/maps?q=<lat>,<lng>&z=17&hl=en&output=embed`, title `Google map of <location>`, `loading="lazy"`, `referrerPolicy="no-referrer"`. Link "Open in Google Maps" to `https://www.google.com/maps/search/?api=1&query=<lat>,<lng>`, `target="_blank"`, `rel="noopener noreferrer"`. Coordinates: up to 6 decimals, no trailing zeros.
- Map with no pin: dashed box "Location not set yet", no iframe, no link.
- Details: Brand, Location, City / district, Size / format, Vendor, Business, Division (pill), Start, End, Cost (BDT), Latitude, Longitude, in a 2-column grid; numbers `tabular-nums`.
- Test ids: `ooh-site-photo` (left column), `ooh-site-map` (map block), `ooh-site-details` (the `dl`).
- Light and dark mode both readable (text 4.5:1). No sideways page scroll at 375 px.
- No em-dash (`—`) or en-dash (`–` as a separator) in any NEW visible text. The existing `DASH` placeholder for empty values stays.
- Icons from `lucide-react` only (already a dependency). No new dependency.
- UI work: the implementer reads `C:/Users/Sadri/.agents/skills/design-taste-frontend/SKILL.md` first and applies what fits product UI (contrast, one accent, one radius scale `rounded-lg`, dark mode, no AI tells).

**Security constraints** (from `security-standard` section 1 and 2):
- No secrets in code. No API key: the Google embed used is keyless.
- Any new or changed service sends security headers: the site CSP keeps `frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'` and gains `frame-src https://maps.google.com https://www.google.com`. The photo route's own CSP (`default-src 'none'; img-src 'self'`) is unchanged.
- No new route, upload, cookie or data. Tests never touch `D:/media-mind-data`.

---

## File Structure

- Create `src/lib/ooh/google-map.ts`. Seam: `googleMapEmbedUrl(pin: LatLng): string`, `googleMapsLink(pin: LatLng): string`, `type LatLng = { lat: number; lng: number }`.
- Create `src/lib/ooh/google-map.test.ts`.
- Modify `next.config.ts` (site CSP) and `src/server/next-config-headers.test.ts` (`SITE_CSP`).
- Modify `src/app/(modules)/ooh/site-dialog.tsx`. Seam unchanged: `SiteDialog({ site, onClose, onPick })`, `SiteDetails({ site, onClose, onPick })`, `photoUrl(id)`.
- Modify `src/app/(modules)/ooh/site-dialog.test.tsx`.
- Modify `e2e/ooh-edit.spec.ts` (the site pop-up joins `DIALOGS`; new last test 13).

---

### Task 1: Google map URL helpers and the frame CSP

**Files:**
- Create: `src/lib/ooh/google-map.ts`
- Create: `src/lib/ooh/google-map.test.ts`
- Modify: `next.config.ts` (the `"/:path*"` Content-Security-Policy value)
- Modify: `src/server/next-config-headers.test.ts` (the `SITE_CSP` constant)

**Interfaces:**
- Consumes: nothing.
- Produces: `export type LatLng = { lat: number; lng: number }`; `export function googleMapEmbedUrl(pin: LatLng): string`; `export function googleMapsLink(pin: LatLng): string`.

- [ ] **Step 1: Write the failing tests**

`src/lib/ooh/google-map.test.ts`:

```ts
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
```

In `src/server/next-config-headers.test.ts`, change the `SITE_CSP` constant to:

```ts
const SITE_CSP = "frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'; frame-src https://maps.google.com https://www.google.com";
```

- [ ] **Step 2: Run the tests to see them fail**

Run: `npx vitest run src/lib/ooh/google-map.test.ts src/server/next-config-headers.test.ts`
Expected: FAIL. google-map: cannot resolve `./google-map`. Headers: the CSP value differs.

- [ ] **Step 3: Write the helpers**

`src/lib/ooh/google-map.ts`:

```ts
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
```

In `next.config.ts`, the `"/:path*"` CSP header becomes:

```ts
          { key: "Content-Security-Policy", value: "frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'; frame-src https://maps.google.com https://www.google.com" },
```

- [ ] **Step 4: Run the tests to see them pass**

Run: `npx vitest run src/lib/ooh/google-map.test.ts src/server/next-config-headers.test.ts`
Expected: PASS (all).

- [ ] **Step 5: Commit**

```bash
git add src/lib/ooh/google-map.ts src/lib/ooh/google-map.test.ts next.config.ts src/server/next-config-headers.test.ts
git commit -m "feat(ooh): Google map embed and link URLs for a site pin; CSP allows Google map frames"
```

---

### Task 2: The large site viewer (photo left, map above details)

**Files:**
- Modify: `src/app/(modules)/ooh/site-dialog.tsx`
- Modify: `src/app/(modules)/ooh/site-dialog.test.tsx`
- Modify: `e2e/ooh-edit.spec.ts`

**Interfaces:**
- Consumes: `googleMapEmbedUrl`, `googleMapsLink` from `@/lib/ooh/google-map` (Task 1). `OohSiteView` from `@/lib/pages/ooh`: `pin: { lat: number; lng: number } | null`, `photos: string[]`, `location`, `city`, `live`, and the text fields used today.
- Produces: unchanged exports `SiteDialog`, `SiteDetails`, `photoUrl`. Test ids `ooh-site-photo`, `ooh-site-map`, `ooh-site-details`.

- [ ] **Step 1: Read the design skill**

Read `C:/Users/Sadri/.agents/skills/design-taste-frontend/SKILL.md`. This is product UI inside an existing design system (shadcn, the app's tokens): apply its contrast, dark-mode, radius-lock, colour-lock, copy and no-em-dash rules; ignore its landing-page rules.

- [ ] **Step 2: Write the failing unit tests**

Add to `src/app/(modules)/ooh/site-dialog.test.tsx` (keep the existing tests; add the import at the top):

```tsx
import { googleMapEmbedUrl, googleMapsLink } from "@/lib/ooh/google-map";
```

```tsx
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
```

- [ ] **Step 3: Run them to see them fail**

Run: `npx vitest run "src/app/(modules)/ooh/site-dialog.test.tsx"`
Expected: FAIL on the new layout tests (no iframe, no test ids, no Previous / Next). The 5 existing tests still pass.

- [ ] **Step 4: Write the viewer**

Replace `src/app/(modules)/ooh/site-dialog.tsx` with:

```tsx
"use client";

import { useState, type ReactNode } from "react";
import { ChevronLeft, ChevronRight, ExternalLink } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { googleMapEmbedUrl, googleMapsLink } from "@/lib/ooh/google-map";
import type { OohSiteView } from "@/lib/pages/ooh";
import { DASH } from "@/lib/pages/ooh-texts";
import { cn } from "@/lib/utils";
import { useOohAdmin } from "./admin/admin-context";
import { DivisionPill, LivePill, orDash } from "./ooh-pills";

// The site pop-up: a large viewer, read-only. The photo on the left; on the right, the site's exact spot on a Google
// map with a link to Google Maps, then every field. One column below lg: photo, map, details. Esc or Close shuts it
// (Esc does nothing while keyboard focus is inside the Google map frame; Close and the X still work).
// Photos are served at /api/ooh/photos/<id>. The admin also gets Edit, which swaps this pop-up for the edit form, and
// Set on map / Move pin, which closes it and starts pick mode on the map.

export const photoUrl = (id: string) => `/api/ooh/photos/${encodeURIComponent(id)}`;

export function SiteDialog({ site, onClose, onPick }: { site: OohSiteView | null; onClose(): void; onPick?: (id: string) => void }) {
  // Keeps the last site while the pop-up fades out after closing.
  const [last, setLast] = useState(site);
  if (site && site !== last) setLast(site);
  const shown = site ?? last;
  return (
    <Dialog open={site !== null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent showCloseButton={false} className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-6xl">
        {shown && <SiteDetails key={shown.id} site={shown} onClose={onClose} onPick={onPick && (() => onPick(shown.id))} />}
      </DialogContent>
    </Dialog>
  );
}

const NUMERIC = new Set(["Start", "End", "Cost (BDT)", "Latitude", "Longitude"]);

/** The pop-up's content: photo, map, every field, Close, and for the admin only Set on map / Move pin and Edit. */
export function SiteDetails({ site, onClose, onPick }: { site: OohSiteView; onClose(): void; onPick?: () => void }) {
  const admin = useOohAdmin();
  const fields: [string, ReactNode][] = [
    ["Brand", orDash(site.brand)],
    ["Location", orDash(site.location)],
    ["City / district", orDash(site.city)],
    ["Size / format", orDash(site.size)],
    ["Vendor", orDash(site.vendor)],
    ["Business", orDash(site.business)],
    ["Division", site.division ? <DivisionPill name={site.division} /> : DASH],
    ["Start", orDash(site.start)],
    ["End", orDash(site.end)],
    ["Cost (BDT)", orDash(site.costText)],
    ["Latitude", orDash(site.latText)],
    ["Longitude", orDash(site.lngText)],
  ];
  return (
    <>
      <DialogHeader>
        <DialogTitle className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 pr-2">
          <span className="min-w-0 break-words">{orDash(site.location)}</span>
          {site.city && <span className="text-base font-normal text-muted-foreground">{site.city}</span>}
          {site.live && <LivePill />}
        </DialogTitle>
        <DialogDescription className="sr-only">Billboard site photo, map and details</DialogDescription>
      </DialogHeader>
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)]">
        <Photos photos={site.photos} location={site.location} />
        <div className="flex min-w-0 flex-col gap-5">
          <SiteMap pin={site.pin} location={site.location} />
          <dl data-testid="ooh-site-details" className="grid grid-cols-2 gap-x-6 gap-y-3">
            {fields.map(([label, value]) => (
              <div key={label} className="min-w-0 border-b border-border/60 pb-2">
                <dt className="text-xs text-muted-foreground">{label}</dt>
                <dd className={cn("mt-0.5 break-words text-foreground", NUMERIC.has(label) && "tabular-nums")}>{value}</dd>
              </div>
            ))}
          </dl>
        </div>
      </div>
      <DialogFooter showCloseButton>
        {admin && onPick && (
          <Button type="button" variant="outline" onClick={() => { onClose(); onPick(); }}>{site.division ? "Move pin" : "Set on map"}</Button>
        )}
        {admin && (
          <Button type="button" variant="outline" onClick={() => { onClose(); admin.open({ kind: "edit", siteId: site.id }); }}>Edit</Button>
        )}
      </DialogFooter>
    </>
  );
}

const EMPTY_BOX = "flex items-center justify-center rounded-lg border border-dashed border-border bg-gray-50 px-4 text-center text-sm text-muted-foreground dark:bg-muted/40";

function Photos({ photos, location }: { photos: string[]; location: string }) {
  const [i, setI] = useState(0);
  if (!photos.length) {
    return <div data-testid="ooh-site-photo" className={cn(EMPTY_BOX, "aspect-[4/3]")}>No billboard photo yet</div>;
  }
  const at = Math.min(i, photos.length - 1);
  const current = photos[at];
  const go = (step: number) => setI((at + step + photos.length) % photos.length);
  return (
    <div data-testid="ooh-site-photo" className="min-w-0 space-y-3">
      <div className="relative">
        {/* eslint-disable-next-line @next/next/no-img-element -- served by our own route; sizes vary per upload */}
        <img src={photoUrl(current)} alt={`Billboard at ${location}`} className="aspect-[4/3] w-full rounded-lg bg-muted object-contain" />
        {photos.length > 1 && (
          <>
            <Button type="button" variant="secondary" size="icon" aria-label="Previous photo" onClick={() => go(-1)}
              className="absolute top-1/2 left-3 -translate-y-1/2 rounded-full shadow-sm">
              <ChevronLeft aria-hidden="true" />
            </Button>
            <Button type="button" variant="secondary" size="icon" aria-label="Next photo" onClick={() => go(1)}
              className="absolute top-1/2 right-3 -translate-y-1/2 rounded-full shadow-sm">
              <ChevronRight aria-hidden="true" />
            </Button>
          </>
        )}
      </div>
      {photos.length > 1 && (
        <div className="flex flex-wrap gap-2">
          {photos.map((p, n) => (
            <button key={p} type="button" onClick={() => setI(n)} aria-label={`Photo ${n + 1} of ${photos.length}`} aria-pressed={p === current}
              className={cn("overflow-hidden rounded-md ring-offset-2 ring-offset-popover", p === current ? "ring-2 ring-primary" : "opacity-80 hover:opacity-100")}>
              {/* eslint-disable-next-line @next/next/no-img-element -- as above */}
              <img src={photoUrl(p)} alt="" className="h-[52px] w-[72px] object-cover" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

const MAP_SIZE = "aspect-[4/3] w-full lg:aspect-auto lg:h-72";

function SiteMap({ pin, location }: { pin: OohSiteView["pin"]; location: string }) {
  if (!pin) return <div data-testid="ooh-site-map" className={cn(EMPTY_BOX, MAP_SIZE)}>Location not set yet</div>;
  return (
    <div data-testid="ooh-site-map" className="min-w-0 space-y-2">
      <iframe src={googleMapEmbedUrl(pin)} title={`Google map of ${location || "this site"}`} loading="lazy" referrerPolicy="no-referrer"
        className={cn(MAP_SIZE, "rounded-lg border border-border bg-muted")} />
      <a href={googleMapsLink(pin)} target="_blank" rel="noopener noreferrer"
        className="inline-flex items-center gap-1.5 text-sm font-medium text-primary underline-offset-4 hover:underline">
        Open in Google Maps
        <ExternalLink aria-hidden="true" className="size-3.5" />
      </a>
    </div>
  );
}
```

Check before moving on, and adjust only what does not fit this codebase (report every change):
- `Button` in `src/components/ui/button.tsx` has `size="icon"` and `variant="secondary"`; use the nearest existing names if not.
- `ChevronLeft`, `ChevronRight`, `ExternalLink` exist in the installed `lucide-react`; use the nearest existing names if not.
- `text-primary` on the popover background reads at 4.5:1 or more in light and dark. If not, use the link colour other pages already use.

- [ ] **Step 5: Run the unit tests to see them pass**

Run: `npx vitest run "src/app/(modules)/ooh/site-dialog.test.tsx" src/lib/ooh/google-map.test.ts`
Expected: PASS (all, old and new).

- [ ] **Step 6: Add the e2e checks**

In `e2e/ooh-edit.spec.ts`:

1. Import the helpers at the top, beside the other `../src/lib/ooh/...` imports:

```ts
import { googleMapEmbedUrl, googleMapsLink } from "../src/lib/ooh/google-map";
```

2. Add the site pop-up to `DIALOGS` (last entry), so tests 11 (phone, 375 px) and 12 (dark mode) cover it:

```ts
  { name: "Site pop-up", button: (p) => rowOf(p, SITE).getByRole("button", { name: SITE, exact: true }) },
```

If `label(d)` or `showDialog` assume an admin heading the pop-up lacks, adapt them minimally and say so in the report.

3. Add a new last test in the file:

```ts
test("13. the site pop-up: photo left, Google map above the details, Previous and Next, one column at 375", async () => {
  await open(page);
  // A second photo, through Edit, so Previous and Next show.
  const edit = await openDialog(page, page.getByRole("button", { name: `Edit ${SITE}`, exact: true }));
  await expect(edit.getByRole("heading", { name: "Edit billboard" })).toBeVisible();
  await edit.getByLabel("Choose a photo").setInputFiles({ name: "billboard-2.jpg", mimeType: "image/jpeg", buffer: jpeg });
  await expect(edit.getByRole("img", { name: `Photo 2 of ${SITE}` })).toBeVisible({ timeout: 30_000 });
  await edit.getByRole("button", { name: "Save", exact: true }).click();
  await expect(toast(page, `Saved ${SITE}.`)).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  const stored = (await activeSites())!.data.find((s) => s.location === SITE)!;
  expect(stored.photos).toHaveLength(2);
  const [first, second] = stored.photos;
  const pin = { lat: stored.lat!, lng: stored.lng! };

  const openPopup = () => openDialog(page, rowOf(page, SITE).getByRole("button", { name: SITE, exact: true }));
  let popup = await openPopup();
  const big = () => popup.getByTestId("ooh-site-photo").getByRole("img", { name: `Billboard at ${SITE}` });
  await expect(big()).toHaveAttribute("src", `/api/ooh/photos/${first}`);

  // Google's embed at the site's pin, and the link. Only our own markup is checked, so this passes offline.
  const map = popup.getByTestId("ooh-site-map");
  await expect(map.locator("iframe")).toHaveAttribute("src", googleMapEmbedUrl(pin));
  await expect(map.locator("iframe")).toHaveAttribute("title", `Google map of ${SITE}`);
  const link = map.getByRole("link", { name: "Open in Google Maps" });
  await expect(link).toHaveAttribute("href", googleMapsLink(pin));
  await expect(link).toHaveAttribute("target", "_blank");

  // Previous and Next go round.
  await popup.getByRole("button", { name: "Next photo" }).click();
  await expect(big()).toHaveAttribute("src", `/api/ooh/photos/${second}`);
  await popup.getByRole("button", { name: "Next photo" }).click();
  await expect(big()).toHaveAttribute("src", `/api/ooh/photos/${first}`);
  await popup.getByRole("button", { name: "Previous photo" }).click();
  await expect(big()).toHaveAttribute("src", `/api/ooh/photos/${second}`);

  // At 1280 (lg and up): the photo is left of the map, and the map sits above the details in the same column.
  const boxes = async () => Promise.all(["ooh-site-photo", "ooh-site-map", "ooh-site-details"].map(async (id) => (await popup.getByTestId(id).boundingBox())!));
  let [ph, mp, dt] = await boxes();
  expect(ph.x + ph.width, "photo left of the map").toBeLessThanOrEqual(mp.x);
  expect(mp.y + mp.height, "map above the details").toBeLessThanOrEqual(dt.y);
  expect(Math.abs(mp.x - dt.x), "map and details share a column").toBeLessThan(2);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);

  // At 375: one column, photo then map then details, inside the screen.
  await page.setViewportSize({ width: 375, height: 812 });
  try {
    await open(page);
    popup = await openPopup();
    [ph, mp, dt] = await boxes();
    expect(ph.y + ph.height, "photo above the map").toBeLessThanOrEqual(mp.y);
    expect(mp.y + mp.height, "map above the details").toBeLessThanOrEqual(dt.y);
    const box = (await popup.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(375);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
  } finally {
    await page.setViewportSize({ width: 1280, height: 900 });
  }
});
```

Use the file's own helpers (`open`, `openDialog`, `rowOf`, `toast`, `activeSites`, `jpeg`). If a name differs, use the file's name and say so in the report. Press Escape only when focus is not inside the iframe (it is not, after a button click).

- [ ] **Step 7: Run the e2e file**

Run (the dev server on 3100 starts itself; the setup projects and the Phase 4 walk run first as dependencies, about 3 minutes):
`npx playwright test e2e/ooh-edit.spec.ts --reporter=line`
Expected: PASS, all tests including 11, 12 and 13.
Known flake: test 4 (`Set on map ... click outside Bangladesh`) failed once on main and passed on rerun; rerun once before investigating.

- [ ] **Step 8: Run the OOH page spec and the full unit suite**

Run: `npx playwright test e2e/ooh-page.spec.ts --reporter=line` then `npx vitest run`
Expected: PASS. `ooh-page.spec.ts:236` checks "No billboard photo yet" in the pop-up and must still pass.

- [ ] **Step 9: Commit**

```bash
git add "src/app/(modules)/ooh/site-dialog.tsx" "src/app/(modules)/ooh/site-dialog.test.tsx" e2e/ooh-edit.spec.ts
git commit -m "feat(ooh): large site viewer, photo left, Google map above the details"
```

---

## After the tasks (controller)

1. Browser check on a scratch store (never `D:/media-mind-data`): 1440 light and dark, 375, a site with 2 photos, a site with no pin, a site with no photo. Screenshots to Sadril.
2. Final whole-branch review, release checks (`npm ci`, `npm audit --omit=dev`, `npx vitest run`, `npx next build`, full `npx playwright test`), merge `--no-ff` into main, push main and `ooh-site-viewer` to `personal`.

---

## Task 3: Empty fields in words, white division pill text (spec "Change 2")

**Files:**
- Modify: `src/app/(modules)/ooh/ooh-pills.tsx` (DivisionPill)
- Modify: `src/app/(modules)/ooh/site-dialog.tsx` (the `fields` list in `SiteDetails`)
- Test: `src/app/(modules)/ooh/site-dialog.test.tsx`, `src/app/(modules)/ooh/ooh-body.test.tsx`

**Interfaces:**
- Consumes: `OohSiteView` (`business` is the business name or `DASH` "–" when none), `DASH` from `@/lib/pages/ooh-texts`.
- Produces: no new exports. `DivisionPill` keeps its signature; its inline style becomes
  `{ backgroundColor: <division colour>, color: "#ffffff" }`.

- [ ] **Step 1: Write the failing tests** (append to `site-dialog.test.tsx`)

```tsx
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
    expect(details(popup(false))).toMatch(/background-color:#118a83;color:#ffffff/i);
  });
});
```

In `ooh-body.test.tsx`, test "division pills and map labels use the text colour that reads on the division colour",
replace the comment and the two pill lines with:

```tsx
    // Division pills always take white text (Sadril, 6 Dec 2026). Map labels keep the best-reading colour.
    expect(rows[2]).toMatch(/background-color:\s*#118a83;\s*color:\s*#ffffff/i);
    expect(rows[1]).toMatch(/background-color:\s*#e08a1e;\s*color:\s*#ffffff/i);
```

Rename that test to "division pills take white text; map labels use the text colour that reads on the division colour".
Leave its map assertions as they are.

- [ ] **Step 2: Run them to see them fail**

Run: `npx vitest run "src/app/(modules)/ooh/site-dialog.test.tsx" "src/app/(modules)/ooh/ooh-body.test.tsx"`
Expected: the 5 new tests and the pill test FAIL.

- [ ] **Step 3: Implement**

`ooh-pills.tsx`, replace DivisionPill and its comment (drop the `textOn` import if nothing else in the file uses it):

```tsx
/** The division's own colour with white text (Sadril, 6 Dec 2026); a site with no division shows Not on map. */
export function DivisionPill({ name }: { name: DivisionName | null }) {
  if (!name) return <NotOnMapPill />;
  return <span className={cn(PILL, "font-semibold")} style={{ backgroundColor: COLOR.get(name)!, color: "#ffffff" }}>{name}</span>;
}
```

`site-dialog.tsx`, above `SiteDetails`:

```tsx
/** An empty field says so in words, in muted text, instead of a bare dash. */
const given = (s: string): ReactNode => (s.trim() && s !== DASH ? s : <span className="text-muted-foreground">Not given</span>);

/** The business; brand text that matched nothing on the Brands list says so. */
function businessValue(site: OohSiteView): ReactNode {
  if (site.business.trim() && site.business !== DASH) return site.business;
  if (!site.brand.trim()) return given("");
  return (
    <>
      No business
      <span className="mt-0.5 block text-xs text-muted-foreground">Brand not on the Brands list</span>
    </>
  );
}
```

and the `fields` list becomes:

```tsx
  const fields: [string, ReactNode][] = [
    ["Brand", given(site.brand)],
    ["Location", given(site.location)],
    ["City / district", given(site.city)],
    ["Size / format", given(site.size)],
    ["Vendor", given(site.vendor)],
    ["Business", businessValue(site)],
    ["Division", <DivisionPill key="d" name={site.division} />],
    ["Start", given(site.start)],
    ["End", given(site.end)],
    ["Cost (BDT)", given(site.costText)],
    ["Latitude", given(site.latText)],
    ["Longitude", given(site.lngText)],
  ];
```

Keep `orDash` for the title. Remove the `DASH` import only if nothing uses it (`given` does).

- [ ] **Step 4: Run the tests to see them pass**

Run: `npx vitest run "src/app/(modules)/ooh/"`
Expected: PASS.

- [ ] **Step 5: Lint and types**

Run: `npx tsc --noEmit` and `npx eslint "src/app/(modules)/ooh/site-dialog.tsx" "src/app/(modules)/ooh/ooh-pills.tsx"`
Expected: no errors.

- [ ] **Step 6: Commit**

```bash
git add "src/app/(modules)/ooh/ooh-pills.tsx" "src/app/(modules)/ooh/site-dialog.tsx" "src/app/(modules)/ooh/site-dialog.test.tsx" "src/app/(modules)/ooh/ooh-body.test.tsx"
git commit -m "fix(ooh): empty pop-up fields say Not given or No business; division pills take white text"
```
