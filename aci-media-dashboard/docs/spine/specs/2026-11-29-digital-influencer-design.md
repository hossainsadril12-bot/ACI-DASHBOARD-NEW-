# 2.2 Digital Media Performance and 2.4 Influencer Campaign Performance

Approved by Sadril on 29 Nov 2026 (FRAME). Content reference: `docs/page-specs/01-home-atl-digital-influencer.md`, sections 2.2 and 2.4. Our UI design; his template is content only.

## Goal

**2.2** shows his Digital files (one per business: Meta, YouTube and TikTok ad rows) in USD, exactly as uploaded. It has cards, charts and the ad tables with his sheet's own columns.

**2.4** shows only the influencer posts (Content Type mentions "influenc") in BDT Mn, converted at the admin's USD rate.

## Decisions (FRAME)

- **2.2 currency:** USD as uploaded (PRD). No conversion.
- **2.4 currency:** BDT Mn = USD × rate ÷ 1,000,000. The rate comes from `getUsdRate(store)` (`src/store/settings.ts`, default 123). It is set on 7.2.
- **Brand names:** the full names from the Businesses & Brands list everywhere (`catalog.brandOf(b)?.name ?? b`), on both pages, in charts and tables alike.
- **One CPV rule on both pages:** spend of rows that have views ÷ total views. "–" when there are no views.
- **Business:** each `digital:<slug>` dataset belongs to that business slug. The Business filter keeps only the chosen business's datasets. A business with no Digital file shows "No digital file for <business> yet." on both pages.
- **Months:** taken from the data and labelled "Jul'26".
  - Today the reader maps month names to FY 2026-27 only (`MONK` in `src/lib/ingest/readers/digital.ts`). That breaks p3-18 ("months come from the data, never hard-coded").
  - New rule: the reader takes the month and the year from each month cell when the cell has a year ("Jul'26", " July '26 ", "Sept'26", "September'26", "Jul’26", "Jul 2026"; spaces, new lines and curly quotes allowed). His files' cells all carry a year.
  - Only for a cell without a year ("Jul", "December") does it fall back: to the FY in the file name when it holds one ("FY_26-27", "FY 26-27", "2026-27"), else to the FY the upload date falls in (`currentFyStart` in Dhaka).
  - The upload preview names the source in one warning: "Months read from the month cells" when every month came with a year, else "Months read as FY 2026-27 (from the file name)" or "(from today's date)".
- **View controls in the address, all allowlisted:**
  - `platform`: Meta | YouTube | TikTok | all. Shared by 2.2 and 2.4 through the address only, not a cookie.
  - `brand` and `month` on 2.2.
  - `tab`: the platform table when Platform is All.
  - `all=1`: show all ad rows instead of the first 50.
- **Charts** are plain elements like the 3.1 and 4.x charts.

## 2.2 Page

**Header**
- Title: "2.2 Digital Media Performance".
- Subline: "Toiletries, Hygiene and Salt business · Meta (Facebook, Instagram), YouTube and TikTok · spend in USD". The business names come from the datasets in view, or name the chosen business.
- Controls: the Business filter, plus a GET form with "Platform", "Brand" and "Month" selects and a "Show" button. All controls are at least 40px.

**Five cards** (current filters)
1. "Spend": "$12,345", sub "n ads / placements".
2. "Impressions": short count "1.2M", sub "CPM $x.xx".
3. "Reach": short count, sub "added across ads, not de-duplicated".
4. "Video views": short count, sub "CPV $x.xxxx".
5. "Clicks": short count, sub "CTR x.xx% · CPC $x.xxx".

**Charts**
- "Spend by month and platform", sub "USD":
  - stacked columns, one per month in the data, all months even when a Month filter is set (the chart follows Business, Platform and Brand, not Month);
  - segments Meta, YouTube and TikTok;
  - the total above each column in short form ("$12K");
  - a legend.
- "Spend by business" (when All, sub "USD") or "Spend by brand" (sub "USD, current filters"):
  - horizontal bars, biggest first.

**Ad tables**
- One table per platform, titled:
  - "Meta (Facebook & Instagram) · ads data";
  - "YouTube · ads data";
  - "TikTok · ads data".
