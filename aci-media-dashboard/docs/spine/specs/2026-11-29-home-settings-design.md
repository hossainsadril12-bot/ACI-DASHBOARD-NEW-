# 1 Home, 7.2 Data Sources and USD rate, 7.3 My Access

Approved by Sadril on 29 Nov 2026 (FRAME). Content reference:
- `docs/page-specs/01-home-atl-digital-influencer.md`, section 1 (Home);
- `docs/page-specs/03-billing-data-entry-settings-global.md`, sections 7.2 and 7.3.

Our UI design; his template is content only.

## Decisions (FRAME)

- **Home business scope.** Every figure on Home follows the shared Business filter.
- **ATL snapshot.** It shows the first ATL category of the chosen business, in the 2.1 order (business list order, then file number). It does not hard-code Savlon Soap. Under All businesses it is the first category overall.
- **No OOH snapshot yet.** It comes with the OOH map in Phase 4 (tracker p4-08).
- **No projections.** Months come from the FY data. Months not reported yet are not drawn.
- **Reuse the page builders.** Home figures come from the same builders as 3.2 (`fySpendView`), 2.1 (`atlView`) and 2.2 (`digitalView`), so the numbers always agree with those pages. Only Home-specific shaping lives in `src/lib/pages/home.ts`.
- **7.2 USD rate.**
  - The only write on these pages is a server action. It calls `requireAdmin()` first, then validates the rate with zod (a number greater than 50 and less than 500), then saves it with `setUsdRate` (`src/store/settings.ts`).
  - A viewer sees the rate as text.
  - After saving, 2.4 and Home use the new rate.
- **7.2 "Live ad-platform connections" placeholder.** Dropped. Live data is planned for later.
- **7.3 My Access.** Shows the role (Admin or Viewer). Per-person access is switched off for the first release, so every section is open. The Editor role table is dropped.

## 1 Home

**Header.**
- Title "Home".
- Subline: "ACI Consumer Brands · <all businesses | business> · FY 2026-27, Jul'26 to Oct'26 reported · BDT Mn unless noted".

**Four cards.**
- "Spend to date": sub "Jul'26 to Oct'26 · 4 of 12 months of FY 2026-27"; with no reported month, "No months reported yet".
- "Oct'26 spend": sub "▲ 12% vs Sep'26", "▼ …", or "Latest month". With no reported month, the label is "Latest month spend" and the sub "No months reported yet".
- "FY 2025-26 full year": sub "x% spent so far".
- "TV share of spend": a whole %, with sub "Digital x% · Print x% · OOH x%". Shows "–" when the total is 0.
- The unit "BDT Mn" is set smaller after the figure. On a phone the figure is smaller and the unit may go under it, so no value is wider than its card at 375px.

**Chart "Monthly spend by media".**
- Sub "BDT Mn, reported months".
- Stacked columns in medium colours (TV teal, Digital rose, Print amber, OOH sky), with the total above each column and a legend.
- A medium outside TV, Digital, Print and OOH (3.2 shows it as an "Other" card) is an "Other" segment (gray-400, after OOH), in the legend only when present, so each column adds up to its total.
- No reported month: "No months reported yet" in place of the columns, and no legend.

**Bars.**
- Under All businesses: "Spend by business", sub "FY to date, BDT Mn".
- Under one business: "Top brands" (top 8).
- No bar (nothing spent this FY in view): the bars card is left out and the chart takes the full width.

**Card "ATL snapshot · <category>, <month>".**
- Sub "Category, TG …", where the file has them.
- Four figures: GRP, SOV (with "rank n of N"), 1+ reach, CPRP.
- Link "Open ATL Media Performance".
- Our brand not on air: "No <category> activity this month."
- The category has no month on air: title "ATL snapshot · <category>" (no month) and "No <category> activity yet."
- No ATL data: "No ATL data yet."
- One business chosen and it has no ATL category: "No ATL category for <business>."

