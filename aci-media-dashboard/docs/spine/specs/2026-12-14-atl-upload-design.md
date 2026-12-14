# Simpler ATL (TV) upload: design

Date: 14 Dec 2026. Branch: `atl-upload` (from main 17081f6). Source drawings: design canvas
artifact 29b37185-a970-4713-b061-f7cd4099a012, frames 10 to 17 (`project/ATL-1-card` to
`project/ATL-8-allbrands`). Built on ATL competitors (spec `2026-12-13-atl-competitors-design.md`).

## Why

The ATL card still uses the shared "Check before publishing" pop-up: one long block per file with
every question inside it. With 13 Dash Board files a month it is hard to see what is ready, what
needs the user and what is wrong. The drawings replace it with a short list, one decision box,
and a one-time setup screen for new TV categories.

## Decisions (asked and answered, 14 Dec)

1. A monthly file whose brand names are new for its TV category shows **Needs you** and waits
   until each new name is decided. Other files can still go live.
2. Any new TV category in a batch, one or thirteen, is set up in the **categories table**
   (frames 15 to 17). The small decide-once box (frame 12) is for new brand names only.
3. A new brand name can be decided as: **new competitor**, **our brand**, or **same as** a brand
   already on that TV category's list (a competitor or one of our brands).

## Assumptions (stated, not asked)

- Category and business are guessed from what is inside each file (its "Brand Name:" line and
  the built-in suggestion list), as today. The file name is not read.
- **Publish N ready** publishes only the Ready files. Needs-you and Can't-publish files are left
  out and their TV category keeps the data that is live now.
- Rules from ATL competitors stay: own vs competitor comes only from the category's own brands;
  hidden competitors count in totals; skipped names stay skipped and are not asked again; merged
  names are summed.
- Kept as today: the same-file warning, "Two files are for X. Remove one.", every upload kept in
  Upload History, the 30 files / 60 MB batch limit, who may upload.
- On a phone, rows stack and the categories table becomes one card per category.

## The screens

### ATL card (frames 10 and 14)

- Title "ATL (TV) performance", line "Dash Board files, one per TV category. Updates Home and
  ATL Media Performance." (count shown when categories exist).
- One chip per TV category in use: category name and the newest month that is live, e.g.
  "Savlon Soap  Oct 26". Months that went live in the last upload are green.
- Drop area: "Drop the Dash Board files here" / "All 13 at once, or only the ones that changed." /
  Choose files. Several files at once, as today.
- After a publish: "Last upload: 12 files, today 11:40. See Upload History for the files." and,
  when files were left out, which TV categories kept their old month.
- No categories yet: no chips; the line says nothing is uploaded yet.
- People who cannot enter data see the chips only, no drop area.

### Check N files (frames 11 and 13), when no file brings a new TV category

- Title "Check N files", close button.
- Summary pills: "N ready", "N need you", "N can't publish" (only non-zero ones).
- One line per file: TV category (or the file name when unknown), status pill, rows, newest
  month in the file.
  - **Ready:** nothing to do.
  - **Needs you:** "N new brands to check" and a **Sort it** button that opens the decide-once box.
  - **Can't publish:** red line, the reason in plain words (e.g. "The Dash Board sheet is
    missing in this file."), and **Remove**.
  - Warnings that do not block (same file as in use, odd GRP) show as a short grey note on the
    line.
- Footer note: "Ready files can go live now. The rest keep last month's data until sorted." or,
  when only blocked files are left, "Rice will be left out. Its Sep 26 data stays live."
- Buttons: **Sort the N left** (when any need you) and **Publish N ready** (disabled at 0).

### New brand names: decide once (frame 12)

- Title "N new brands in N files", line "Decide each brand once. It is used in every file it
  appears in."
- One row per distinct new name in the batch (matched by normalised name across files): the
  name, "Found in Diaper" (category names), and a choice:
  - **New competitor** (default),
  - **Our brand**,
  - **Same as …** with a pick of that TV category's competitors and our brands.
