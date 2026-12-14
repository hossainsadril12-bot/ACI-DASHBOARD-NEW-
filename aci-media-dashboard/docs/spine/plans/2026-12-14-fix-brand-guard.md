# Fix brand-scope guard Implementation Plan

**Goal:** main's test suite green again after the three-branch merge.

### Task 1: List atl-batch.ts in the business-only inScope guard
**Files:** Modify `src/lib/brand-scope-guard.test.ts` (BUSINESS_ONLY list).
- [ ] Confirm `npx vitest run src/lib/brand-scope-guard.test.ts` fails on main (atl-batch.ts extra).
- [ ] Add `"src/app/(modules)/data-entry/atl-batch.ts", // ATL upload batches per dataset (category), never brand rows`.
- [ ] Re-run → pass; full `npx vitest run`, `npx tsc --noEmit -p .`, `npx next build`.
- [ ] Commit `test(access): atl-batch picks whole ATL datasets by business; list it in the brand-scope guard`.
