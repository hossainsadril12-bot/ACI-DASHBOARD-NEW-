# 2.1 ATL Media Performance page

Approved by Sadril on 29 Nov 2026 (FRAME). Content reference: `docs/page-specs/01-home-atl-digital-influencer.md`, section 2.1, plus its shared rules. Our UI design; his template is the content spec only.

## Goal

Show his 13 (or more) TV category dashboard files as:

- an at-a-glance table of every category for one month;
- a detail section for one category.

The detail section covers our brand's GRP, spend, share of voice (SOV), share of spend (SOE), rank and competitors. Numbers must match his sheets.

## Decisions (FRAME)

- **Category order (Sadril, 29 Nov).** Group by business, in the order of the Businesses & Brands list. Inside each business, sort by the number at the start of the uploaded file name ("1._2026_Dash_Board_-_Savlon_Soap…" is 1). Categories without a number come after the numbered ones, A to Z. No category list is hard-coded.
- **Category name, business and our brand(s)** come from the Businesses & Brands catalog ATL entries (`catalog.atlOf` / `catalog.atl`: name, businessSlug, ownBrands, hidden). These were set at upload. Hidden categories are not shown.
- **"ACI" tag.** A competitor row whose brand is on the Businesses & Brands list (`catalog.brandOf`) gets the "ACI" tag. Our own brand(s) get "Ours". We do not guess from name prefixes.
- **Months.** Calendar months as in the files ("YYYY-MM"), not the FY. Only months present in a file appear.
- **SOV and SOE** are the values the reader stored. SOV is NGRP-based, recomputed at upload.
- **Currency.** BDT Mn everywhere, via `formatMn`. Spend `sp` is stored in whole BDT; divide by 1,000,000 for display.
- **Several own rows.** If our brand has several rows in a category (for example Spices variants), they are combined:
  - GRP, NGRP, spend, SOV, SOE and spots are summed;
  - reach is the largest;
  - ACD is the GRP-weighted average;
  - CPRP is spend ÷ NGRP, 0 when NGRP is 0 (amended 29 Nov 2026: his own CPRP cells are spend ÷ NGRP in 714 of 716 rows).

  The combined row is shown as "<category> (all variants)". A single own row shows the category name.