- A name found in several TV categories is still one row: New competitor and Our brand apply in
  every category it was found in. Same as lists the brands of all those categories, and the link
  is made in the category the picked brand belongs to; in the other categories the name is added
  as a new competitor (the row says so).
- Buttons: **Back to the list** and **Done, N files ready**. Choices are held until Publish;
  nothing is saved before Publish.

### First setup: new TV categories (frames 15 to 17)

Shown instead of Check N files whenever any file brings a TV category that is not on the list.

- Title "Check N files". Line: "This is your first ATL upload, so nothing is on your list yet.
  Set it up once. Next month this is skipped." when no ATL category exists yet; otherwise
  "N new TV categories. Set them up once."
- Summary pills: "N new TV categories", "N new businesses", "N need a business", "N new brands".
- Three steps:
  1. **TV categories and their business**: chips per new category, green when the business
     was guessed, red when it needs one; **Check categories** opens the table.
  2. **Brands**: "Our brands come from the categories. The rest are competitors. Add them all
     in one click."; **Check brands** opens the brands view.
  3. **Publish**: disabled with "Opens when the two above are done." until both are done, then
     **Publish N**.
- Footer: "Nothing goes live until you press Publish." and Cancel.
- Files without a new category in the same batch follow the normal rules (Ready, Needs you,
  Can't publish) and appear in step 3's count only when Ready.

**Categories table (frame 16):** title "TV categories", line "Check the guesses. Change any
business or brand by clicking it."

- One row per new category: tick box, category name, business pick (guessed, or "Pick a
  business" in red), our brands (chips, editable from the file's names) and "+ N competitors".
- Ticking rows shows a bar: "N ticked  Put them under [business]  New business".
- Footer: "Businesses you type here are added to Businesses & Brands." **Back** and
  **Confirm N categories** (enabled when every row has a business and at least one own brand).

**Brands view (frame 17):** title "N new brands", line "N are ours. N are competitors, each shown
under the TV category it was found in."

- **Add all N to your list** box: "You can rename, hide or delete any brand later in Businesses &
  Brands." with **Add all N**.
- "Or look through them first, category by category.": rows of category, our brand, the first 3
  competitors and "+N more"; "N more TV categories … Show".
- **Back**, and "Then: N ready, Publish N."

## Server changes (small, on the current preview and publish routes)

- `FilePreview` gains `latestMonth` (newest month with TV activity, e.g. "Oct'26") and
  `rowCount` stays.
- A known-category file whose `newCompetitors` is not empty and not fully decided gets
  `canPublish: false` with a needs-you reason, so the client can tell **Needs you** from
  **Can't publish** (new field `status: "ready" | "needs" | "blocked"`).
- `Decisions` gains `names: { name, action: "competitor" | "own" | "same", target? }[]` for the
  decide-once box. Publish applies them in the same transaction as today's list changes:
  competitor = add competitor; own = add to the category's own brands; same = add the name as a
  same-as name of the target competitor, or as another spelling of the target own brand.
- New-category files keep today's `decisions.atl` and `decisions.competitors` (Add all).
- The card's chips read each TV category's live version: name and newest month. No new table.
- Publish is unchanged in its checks: the client sends only the Ready files; the server still
  re-reads every file and refuses any that is blocked.

## Out of scope

Other upload cards (Activity, Billing, Digital, Channel Cost, FY spend, OOH) and the shared
pop-up they use; the Businesses & Brands page; the ATL report pages; reading file names;
changing the competitor rules.

## Testing

- Vitest: preview status and `latestMonth`; `names` decisions (each action, cross-file once,
  invalid target refused); card chips; the new components (list, decide-once box, setup steps,
  categories table, brands view).
- Playwright on 3100 with a temp store: first setup with several files, a monthly batch with a
  needs-you file, a can't-publish file left out, publish of ready files only.
- Live test on 3200 on a scratch copy, step by step with a subtitle per step, labelled with the
  frame numbers actually built; report saved in `.spine`.
- Desktop and phone screenshots; design-taste-frontend loaded for UI tasks.
