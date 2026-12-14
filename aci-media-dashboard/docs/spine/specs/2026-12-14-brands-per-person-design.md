# Per-person access, part 2: brands per person (design)

Date: 14 Dec 2026. Branch: `brands-per-person`. Builds on part 1 (`docs/spine/specs/2026-12-13-per-person-access-design.md`, merged 34aa7cb).

## Decisions made by the owner (14 Dec)

1. Brands are chosen inside each business. For every business a person has, the admin picks "All brands" or ticks some. "All brands" also covers brands added later.
2. ATL (TV) for a person limited to some brands: only the categories that hold their brands. Their brands count as "ours". Every other brand on air stays visible, so share of voice stays true.

## Assumptions (no question needed, same rules as part 1)

- A person with "All businesses" has all brands. To limit brands, the admin ticks the businesses first.
- Rows whose brand is not in the brand list (6.4) are hidden from a person limited to some brands. The ATL market lines (decision 2) are the one exception.
- Channel Wise Spend and Plan have no brand split. Giving the section gives the whole section, as with businesses.
- Editors still upload whole files (part 1 decision 3). A manual FY save by a brand-limited editor keeps every row they did not open exactly as stored, and they cannot add a row for a brand they do not have.
- A brand-limited person is also business-limited, so the source Excel files stay refused (part 1 decision 5).
- Hidden brands (6.4) are not offered in the brand picker.

## Words

- **Brand access:** for each of a person's businesses, all brands or a chosen list.
- **Brand-limited person:** a person with a chosen list for at least one business.

## Who sees what (a brand-limited person)

- **Home:** every figure and card counts only their brands.
- **2.1 ATL:** decision 2. The "ours" line, rank and on-air count use only their brands. Other ACI brands in the category show as other brands. The brand focus list keeps every brand on air.
- **2.2 Digital Performance, 2.3 OOH, 2.4 Influencer:** only rows, sites and posts of their brands. The Brand filter lists only their brands.
- **4.1 Activity Calendar, 4.2 FY Media Spend:** only their brands' rows; totals add up their brands only.
- **5.x Billing & Statement (overview, vendors, sheet, OOH bills):** only bill lines of their brands. A line with no brand is hidden. Vendor totals add up their lines only.
- **Downloads (CSV/Excel of a page):** the same rows as the page.
- **6.2 Manual Entry:** only their brands' rows open; see assumptions.
- **7.3 My Access:** lists their brands under each business.

## 7.1 User Settings (admin only)

- Under each ticked business: "All brands" (default) or tick boxes of that business's brands.
- At least one brand must be ticked when "All brands" is off.
- The people list shows "All brands" or the count of brands ("3 brands") per person.
- Saving is the same `requireAdmin()` server action, with the brand list checked on the server: every brand must exist and belong to that business, and the business must be one of the person's.

## Server rules (where the checks live)

- `src/auth/access.ts`: `Person` (staff) gains `brands`. The scope the pages get (`businessScopeFor`) carries the brand limit too, so every builder that already filters by business gets the brand rule from the same value.
- `src/lib/business-scope.ts`: one new check, `brandInScope(scope, businessSlug, brandId)`: true when the scope has no brand limit for that business, false for an unknown brand (null id) under a limit.
- Each page builder and download builder that has brand rows applies `brandInScope` next to its business check. ATL applies it only to the "ours" set (decision 2).
- No new routes. The proxy and page rules do not change.

## Store changes

- `staff` gets `brands`: JSON, null = all brands for every business; otherwise an object `{ businessSlug: brandId[] }`, where a business missing from the object has all brands.
- One new migration in `drizzle-store/`.
- Backup and restore carry the new column (restore still clears sessions).

## Out of scope

- Brand limits on uploads (editors upload whole files).
- A brand limit without a business limit.
- An activity log.

## Testing

- Unit tests with `createTestStore()`: staff brands saved, checked and refused (brand of another business, unknown brand, business not on the person's list, empty list); `brandInScope`; every page builder and download builder shows only the person's brands (a brand-limited person never sees another brand's row, total or name, except the ATL market lines); ATL "ours" uses only their brands; manual FY save refuses another brand.
- Playwright on 3100 with the test admin: admin limits a person to one brand; the person sees only that brand on FY Media Spend.
- Live test on mm-live 3200 with subtitles, report in `.spine`.

## Threat notes for the final review

A person reaching another brand's figures through a total, a chart, a filter list, a download or a manual save; a person widening their own brands (admin-only action, server-checked list); a stale brand list after the admin moves or hides a brand (unknown or moved brand = hidden).
