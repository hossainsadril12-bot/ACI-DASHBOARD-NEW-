# Phase 4: OOH (billboards)

Sadril approved this design on 2 Dec 2026 (FRAME). He approved approach 1 with slices A, B and C, and added one rule: every front-end task uses the `design-taste-frontend` skill.

The scope comes from:
- the PRD v2.1: section 4 row 2.3, the "OOH cost" and "OOH locations" rules, section 6 "OOH sites", and section 8 "OOH map requirements";
- the content spec `docs/page-specs/02-ooh-calendar-fy-channel.md` § 2.3;
- tracker items p4-01 to p4-12, p4-90, and the gate p4-09.

Where the client's template and the PRD disagree, the PRD wins. Where they disagree with a decision below, the decision wins.

## Goal

Page 2.3 OOH Media Performance shows the client's billboard sites:
- on a Bangladesh map with 8 divisions and pins;
- in a division table;
- as billboard cost by month (each contract spread by day);
- as a list of all sites with photos.

The admin keeps the sites up to date from the OOH page. Home gets an OOH snapshot.

## Decisions (FRAME, 2 Dec 2026)

1. **Each change is a version.** Every change to the sites saves a new version of the "OOH sites" dataset in Upload History, and can be restored. The changes are: master sheet upload, Add billboard, Edit, Delete, Paste from Excel, Set on map or Move pin, and adding or removing a photo. A master sheet upload has source `upload` and keeps its original file. Every other change has source `manual`. Photos live in their own table, linked by a fixed site id, so a restore never loses a photo.
2. **Live today.** A site is live when its start to end period covers today's date in Asia/Dhaka. The KPI card reads "Live today". The same rule drives the green "Live" pill and the division table's Live column.
3. **A site's business comes from the Brands list.**
   - The brand text is split on "/" (and line breaks).
   - Each part is matched to the admin's Businesses & Brands list, including same-as names.
   - The business of the first matched brand gets the site's whole cost.
   - In an upload or paste, a brand that matches nothing shows "Not on your list" with Add it, the same as other uploads. Like other uploads, it never blocks Publish: a site whose brands are still unknown counts under "No business" until the brand is added (Sadril, 2 Dec, slice B planning).
   - The Add/Edit form shows the business it found.
   - A site with no matched brand counts under "No business" and is never guessed.
4. **Three slices, one spec.** A: the read-only OOH page. B: admin editing. C: the Home snapshot plus the Phase 4 walk. Each slice is its own branch: it is built, reviewed, merged into main and pushed to `personal`.
5. **Own SVG map.** The 8 divisions are drawn as SVG from the client's built-in outlines (`Asset/MediaMind_SelfHost_v2.1/media-mind-selfhost/source/data/divgeo.json`, from BBS/OCHA via geoBoundaries, CC BY 4.0, simplified, 35 KB). The outlines are copied into the app as a data file. There is no map library, no tile server and no outside request.
6. **Paste from Excel uses the master sheet column order:** Sl. No · OOH Location · Brand · Size · Start · End · Amount · Vendor · Latitude · Longitude. A copied heading row is detected and skipped. A preview comes before saving.
7. **No guessing a division.**
   - A pin inside a division outline belongs to that division.
   - A pin inside Bangladesh's box (lat 20.5–26.7, lng 88–92.8) but outside every outline (coast, river) goes to the division whose outline is nearest.
   - A site with no pin has no division. It shows "Not on map", counts in the Total row, and is named in the footnote.
8. **Front end.** Every UI task loads the `design-taste-frontend` skill before writing UI. It works inside the project's conventions (Wix dashboard + Mixpanel references, existing shared components, navy palette, dark mode).

## Assumed (≥ 90 %, not asked)