- Sub line: "Same headings as the sheet · 50 of N rows · scroll sideways for all N columns".
- When Platform is All, tabs "Meta (n)", "YouTube (n)", "TikTok (n)" pick the table, as links with `tab=`.
- Columns exactly as `DCOLS` in the reader: 23 for Meta, 19 for YouTube, 19 for TikTok.
- Cell formats as in the content spec:
  - counts are whole numbers;
  - CPM, CPC and spend are "$" with 2 decimals;
  - CPV and CPE are "$" with 3 decimals (Meta) or 4 (YouTube, TikTok);
  - CTR and VTR are percents with 2 decimals;
  - YouTube video-play columns are percents with 2 decimals; the Meta and TikTok ones are counts;
  - frequency has 2 decimals (1 for YouTube).
- Brand is bold, with the business name under it when Business is All.
- Content Link shows the first 28 characters plus "…" and opens in a new tab, with `rel="noopener noreferrer"`. Only http(s) links are linked; anything else is shown as plain text.
- Rows keep the file order. The first 50 show, then "Show all N rows" / "Show first 50".
- A Total row adds the counts, the video-play counts (Meta and TikTok) and spend; rates stay blank. Footnote: "Total row adds spend and count columns only; rates (CPM, CPV, CTR, frequency) aren't added up."
- Empty: "No <platform> rows for these filters."

## 2.4 Page

**Header**
- Title: "2.4 Influencer Campaign Performance".
- Subline: "Paid boosting of influencer content · <businesses> · Meta, YouTube, TikTok · spend in BDT Mn (at BDT 123 per USD)". The rate comes from the store.
- Controls: the Business filter and a segmented "All platforms" | "Meta" | "YouTube" | "TikTok", as links with `platform=`.

**Five cards**
1. "Spend": BDT Mn, sub "n influencer posts boosted".
2. "Video views": short count, sub "CPV ৳x.xx".
3. "Impressions": short count, sub "CPM ৳x.xx".
4. "Engagements": short count or "–", sub "Meta post engagements".
5. "Clicks": short count, sub "CTR x.xx%".

**Charts**
- "Spend by month and platform", sub "BDT Mn": stacked columns for months that have influencer rows.
- "Spend by brand", sub "BDT Mn": horizontal bars, biggest first.

**Table "Influencer posts"**
- Sub line: "Sorted by spend".
- Columns: "Brand", "Platform", "Month", "Content", "Spend (BDT Mn)", "Reach", "Views", "CPV", "CTR".
- Platform shows Facebook, Instagram, YouTube or TikTok. Meta rows are split by whether the link holds facebook or instagram.
- Content is the Content Type text, linked when the link is http(s).
- Footnote: "Influencer fees (content creation, talent payments) aren't in the digital file yet; add them to show full cost per influencer."
- No rows: "No influencer posts for these filters."

## Empty states (both pages)

- No `digital:*` data at all: `NoDataYet` with file "Digital" and card `digital`.
- The chosen business has no Digital file: an `EmptyState` with "No digital file for <business> yet."
- Digital files exist but every one belongs to a business that is hidden or not in the list: an `EmptyState` with "No digital file for the businesses shown."

Viewer and admin see the same pages. Nothing on them is editable.

## Out of scope

- Downloads (Phase 5).
- Live ad-platform connections (later).
- Influencer fees (not in the file).

## Tests

**Unit (pure builders):**
- KPI rates and dashes;
- the CPV rule;
- the influencer match;
- platform split;
- the Business, Platform, Brand and Month filters;
- table column formats;
- totals;
- 50-row paging;
- link safety;
- monthly series and business or brand bars;
- the BDT conversion;
- the FY-from-file-name reader rule and its warning.

**Unit with his real files:** for each of his 3 Digital files, the 2.2 Spend card and each platform table's spend total equal the sums of his own sheet cells.

**Playwright:**
- From the empty store: 2.2 and 2.4 show "No data yet".
- With his 3 files:
  - the cards match;
  - the Platform filter narrows;
  - the Meta table's Total spend matches;
  - "Show all" shows every row;
  - 2.4 lists the influencer rows sorted by spend;
  - 375px width.
