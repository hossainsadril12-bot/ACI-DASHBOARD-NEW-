# Top bar reaches the right edge on short pages: design and plan (13 Dec 2026)

## Request

Sadril's page feedback on /sign-in, at a 1920×945 viewport, on the sticky top bar:

> This nav section has Gap in right side why this one must be Cover right

## Cause

`html { scrollbar-gutter: stable }` in globals.css, added in fc5d979 on 8 Dec, keeps a 15px scrollbar strip on every page. It stops content shifting sideways between pages. On a page too short to scroll (/sign-in, empty states), the strip is empty, so the white top bar stops 15px short of the edge.

## Options tried and rejected

**Painting the strip:** the owner's first choice was to paint the strip's top as the bar. It does not work in Chrome. Chrome fills an empty stable gutter with the root's flat background colour, top to bottom, and ignores background images. A test in the browser on 13 Dec confirmed this. The owner then chose the option below.

## Decision (owner: "Remove the strip")

Remove `scrollbar-gutter: stable` from html.
- On every page the top bar reaches the right edge.
- Only pages short enough not to scroll lay out on the full width, so their centred content sits about 7px further right than on long pages. The owner accepted this.

## Scope

**In scope:**
- `src/app/globals.css`: drop the declaration and its comment.
- `e2e/layout-alignment.spec.ts:94`: its assertion that the gutter is "stable" now asserts "auto".
- A unit guard.

**Out of scope:** everything else.

## Plan (one task)

1. **Test first.** Add `src/app/top-bar-gutter.test.ts`, which asserts the html rule in globals.css has no `scrollbar-gutter`. Update the e2e assertion. Run the unit test and see it fail.
2. **Change** globals.css. Run vitest, tsc and eslint.
3. **Browser check** at 1920 on /sign-in: the bar's right edge equals the viewport width. A long page still scrolls normally.
4. **Commit, review, ask the owner to OK the merge.**
