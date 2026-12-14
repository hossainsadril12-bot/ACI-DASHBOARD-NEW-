# Fix: brand-scope guard after the three-branch merge

Date: 14 Dec 2026. Branch `fix-brand-guard` from main 296cc38. Owner approved ("Yes, make the fix").

## Problem
Main now holds atl-upload (52038d4), brands-per-person (4f2b468) and admin-recovery (296cc38). The part 2 test `src/lib/brand-scope-guard.test.ts` lists every file allowed to import the business-only `inScope`. atl-upload added `src/app/(modules)/data-entry/atl-batch.ts`, which imports it, so the test fails on main.

## Decision
`atl-batch.ts` calls `inScope(scope, datasetBusiness(v.datasetKey, atl))`: it picks whole ATL datasets (categories) by business, like `cards-state.ts`. It never filters brand rows, so it cannot show a brand-limited person another brand's rows. Add it to the list with that reason.

## Out of scope
Any change to atl-batch.ts itself; the 26 Playwright failures in untouched specs.

## Done means
Full vitest green, tsc clean, `npx next build` passes on this branch; then the user merges `--no-ff` and pushes.
