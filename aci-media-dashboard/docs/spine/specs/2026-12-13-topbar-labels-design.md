# Top bar date and money badge: design and plan (13 Dec 2026)

## Request
Sadril's page feedback on /plan at 1920×945:
- The date "Sun, 13 Dec 2026": "This is not working please fix this problem".
- "BDT · with VAT": "Does this one need if need we have solve this".

## Findings
- The date only shows today's date. Its bordered pill made it look like a button that did nothing when clicked.
- The PRD (Media_Mind_PRD_v2.pdf) never mentions VAT or a currency badge. Its rule is "Every number shows its unit (BDT Mn, USD on 2.2, %, GRP)", so the badge was also wrong on 2.2 Digital Media Performance, which shows USD.

## Decision (owner)
- Date: plain text. Same size and colour, with no border and no padding.
- Badge: remove it, in line with the PRD.

## Scope
**In scope:**
- `src/components/shell/top-bar.tsx`.
- A unit guard, `src/components/shell/top-bar-labels.test.ts`.
- `e2e/dark-mode.spec.ts:389`, which now expects no badge.

**Out of scope:** the "with VAT" wording in upload templates and forms, because those label source columns.

## Plan (one task)
1. Write the failing test.
2. Make the change, then run vitest, tsc and eslint.
3. Check in the browser at 1920.
4. Commit, review, and ask the owner.
