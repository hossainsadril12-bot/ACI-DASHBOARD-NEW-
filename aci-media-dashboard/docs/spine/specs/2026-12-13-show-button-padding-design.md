# Show button padding: design and plan (13 Dec 2026)

## Request

Sadril's page feedback on /atl, at a 1920×945 viewport, on the "Show detail" button:

> Give all Show Button 32px right and left hand side Padding.

Sadril asked for it to be implemented quickly.

## Scope

**In scope:** every filter-form "Show" submit button. They all share one class string, `SHOW` in `src/app/(modules)/atl/controls.tsx`:
- ATL: Show month and Show detail;
- Billing filters, including the 5.3 sheet;
- Digital performance;
- OOH.

**Out of scope:**
- the phone card "Show all" control;
- the Digital "Show all ads" link;
- every other button.

## Design

`SHOW` swaps `px-4` (16px) for `px-8` (32px) on the left and right, at every size.
- On a phone the button is `max-sm:flex-1` (full row width), so the padding only sets a floor there.
- Height, colour, focus ring and min width stay as they are.

## Plan (one task)

1. **Test first.** In `src/app/(modules)/atl/controls.test.ts`, assert that `SHOW` has `px-8` and not `px-4`. Run it and see it fail.
2. **Change.** In `controls.tsx`, change `px-4` to `px-8`. Run vitest, tsc and eslint.
3. **Browser check.** Measure the computed padding at 1920 on /atl, plus one other page (Billing sheet). Check 375 for no sideways scroll.
4. **Commit, review, ask the owner to OK the merge.**
