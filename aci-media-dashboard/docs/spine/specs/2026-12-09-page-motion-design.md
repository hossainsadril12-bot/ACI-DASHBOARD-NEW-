# Page motion and premium hover — design

Date: 9 Dec 2026. The owner approved this in chat the same day. Branch `page-motion`, cut from `main` (b37872d). Skill: web-animation-design.

## Why

The owner asked for motion on every page of the dashboard: a premium hover effect, and pages that appear with the same feel as the sidebar animation.

## Motion language (shared with the sidebar)

- Easing: `EASE_OUT = [0.23, 1, 0.32, 1]` (CSS `cubic-bezier(0.23, 1, 0.32, 1)`).
- Gliding highlights use the sidebar spring `SPRING_LAYOUT` (stiffness 500, damping 40, mass 0.8). Both are in `src/components/ui/animated-sidebar-utils/ease.ts`.
- The hover highlight tint is the same family as the sidebar pill: a soft neutral tint on light cards, with a dark-mode equivalent. Use tokens only.
- Every UI motion lasts under 300 ms. Only `transform` and `opacity` animate.
- Hover effects only under `@media (hover: hover) and (pointer: fine)`.
- `prefers-reduced-motion: reduce` turns every effect off: no movement or fade, final state at once.
- Chart marks and figures never animate.

## In scope

1. **Page appear.** Every top-level block of a page's content (the header, then each section, grid or card row, in order) fades in from opacity 0 and rises 8 px. Each takes 240 ms on `EASE_OUT`. Blocks stagger by 40 ms, with the delay capped at the 6th block, so a long page never waits more than 200 ms.
   - It is CSS only, so it runs before hydration and never blocks content.
   - It replays on every page navigation. Blocks that stream in later animate when they arrive, without the stagger delay.
2. **Gliding table-row hover.** In the shared `Table`, one highlight glides between body rows as the cursor moves. It behaves like the sidebar pill: no blink in gaps, placed at once when it first appears, a spring between rows, and a fade out on leave.
   - It replaces each row's own `hover:bg-*`.
   - Sticky cells must look highlighted too.
   - Selected or active row styles stay as they are.
3. **Gliding highlight in lists.** In the `DropdownMenu` and `Select` (FormSelect) popups, the keyboard and pointer highlight glides between items in the same way.
4. **Sliding active marker.** In tabs (`src/components/ui/tabs.tsx`) and segmented controls (`src/components/data/segmented.tsx`), the active background slides to the newly chosen option, using a motion `layoutId` scoped per group.
5. **Clickable cards lift.**
   - Cards that are links (`card-link.tsx`, and stat cards with a link) rise 2 px on hover, their shadow deepens to the navy-tinted elevation, and the border tints. 200 ms, `ease`.
   - Cards that are not clickable never move.
6. **Button press.** Buttons scale to 0.97 on `:active`, with a 120 ms ease-out. This replaces the `translate-y-px`.

## Out of scope

- Chart animations, number count-ups, page-to-page cross-fades, and route loading bars.
- Any colour token change.

## Proof

- Unit tests for each pure piece: class strings, the hover-box reuse, and the reduced-motion values.
- A Playwright spec, `e2e/page-motion.spec.ts`:
  - The page blocks reach opacity 1 within 600 ms after navigation.
  - A sweep down a long table keeps the row highlight at opacity ≥ 0.95 on every frame and never blinks.
  - The tab or segmented marker moves to the clicked option.
  - With `reducedMotion: "reduce"`, the page blocks are at opacity 1 at once.
- Existing e2e specs stay green: `phase3-shell`, `dark-mode`, `animated-sidebar`, `table-search` and `atl`, apart from the known `chooseBusiness` failure.
- A live test with subtitles in the built-in pane. The report goes in `.spine`.
