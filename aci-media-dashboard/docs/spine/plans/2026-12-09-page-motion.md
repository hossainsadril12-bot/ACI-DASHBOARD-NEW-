# Page motion and premium hover — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use subagent-driven-dev. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Pages appear with the sidebar's motion feel. Tables, menus, tabs, cards and buttons get a premium hover or press effect.

**Architecture:** Every effect lives in a shared component or in `globals.css`, so every page gets it without per-page edits.
- The page-appear motion is CSS keyframes on the page container's top-level children, from the root layout.
- Gliding highlights reuse `nextHover` / `pillTransition` from `src/components/ui/animated-sidebar-utils/hover-box.ts` and the `SPRING_LAYOUT` / `EASE_OUT` values from `ease.ts`.

**Tech Stack:** Next.js 16, React 19, Tailwind 4, `motion/react` 12+ (already a dependency), base-ui, Vitest (node environment, no jsdom), Playwright.

Spec: `docs/spine/specs/2026-12-09-page-motion-design.md`

## Global Constraints

- Every UI motion lasts under 300 ms. Animate only `transform` and `opacity`, apart from the hover shadow on clickable cards.
- Easing is `cubic-bezier(0.23, 1, 0.32, 1)` (`EASE_OUT`) for entrances, `SPRING_LAYOUT` for gliding highlights, and `ease` for hover tints.
- Hover effects only under `@media (hover: hover) and (pointer: fine)`. In Tailwind 4, the `hover:` variant already applies only on hover-capable devices. Check this, and do not add a second guard if it already does.
- `prefers-reduced-motion: reduce` means no movement or fade: final state at once. In CSS, use `motion-reduce:` / `@media (prefers-reduced-motion: reduce)`. In motion, use `useReducedMotion()`.
- Design tokens only. No raw hex in components, except navy shadow values already in `MENU_POPUP` and the button.
- Chart marks and figures never animate. No new dependencies, no `any`.
- Never touch `D:/media-mind-data`. Playwright runs on port 3100 with a temp store and `e2e/auth.setup.ts`, one spec at a time, and never on 3005 or 3007.
  - A `next dev` on 3007 runs in the repo folder, so run Playwright from a scratchpad copy that has real copies of `node_modules` and `Asset`, plus `.env.local`.
  - The copy goes under `C:/Users/Sadri/AppData/Local/Temp/claude/66de2eb4ec382277/cfcea149-46d6-43ca-b8a9-643115ebebf1/scratchpad/<task>-run/`. Delete it afterwards.
- Do not commit `src/.spine/` or `.claude/launch.json`. Stage by explicit path only, because other builders work in the same tree on other files.
- Commit trailer: `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Known failures from before this work: the `atl.spec` `chooseBusiness` step, the competitors "save a source owner" step, and the phase3-walk phone menu.

---

### Task 1: Page appear

**Files:**
- Modify: `src/app/globals.css` (keyframes plus the rule)
- Modify: `src/app/layout.tsx:45` (mark the page container, for example `data-page-enter`)
- Test: a new `src/app/page-enter.test.ts`, which asserts on the CSS source and on the layout markup

**Behaviour:**
- `[data-page-enter] > *` animates `page-enter`: from `opacity: 0; transform: translateY(8px)` to none, over 240 ms on `cubic-bezier(0.23,1,0.32,1)` with fill `both`.
- Delays come from `nth-child`: 0, 40, 80, 120, 160 and 200 ms for children 1 to 6, and 200 ms for the 7th child onward.
- Pages wrap their content in one element, so the rule must reach the page's real blocks. Inspect what a page renders. If each page's root is a single wrapper (for example a `div` holding `header` and sections), target its children instead (`[data-page-enter] > * > *`), or mark the wrapper.
  - Check at least Home, `/atl`, `/billing/vendors` and `/data-entry`, and pick a rule that staggers the visible blocks on all of them.
- It must replay on navigation. The root layout persists across navigations, so its children may not remount. If they don't, add `src/app/(modules)/template.tsx` (Next re-mounts templates on navigation) and put the marker there.
  - Read `node_modules/next/dist/docs/` on templates first.
- Reduced motion: `animation: none`.
- Blocks that stream in later play the animation on insert, and that is fine. Make sure no element is left at opacity 0. Fill `both` with a finite animation ends at opacity 1.

- [ ] Write the failing tests, implement, then run vitest, tsc and eslint.
- [ ] Commit: `feat(motion): pages appear with the sidebar's ease`.

### Task 2: Gliding table-row hover

