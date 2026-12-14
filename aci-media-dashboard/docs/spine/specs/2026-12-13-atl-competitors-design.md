# ATL competitors under each TV category: design

Date: 13 Dec 2026. Branch `atl-competitors` (cut from `per-person-access` 15ff793). Approved by Sadril in chat.
Frames: design canvas frames 17 to 21 (category-wise version). The canvas sidebar is wrong: the real app sidebar is not touched.

## Problem

An ATL file is one TV category: our brand plus every competitor brand on air. The app never lists those competitors
anywhere except the ATL page. Users want, per TV category, "inside Savlon Soap I see my competitor products", and a way to
fix misspelt names, hide noise and remove junk rows.

## Decisions (from the grilling, 13 Dec)

1. Competitors sit under the TV category they came from (one file = one category), never in one long list.
2. Shown in two places: the upload pop-up and Businesses & Brands.
3. Actions per competitor: Rename (fix spelling; two names that become the same merge), Hide (off the ATL page, numbers
   still count), Delete (only junk or misread rows: removes the row and its numbers; the name is skipped in future files).
4. Skipped names list with Restore. Restore brings the name and its numbers back straight away (nothing is rewritten).
5. Upload pop-up: one row per TV category, first 3 new names plus "+N more", one "Add all" button. Never blocks Publish.
6. Admin only for the Businesses & Brands actions (same as the rest of that page). Upload follows the existing upload rights.

## Data

New store tables (`src/store/schema.ts`, migration in `drizzle-store/`):

- `atl_competitor`: `id` (pk, autoincrement), `atl_slug` (fk atl_category.slug), `name` (shown name, 1 to 120),
  `norm_name`, `hidden` (bool, default false), `skipped_at` (timestamp ms, null = not skipped), `created_at`.
  Unique (atl_slug, norm_name).
- `atl_competitor_name`: every spelling that points at a competitor, per category: `atl_slug`, `norm_name`, `name`,
  `competitor_id` (fk). Primary key (atl_slug, norm_name). The competitor's own name is one of its rows.
- The migration seeds competitors for every existing ATL category from its active dataset version: each name in
  `data.brands` that is not one of the category's `own_brands` (by normalised name) and not blank/Others/Total/All.

Old uploads (dataset_version) are never changed. Every rule is applied when a page reads the numbers.

## Rules when the numbers are shown (ATL page, Home ATL tile, ATL download)

For each category, with its competitor list:
- A file row whose name matches a skipped competitor (any spelling) is dropped: the row and its numbers are gone from the
  category, its totals and its ranks.
- A file row whose name matches a competitor spelling is shown under the competitor's name. Two rows in the same month
  that now share a name become one row: GRP, NGRP, spend, spots, SOV, SOE summed; reach is the largest; ACD GRP-weighted;
  CPRP = spend / NGRP.
- A hidden competitor is left out of every brand list on the page (brand set table, SOV ranking, competitor lines, focus
  options, the "leader" of the overview), but its numbers still count in category totals, SOV and rank.
- Our own brands are never matched by competitor rules.

## Upload

- Preview, ATL file: `newCompetitors: string[]` = the file's brand names that are not our brands, not blank/Others/Total/
  All, and match no spelling of any competitor of that category (skipped ones included). For a new category all of them.
  A warning "N new competitors found." Never blocks.
- Decision `competitors: string[]` per file: names to add. Only names in that file's `newCompetitors` count. Publish adds
  them to that category's competitor list (change op `addCompetitors`, applied after the category exists).
- Check-before-publishing dialog: a "New competitors, by TV category" section above the file blocks, one row per ATL file
  with new names: the TV category, our brand(s) as a green pill, first 3 names plus "+N more" (expands), and one
  "Add all N" button for the whole batch. After Add all: "N competitors will be added when you publish." with Undo.

## Businesses & Brands (business page)

- The "ATL categories" card becomes "TV categories": one row per category with its name, our brand(s), competitor count,
  and the existing admin Change and Hide. Each row opens to show our brand first, then its competitors (not skipped),
  first 5 then "Show N more".
- Each competitor row: name, other spellings ("Also matches"), Hidden badge, and for the admin a menu: Rename, Hide/Show,
  Delete, each with a one-line hint (Rename: "Fix the spelling. Same names merge." Hide: "Off the ATL page. Numbers still
  count." Delete: "Only for junk or misread rows.").
- Rename dialog: name field; if the name matches another competitor of the same category, the hint says they will merge and
  the button reads "Rename and merge". Merge: the renamed competitor's spellings move to the other one; it disappears.
  A name that is one of our brands is refused.
- Delete dialog: 'Delete the "X" row?' with "Use this only for junk or misread rows. Only want it off the ATL page? Use
  Hide instead." Red Delete button.
- A "Skipped names (N)" card at the bottom of the business page: name, TV category, deleted date, Restore.
- Built only from the shared components (Card, Table, Badge, Button, Dialog, DropdownMenu, sonner toasts) and tokens.

## Out of scope

Competitors on the list page `/businesses`; moving a competitor to another category; editors using these actions; the
legacy /competitors page; changing how our own brands work.

## Tests

Unit: store functions (add, rename, merge, hide, delete, restore, seed migration), the rules on the numbers, preview and
publish of competitors, server actions are admin-only. E2E: upload ATL file, Add all, publish, see competitors on the
business page, rename-merge, hide, delete, restore. Live test with subtitles on 3200.
