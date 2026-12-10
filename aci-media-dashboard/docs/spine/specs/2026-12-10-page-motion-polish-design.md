# Page motion polish: design (10 Dec 2026)

Branch `page-motion-polish`, from main at 8db4fab (the page-motion merge). Fixes the Minor items the page-motion
reviews logged. The list is at the end of the "page-motion" section of `.spine/progress.md`.

## Decisions

- Owner (Sadril, 10 Dec): fix the loading fade. On a page that shows a loading skeleton first, the page title fades in
  once, and content that arrives later fades in at once, with no rise and no stagger delay.
- Reduced motion means instant everywhere in this app (the page fade is off, the glides jump). The button's colour
  fades follow that rule too.

## In scope

1. **Table glide on transform.** `src/components/ui/table-root.tsx` moves the row highlight with `x` and `y`
   (transform), not `top` and `left`, on `SPRING_LAYOUT` (stiffness 500, damping 40, mass 0.8), like
   `glideTransition` in `glide.ts`. Height springs with it (rows can differ in height); width is set at once. The
   highlight still fades in when it appears and fades out when the pointer leaves (150ms), and is instant under reduced
   motion. The transition and the animate target are pure functions in `table-hover.ts`, unit tested. The sidebar's
   `pillTransition` is unchanged.
2. **Tabs keep the marker with a caller's `render`.** In `src/components/ui/tabs.tsx` a caller's `render` (an element
   or a function) is composed with ours: the caller's element or function still renders the tab, and the sliding
   marker is still appended to its children when the tab is active. Without a caller `render`, the output is the same
   as today.
3. **Row highlight comes back after a scroll.** After the table's scroll box scrolls (sideways or down), the highlight
   hides as today. The next pointer move over a body row brings it back on that row, without the pointer having to
   enter another element. Pointer moves do no work while the highlight is showing (only the first move after a scroll
   re-reads the row).
4. **Loading fade, once.** A small watcher on the page container (`[data-page-enter]` in `src/app/layout.tsx`) tells a
   new page from content arriving on the same page:
   - New nodes on the container while the address (path and query) changed since the last page: a new page. The full
     page appear runs, as today.
   - New nodes on the container at the same address: the real page replacing its loading fallback. A new header that
     replaces a header in the same change shows at once (it was already on screen). Every other new block fades in,
     opacity only, 240ms on the page ease, no delay.
   - New blocks inside the page body (a nested part that streamed in later): fade in, opacity only, 240ms, no delay.
   - It changes only the CSS `page-enter` animations of those nodes, so reduced motion (no animation) and the replay
     when a hidden page is shown again (new CSS animations) are untouched.
   - It runs as an inline script placed right after the container, so it also catches content streamed in on the
     first load, before React hydrates.
5. **Button colour fades under reduced motion.** `src/components/ui/button.tsx`: under `prefers-reduced-motion:
   reduce` the button has no transitions, so colours change at once. The press scale is already motion-safe only.
6. **Download menu test.** `e2e/downloads.spec.ts:78` also checks that the menu has readable text to check (at least
   one text), so the loop can no longer pass on an empty list (for example while the menu is still fading in).

## Out of scope

- The other carried Minors in the ledger (overlay over sticky-bottom totals, stale box after a resize, nested table
  fades, paste-dialog header, CardLink header lift, hover pointer:fine, guard test blind spots, the ATL title "2.1"
  prefix, the .env.local password comment). They stay in the ledger.
- Rebuilding the 3005 demo.
- Any change to the sidebar pill, the list glider, the sliding marker timing, or the card lift.

## Approaches for item 4

- **A. Address-aware watcher (chosen).** One script on the container; the address tells a new page from a stream. Works
  for every fallback (page skeletons, custom skeletons, the Data Entry tabs fallback) with no change to the pages.
- B. Mark every fallback and react in CSS only. Needs every fallback marked (and future ones), and CSS cannot stop an
  already-visible header from fading again.
- C. Never fade the header. Simple, but every page loses its header fade.

## Risks and checks

- Item 4 rests on Next updating the address in the same commit that inserts the new page. The build's first step is a
  probe that records the container's changes on a client navigation to a Suspense page (ATL) and on a hard load; if
  the address does not change in that commit, the builder stops and reports BLOCKED.
- `e2e/page-motion.spec.ts` must stay green. New e2e checks: the ATL header animates once on a client navigation, a
  streamed block has no delay, the row highlight returns on the next pointer move after a sideways scroll.
- Tests run on port 3100 with a temp store, never 3005 or 3007, never `D:/media-mind-data`.

## Glossary

- Loading fallback: what a page shows while its data streams in (a skeleton, sometimes with the page header).