**Files:**
- Modify: `src/components/ui/table-root.tsx`, `src/components/ui/table-parts.tsx` (TableRow drops `hover:bg-muted/60` when inside a gliding table, through a context, the same pattern as `SharedLayoutBgContext` / `ROW_HOVER_BG` in the sidebar)
- Possibly add `src/components/ui/table-hover.ts` (pure)
- Tests: `src/components/ui/table-hover.test.ts`, `tabs-table.test.tsx`

**Behaviour:**
- One highlight per table glides between `tbody > tr` rows, using `nextHover` / `pillTransition` from `animated-sidebar-utils/hover-box.ts`.
- `pointerover` sets the row; the gaps between rows keep it.
- `pointerleave` from the table fades it out.
- It appears at once with a 0.15 s fade, then springs between rows.
- With reduced motion, everything is instant.
- Sticky cells (solid backgrounds) must look highlighted too. Either draw the highlight above the cells with a very light tint and `pointer-events-none`, or tint the sticky cells to match. Choose and explain.
- Hidden rows (table search) and the "No rows match" row never get the highlight.
- Rows with their own selected or active styling keep it.
- Do not break table search (`table-search.ts` and `table-root.tsx` search logic) or the sticky headers. Do not touch FormSelect, dropdown-menu, tabs, segmented, card-link, stat-card or button.

- [ ] Tests first (pure decision logic and render classes). Then run vitest, tsc and eslint, plus `table-search.spec.ts` and `channel.spec.ts`.
- [ ] Commit: `feat(motion): table rows share one gliding hover highlight`.

### Task 3: Gliding list highlight and sliding active marker

**Files:**
- Modify: `src/components/ui/dropdown-menu.tsx`, `src/components/ui/select.tsx` (item highlight glides, base-ui `data-highlighted`)
- Modify: `src/components/ui/tabs.tsx`, `src/components/data/segmented.tsx` (active background as a `motion.span` with a per-group `layoutId` from `useId`)
- Tests: beside each file

**Behaviour:**
- **Lists:** one highlight per open popup glides to the highlighted item, by keyboard or pointer, with `SPRING_LAYOUT`. It appears at once when the popup opens. The item's own `focus:bg-accent` / `data-highlighted:bg-*` is replaced by the glider, while keyboard focus stays visible.
- **Tabs and segmented:** the active fill and shadow move to the chosen option with `SPRING_LAYOUT`.
  - `SegmentedLinks` are `<Link>`s, so the page navigates. Check that the marker animates across the navigation (the layout persists) or at least never flashes. If it cannot animate across a server navigation, keep it static there and say so.
  - `SegmentedButtons` and tabs must animate.
- With reduced motion, everything is instant.
- Do not touch `table-root.tsx`, `table-parts.tsx`, card, button or `globals.css`.

- [ ] Tests first. Run vitest, tsc, eslint, `manual-entry.spec.ts` and one spec that uses SegmentedButtons and tabs (find it with grep).
- [ ] Commit: `feat(motion): menus glide, tabs and segments slide`.

### Task 4: Card lift and button press

**Files:**
- Modify: `src/components/data/card-link.tsx`, `src/components/data/stat-card.tsx` (only when it renders a link), `src/components/ui/button.tsx`
- Tests: `button.test.ts`, `stat-card.test.tsx`, and a card-link test

**Behaviour:**
- **Clickable cards:** `transition-[transform,box-shadow,border-color] duration-200 ease hover:-translate-y-0.5`, a hover shadow using the navy elevation (the same family as `MENU_POPUP`'s shadow, lighter), and `hover:border-ring/30` or a token equivalent. Also `motion-reduce:transform-none motion-reduce:transition-none`. Cards that are not clickable get nothing.
- **Button:** replace `active:not-aria-[haspopup]:translate-y-px` with `active:not-aria-[haspopup]:scale-[0.97]`, with a transform transition of about 120 ms ease-out, plus `motion-reduce:active:scale-100`. Check the existing `transition-all` does not make this slow.
- Do not touch `globals.css`, table, tabs, segmented, select or dropdown-menu.

- [ ] Tests first. Run vitest, tsc, eslint and `home.spec.ts`.
- [ ] Commit: `feat(motion): clickable cards lift, buttons press`.

### Task 5: End-to-end proof

Do this after Tasks 1 to 4.

**Files:** Create `e2e/page-motion.spec.ts` with the four checks in the spec's Proof section, using a `requestAnimationFrame` sampler as in `e2e/animated-sidebar.spec.ts`. Then run the regression specs listed there.

- [ ] Commit: `test(e2e): page motion and premium hover`.