**Card "Digital snapshot · <businesses>, <month>".**
- Sub "Meta, YouTube, TikTok · spend in BDT Mn (at BDT 123 per USD)".
- Four figures: Spend (BDT Mn), Impressions (short count), Views (short count), Ads live (count).
- Link "Open Digital Media Performance".
- No digital data: "No digital data yet."
- One business chosen and it has no Digital file: "No digital file for <business>."
- Digital files exist but none is for a business on the list: "No digital file for the businesses shown." (as 2.2).

**Table "Brand spend, FY to date".**
- Sub "BDT Mn · % of FY 2025-26 compares spend so far with the full last year".
- Columns: Brand, Business, TV, Digital, Print, OOH, FY to date, FY 2025-26 full year, % of FY 2025-26.
- An "Other" column after OOH only when any row has a medium outside the four, so each brand's cells add up to its FY to date.
- Sorted by FY to date. Zero cells show "–".
- A brand with no last-year figure shows a small "new" tag.
- No brand in view: "No spend for <business> in FY 2026-27 yet."; under All businesses, "No spend for this selection in FY 2026-27 yet."

**Empty state.** No FY data: `NoDataYet` with file "CB Media Spent Report" and card `fy`. The ATL and Digital snapshots still show if their data exists.

## 7.2 Data Sources

**Header.**
- Title "7.2 Data Sources".
- Subline "What feeds each page, and where each dataset comes from now".

**Card "Data in this dashboard".**
- Caption "Update any of these in 6.1 Upload Data or 6.2 Manual Entry".
- One row per file type: ATL (TV), Digital, FY spend, Channel cost, Media billing, Activity calendar, OOH bills.
- Each row has:
  - a colour square;
  - the bold name;
  - "Feeds: <pages>" (from the registry): the file's own pages first, then Home, in the order the 6.1 card's "Updates" names them;
  - "Now showing: <file> · <date>", "Manual edit · <date>", or "Nothing uploaded yet";
  - with more than one active file (ATL categories, Digital businesses): "Now showing: N files, latest <file> · <date>";
  - a tag "Uploaded", "Manual edit" or "Empty".
- ATL and Digital list how many categories or businesses are loaded.
- The admin also gets a link to the card, "Open its upload card"; screen readers hear the row name too ("Open its upload card for FY spend").
- The lines under the name use the row's free width; the tag and link sit at the right of the name and keep their size (below the lines on a narrow row). Only the file name may break anywhere.

**Card "Currency for digital spend".**
- Caption "Meta, YouTube and TikTok bill in USD; Influencer and Home show it in BDT Mn at this rate".
- Admin:
  - a number field "BDT per 1 USD" (step 0.01) and a "Save rate" button;
  - on error: "Enter a rate between 50 and 500.";
  - on success: "Saved. Digital spend now uses BDT <rate> per USD."
- Viewer: "BDT 123 per USD".
- The existing Settings content on `/settings` is replaced. Check what it has today (sample data card, brands, template download). Keep anything still needed by Phase 2 flows, and say what moved or was removed.

## 7.3 My Access

**Header.** Title "7.3 My Access". Subline "What you can see and change in this dashboard".

**Card "Your role".**
- "Admin" with "You can see every page, upload Excel files and edit data in 6 Data Entry, and set the USD rate."
- Or "Viewer" with "You can see every page. Only the admin uploads or edits data." plus a "Sign in" link.

**Card "Sections you can open".** Tags for every PRD page from the registry. All of them are open in the first release.

**Note.** "Per-person access (who sees which businesses and pages) is built but switched off for the first release."

## Tests

**Unit:**
- Home shaping: cards, mix, business vs brand bars, ATL snapshot category choice, digital snapshot month and rate, brand table;
- 7.2 row states;
- the rate validation.

**Server action test:**
- a viewer is refused;
- the admin saves;
- out-of-range values are refused.

**Real file:** Home Spend to date equals the 3.2 Grand total for his FY file.

**Playwright:**
- From the empty store: Home shows "No data yet"; 7.2 rows read "Nothing uploaded yet"; 7.3 shows Admin.
- With his files:
  - the Home cards match 3.2;
  - the ATL snapshot names the first category;
  - the admin changes the rate on 7.2, and 2.4 Spend changes accordingly, then the rate is restored;
  - a viewer sees no rate editor;
  - at 375px there is no page sideways scroll.
