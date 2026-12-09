// Hover-highlight tracking for SharedLayoutBg, kept pure so it can be unit tested.

/** Where the highlight sits, relative to the list: its top, left edge (it always runs to the list's right edge) and height. */
export type HoverBox = { top: number; left: number; height: number };
/** The highlight's state. `appear` is true when it is coming out of hidden: it is then placed, not slid in. */
export type HoverState = { box: HoverBox | null; appear: boolean };

export const HIDDEN: HoverState = { box: null, appear: false };

/** Boxes within half a pixel are the same row (layout rounding), so they do not cause a re-render. */
const same = (a: HoverBox, b: HoverBox) =>
  Math.abs(a.top - b.top) < 0.5 && Math.abs(a.left - b.left) < 0.5 && Math.abs(a.height - b.height) < 0.5;

/**
 * The next highlight state.
 * - `row` is a box: the pointer is on that row.
 * - `row` is `undefined`: the pointer is in the list but not on a row (a gap): keep the highlight where it is.
 * - `row` is `null`: the pointer left the list: hide it.
 * Returns `prev` itself when nothing changes, so React skips the re-render.
 */
export function nextHover(prev: HoverState, row: HoverBox | null | undefined): HoverState {
  if (row === undefined) return prev;
  if (row === null) return prev.box ? HIDDEN : prev;
  if (prev.box && same(prev.box, row)) return prev;
  return { box: row, appear: prev.box === null };
}

const GLIDE = { type: "spring", stiffness: 500, damping: 40 } as const;
const FADE = { duration: 0.15, ease: "easeOut" } as const;
const NOW = { duration: 0 } as const;

/** Motion transition per value: appear = placed at once and faded in; a move between rows glides; reduced motion is instant. */
export function pillTransition(reduce: boolean, appear: boolean) {
  if (reduce) return { top: NOW, left: NOW, height: NOW, opacity: NOW };
  const place = appear ? NOW : GLIDE;
  return { top: place, left: place, height: place, opacity: FADE };
}