- **View controls live in the address:**
  - `month` for the overview month (default: latest month across shown categories);
  - `cat` for the detail category slug (default: first shown category);
  - `cmonth` for the detail month (default: that category's latest);
  - `focus` for the focus brand (default: ours).

  All are allowlisted against the data. Anything unknown falls back to the default.
- **Charts are plain elements.** The SOV line chart is an inline SVG polyline built from data (a data chart, not decoration).

## Page

**Header.**
- Title "2.1 ATL Media Performance".
- Subline: "TV competitive monitoring across 13 categories · GRP, spend, share of voice (SOV) and share of spend (SOE)".
- The shared Business filter.

**Section A, card "All ATL categories at a glance".**
- Sub line: "Our brand's TV weight against its category · click a row to open it".
- Control: a "Month" select (newest first), applied by a GET form with a submit button. It must work without JS and be at least 40px.
- **Table columns:** "Category (our brand)", "Business", "GRP", "Spend (BDT Mn)", "SOV", "SOE", "SOV rank", "Category leader (SOV)", "Category spend (BDT Mn)".
- **Cells:**
  - GRP is a whole number. Spend has 2 decimals.
  - SOV is bold with 1 decimal; SOE has 1 decimal.
  - Rank reads "#2 of 13". N counts the brands on air with our variants as one entry (amended 29 Nov 2026 after review).
  - The leader shows the brand plus its SOV as a whole percent, with a green "ACI leads" tag when the leader is our brand.
  - Category spend has 2 decimals.
- **Our brand not on air that month:** the SOV cell shows a grey "Not on air" tag, and the rest of our columns show "–".
- **Category has no data that month:** one merged cell, "No TV monitoring for Oct'26 · latest Sep'26".
- **Rows are links** to `?cat=<slug>#atl-detail` (keeping the other parameters). The name is the link, for no script, a keyboard and a screen reader; a click anywhere else in the row opens the same address. The selected row is outlined.

**Section B, card id `atl-detail`, "<Category> · TV competitive monitoring".**
- Sub line: "Category: … · TG … · population n Mn · Jul'25 to Oct'26". Each part shows only when it has a value.
- **Controls:** three selects in one GET form with a submit button.
  - "Category", grouped by business.
  - "Month", newest first.
  - "Focus brand": "<category> (ours)" first, then every brand seen in the category.
  - Changing the category resets month and focus to their defaults.
- **Six cards** for the focus brand and month:
  - "GRP", sub line "NGRP n · ACD x.x s";
  - "Spend", in BDT Mn, sub line "category x.xx BDT Mn";
  - "Share of voice", sub line "rank n of N brands on air";
  - "Share of spend (SOE)", sub line "of category TV spend";
  - "1+ reach", a whole percent or "–", sub line "n spots";
  - "CPRP", whole BDT or "–", sub line "BDT per rating point".
- **Focus brand not on air:** one card, "<name> · Not on air", with the sub line "No TV activity in Oct'26 · n competitor brands on air, x.xx BDT Mn spend".
- **Chart "<focus> · GRP by month":**
  - sub line "Gross rating points delivered", plus " · last 16 months" when more months exist;
  - columns for the last 16 months, with values above the columns when there are 12 or fewer;
  - all zero shows "No TV activity · <name> was not on air in <first> to <last>".
  - The GRP and SOV charts each take a full-width row; they scroll inside their card only when they cannot fit (a phone).
- **Chart "Share of voice vs top spenders":**
  - sub line "SOV = share of category NGRP · competitors ranked by total spend";
  - lines for the focus brand plus the 3 competitors on air with the highest spend over the shown history, the last 16 months the charts draw (amended 29 Nov 2026 after review: spend before the window no longer picks a line);
  - a missing month counts as 0%;
  - legend, and per-point tooltips via `title`.
- **Table "Competitive set · Oct'26":**
  - sub line "Sorted by GRP · ACI brands highlighted";
  - columns: "Brand", "GRP", "ACD", "Spend (BDT Mn)", "SOV", "SOE", "1+ reach", "Spots", "CPRP";
  - sorted by GRP, high to low, with tags "Ours" (green) and "ACI" (blue);
  - Total row: GRP sum, Spend sum, SOV 100%, SOE 100%, Spots sum; ACD, reach and CPRP blank;
  - zero ACD, reach and CPRP show "–"; a blank CPRP cell with spend and NGRP on air shows spend ÷ NGRP, as the card does;
  - empty: "No brand was on air this month."
- **Bars "SOV ranking · Oct'26":**
  - sub line "Share of voice, all brands on air";
  - horizontal bars sorted by SOV: focus brand in the accent colour, other ACI brands green, competitors grey;
  - tooltip "GRP n · Spend x.xx BDT Mn";
  - legend.

**Empty states.**
- No `atl:*` data at all: `NoDataYet` with file "ATL (TV) category" and card `atl`.
- The Business filter leaves no category: an `EmptyState` with "No ATL data for <business> yet."

Viewers and admin see the same page. Nothing on it is editable.

## Out of scope

- Downloads (Phase 5).
- Projections.
- Changing how the reader computes SOV or SOE.

## Tests

**Unit (pure builder):**
- category order (business order, then file number, unnumbered last);
- overview rows: on air, not on air, no data that month, leader and "ACI leads", rank;
- variant combining;
- detail cards, including not on air;
- the GRP series and its 16-month cut;
- the SOV lines and top-3 competitors;
- competitive set: sort, tags and totals;
- SOV ranking colours;
- address parameter fallbacks;
- the Business filter;
- empty states.

**Unit with his real files:** for each of the 13 files and a sample month, the builder's GRP, spend and SOV for our brand and the category spend equal his sheet's own values. Read his cells directly.

**Playwright:**
- From the empty store, `/atl` shows "No data yet" naming the ATL files.
- With his 13 files:
  - the overview has 13 rows in the decided order;
  - clicking a row opens its detail;
  - the competitive set total equals the sum of his rows;
  - the month and focus pickers work;
  - the Business filter narrows the overview;
  - at 375px there is no sideways page scroll.