- **Units.** The KPI cards, the division table and the charts show BDT Mn. The all-sites table and the site pop-up show whole BDT, the way his sheet does. This matches the 5.4 OOH bills page, whose cards are in Mn and whose statement is in BDT.
- **FY picker.** It offers the current FY (from today's Dhaka date) and every FY that any site's period touches, newest first. The default is the current FY. It is a view control kept in the URL.
- **The Business filter** applies to every card on 2.3 and to the Home snapshot.
- **SL is kept** when a site is edited. His template lost it, and we do not copy that bug.
- **Delete asks first:** "Delete <location>? You can restore it from Upload History."
- **Photos.**
  - Up to 4 per site; JPG, PNG or WebP; at most 20 MB before shrinking.
  - The browser shrinks each photo to at most 1600 px on its long side, as JPEG quality 85.
  - The server accepts at most 4 MB after shrinking and checks the file's own bytes for its type.
  - Photos are stored as BLOBs in the store, so a backup stays one file.
  - Anyone with the link can see them. Removing a photo only drops it from the site's list; the bytes stay, so restores keep working.
- **Master sheet merge.** A row updates the site with the same SL; with no SL match it uses the same location (spaces and case ignored). Otherwise it is new. Sites not in the sheet are kept. Photos are kept.
- **Upload warnings**, which never block: no latitude/longitude, so no pin; coordinates outside Bangladesh; end date before start date; no amount.
- **6.1 Upload Data** keeps refusing the master sheet with the existing message "This is the OOH master sheet. It is uploaded on the OOH page."
- **Today** is the Asia/Dhaka date, using the existing helpers in `src/lib/fy.ts` and `src/lib/month.ts`.

## The cost rule

- days = end − start + 1. Both dates count.
- Per-day cost = cost ÷ days.
- A month's share = per-day cost × the days of that month inside start to end.
- An FY's share = the sum of its months, July to June.
- A site with no cost, no valid dates, or an end before its start adds nothing to month or FY cost. The cost-by-month footnote names the sites that have a cost but cannot be spread.
- **Contract cost** is the site's full cost.
- **Per month**, in the sites table, is cost ÷ days × 365 ÷ 12, shown as whole BDT. It shows "no dates" when there is a cost but no valid dates.
- Values are rounded only for display.

## Slice A: the OOH page, read-only (branch `phase4-ooh-page`)

Tracker items: p4-03, p4-04, p4-05 (hover and click; the photo shows once slice B adds photos), p4-07, p4-10 and p4-11.

The page sits at `/ooh` and replaces the being-built page. Its title is "OOH Media Performance" and its sub-line is "Billboard sites, map and out-of-home spend · BDT Mn". From top to bottom:

1. **Five KPI cards.**
   - Billboard sites, with the sub-line "N on the map".
   - Live today, with the sub-line "period covers today".
   - Billboard cost FY YYYY-YY, with the sub-line "contracts spread by day".
   - OOH spend to date, from the FY report: OOH rows from July to the last reported month, with the sub-line "Jul–<month> · FY media spend report".
   - Share of total spend: OOH to date over all media to date, one decimal, with the sub-line "FY <last year> OOH: x.xx Mn".
   - Cards 4 and 5 show "–" with "No FY spend report yet" when there is no FY dataset.
2. **The map card, "OOH map · Bangladesh by division".**
   - Controls: a Sites | Cost FY segmented switch (which number each division shows) and the FY picker.
   - Map, about 55 % of the width:
     - 8 divisions in his colours (Dhaka #e08a1e, Chattogram #3c9447, Rajshahi #1f74bb, Khulna #c13b7b, Barishal #2c3f8c, Sylhet #cf3f3a, Rangpur #7a4fa0, Mymensingh #118a83), with white borders;
     - each division's name, its metric and a capital dot;
     - wheel zoom, drag to pan, and + / − / Reset buttons (1× to 40×);
     - credit "Boundaries: BBS / OCHA via geoBoundaries (CC BY 4.0)";
     - "No billboard pins yet" when there are no pins.
   - Pins are navy teardrops. Hovering a pin shows a tooltip with the photo (once one exists), location, brand, size, vendor, period and BDT cost. Clicking a pin opens the site pop-up. The location label shows from 3× zoom. A focused pin is bigger and amber.
   - Clicking a division (on the map or in the table) zooms in up to 4×, dims the other divisions and shows only that division's pins. Clicking it again, or Reset, clears this. The division tooltip shows the name, sites, live sites, contract cost, FY cost and the top 4 brands.
   - The map and every control work by keyboard too: divisions and pins are focusable, and Enter or Space acts on them.
   - The division table, about 45 % of the width, has the columns Division · Sites · Live · Contract (Mn) · FY YY-YY (Mn) · Share · Brands.
     - Rows are sorted by the chosen metric. Zero shows "–".
     - Share = the division's FY cost over the total FY cost, with no decimals. Brands = the two brands with the most sites.
     - The Total row shows 100 %.
     - The footnote explains contract versus FY, and lists the sites with no map pin (the first three by name, then "+n").
3. **"Billboard cost by month · FY YY-YY".** A stacked column chart for July to June, by business in business-list order, in BDT Mn. Beside it, a business table (Business · FY (Mn) · Share, then Total). Empty state: "No billboard cost in FY YY-YY". The footnote names sites that cannot be spread.
4. **"All billboard sites"**, shown only when there is at least one site.
   - Columns: SL · Photo · Location · Division · Brand · Size / format · Vendor · Business · Period · Contract cost (BDT) · Per month · FY YY-YY (BDT) · Map pin.
   - Order: by SL (blank last), then by location.
   - Photo: a thumbnail, or "–".
   - Location: a link that zooms the map to the pin. The city shows under it, when there is one.
   - Division: a coloured pill, or "Not on map".
   - Period: "start → end", plus a green "Live" pill when live today.
   - Map pin: "View" with the latitude and longitude to 4 decimals, or an amber "Not on map" pill.
   - On a phone the table scrolls sideways inside its card, and the page itself never scrolls sideways.
5. **The site pop-up.** Title is the location, with the city and a Live pill. It has a photo viewer (a large image plus thumbnails, or "No billboard photo yet"), then Brand, Location, City / district, Size / format, Vendor, Business, Division, Start, End, Cost (BDT), Latitude and Longitude, with "–" where a field is empty.
6. **Two bottom cards, side by side at a 3:2 ratio.**
   - "Monthly OOH spend": BDT Mn, the top 3 brands plus "Other brands", July to the last reported month, from the FY report.
   - "OOH spend by brand": FY to date, BDT Mn, largest first. The tooltip adds last FY.
   - Both show their empty states when the FY report has no OOH spend for this business.
7. **Empty page** (no sites dataset): the shared empty state names "the Billboard master sheet". In slice A there is no button, because the upload lives on this page and arrives in slice B. Slice B adds an "Upload master sheet" button to the admin's empty state.
8. **Units, brand names, no projections.** These follow the app rules. Brand names on the bottom charts use the official names from the FY data path. Site brand text is shown as uploaded, but its business comes from the Brands list.

## Slice B: admin editing (branch `phase4-ooh-edit`)

Tracker items: p4-01, p4-02, p4-06, p4-12, and the photo part of p4-05.

Viewers see none of this. Every write checks `requireAdmin()` first, then validates its input with zod, and is refused if the sites changed since the page loaded ("This data changed after you opened it. Reload to see the latest, then make your change again."). Every write then publishes a new version of `ooh-sites` and calls `revalidatePath`.

- **Upload master sheet** (a button on the map card):
  - A dialog picks the .xlsx and reads it with the existing `readOohSites`.
  - The preview says "N rows read. X update existing sites, Y are new. K sites already in the dashboard are not in this sheet and will be kept." It shows up to 8 warnings, then "…and n more".
  - Brands not on the list show "Not on your list" with Add it.
  - The button reads "Update N sites". On publish, the original file is stored and the version shows in Upload History.
  - Upload size is up to 60 MB, through API routes that check the admin first, like `/api/uploads`.
- **Add billboard / Edit** (a dialog):
  - Fields: SL, Brand, Location (required), City / district, Size / format, Vendor, Start, End, Cost (BDT), Latitude, Longitude, Photos.
  - It shows the business it found.
  - Validation:
    - Latitude 20–27 and longitude 88–93, or both empty. Otherwise: "Latitude must be 20–27 and longitude 88–93 for Bangladesh."
    - End date not before start date.
    - Cost is 0 or more.
  - Edit keeps the site's id and SL. Delete (in edit mode) asks first.
  - A tip explains how to copy latitude and longitude from Google Maps.
- **Paste from Excel** (a dialog with a text box):
  - Tab-separated rows in the master sheet order. Dates may be dd/mm/yyyy or yyyy-mm-dd.
  - A preview lists the rows it will add and the rows it skips, with the reason: no location, or latitude/longitude outside Bangladesh.
  - Unknown brands are flagged as above.
  - The button reads "Add N sites".
- **Set on map / Move pin** (buttons in the sites table and the site pop-up):
  - Pick mode clears the division selection and jumps to the existing pin at 6×.
  - A banner says "Click on the map to place '<location>'", with Cancel. Esc also cancels.
  - A click that is not a drag saves the longitude and latitude to 6 decimals.
  - A point outside the box gives "That point is outside Bangladesh. Click inside the map."
- **Photos:**
  - "+ Photo" in the table, and Upload photo in the Edit dialog.
  - The rules are under Assumed above.
  - The bytes go through an API route that checks the admin first (`/api/ooh/photos`). Photos are served by a public GET route by photo id, with long caching.
  - Removing a photo with × saves a new version without that photo.
  - Error messages: "Up to 4 photos per site.", "That photo is too large (max 20 MB).", "Use a JPG, PNG or WebP photo.", "Something went wrong. Please try again."

## Slice C: Home snapshot and walk (branch `phase4-ooh-home`)

Tracker items: p4-08 and p4-90. The gate p4-09 is Sadril's.

- **The Home "OOH" snapshot card** follows the Business filter. It shows:
  - a mini map (the same outlines with pins, no controls), with a link to 2.3;
  - Sites;
  - FY cost (Mn);
  - Running cost per month (Mn): the share of today's month across live sites;
  - "Ending in 60 days": the count, in amber when above zero, and a small table (Site · Brand · Ends in n days) of the first 6 sorted by end date, then "+n more on the OOH page".
  - Empty: the shared empty state.
- **Phase 4 walk** (`e2e/phase4-walk.spec.ts`). It walks every path of the Phase 4 user flow from an empty store, using his real master sheet:
  - all four ways to add a site: upload, Add billboard, Paste, Set on map;
  - a photo;
  - cost by day;
  - hovering and clicking a pin;
  - clicking a division;
  - edit, then delete and restore from Upload History;
  - the viewer's view;
  - dark mode and phone width.

## Out of scope

- Uploading division borders (the built-in ones only).
- Street-map tiles.
- Guessing a division from location words.
- Downloads (Phase 5).
- Photos for all 40 sites (the client's job).
- Per-person access.
- Changing 6.1 Upload Data or 5.4.

## Tests

- **Pure builders** in `src/lib/pages/ooh*.ts` get unit tests on his real master sheet (`Asset/xlsx/ACI_CB_Media_Billboard_Master_Sheet_02_Nov_Updated_2026.xlsx`). Expected values come from his cells or from a hand calculation in the test, never from the builder. Tests skip when the file is missing.
  - Cost by day: one site checked by hand across a month boundary and an FY boundary, plus the edge cases (same-day contract, end before start, no cost).
  - Division: known points inside each division, a coastal point outside every outline, and no pin.
  - Business: brand text split on "/" and line breaks, same-as names ("Dipaer"), and unknown brands.
  - Merge: matching by SL, then location; photos kept; sites not in the sheet kept.
  - Paste parsing: a heading row skipped, dd/mm/yyyy dates, rows that are skipped.
- **Store tests** for versions and photos use `createTestStore()`.
- **Security tests:** every write action and API route refuses a viewer.
- **Playwright** for each slice on a temp store, plus desktop (1440) and phone (390) screenshots, in light and dark mode.
- **Data checks** px-03 and px-04 stay visible as upload warnings or table facts. They are not fixed in the data.
