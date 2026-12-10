// The gliding list highlight and the sliding active marker, kept pure so they can be unit tested.
// Same behaviour as the sidebar pill (animated-sidebar-utils/hover-box.ts), but moved by transform (x, y).
import { SPRING_LAYOUT } from "./animated-sidebar-utils/ease";

/** The highlighted item's layout box inside the list, and whether it is a destructive item (its own tint). */
export type GlideBox = { top: number; left: number; width: number; height: number; destructive: boolean };
/** `appear` is true when the highlight comes out of hidden: it is then placed, not slid in. */
export type GlideState = { box: GlideBox | null; appear: boolean };

export const HIDDEN_GLIDE: GlideState = { box: null, appear: false };

const near = (a: number, b: number) => Math.abs(a - b) < 0.5;
const same = (a: GlideBox, b: GlideBox) =>
  near(a.top, b.top) && near(a.left, b.left) && near(a.width, b.width) && near(a.height, b.height) && a.destructive === b.destructive;

/**
 * The next highlight state.
 * - a box: that item is highlighted.
 * - `undefined`: no item is highlighted but the pointer is still in the list (a gap): keep the highlight where it is.
 * - `null`: nothing highlighted and the pointer is out of the list: hide it.
 * Returns `prev` itself when nothing changes, so React skips the re-render.
 */
export function nextGlide(prev: GlideState, box: GlideBox | null | undefined): GlideState {
  if (box === undefined) return prev;
  if (box === null) return prev.box ? HIDDEN_GLIDE : prev;
  if (prev.box && same(prev.box, box)) return prev;
  return { box, appear: prev.box === null };
}

const NOW = { duration: 0 } as const;
const FADE = { duration: 0.15, ease: "easeOut" } as const;

/** Per value: between items x and y spring; on appear everything is placed and shown at once; hiding fades; reduced motion is instant. */
export function glideTransition(reduce: boolean, state: GlideState) {
  if (reduce) return { x: NOW, y: NOW, width: NOW, height: NOW, opacity: NOW };
  const place = state.appear ? NOW : SPRING_LAYOUT;
  return { x: place, y: place, width: NOW, height: NOW, opacity: state.box ? NOW : FADE };
}

/** The active marker of tabs and segmented controls slides with the sidebar spring, or moves at once. */
export function markerTransition(reduce: boolean) {
  return reduce ? NOW : SPRING_LAYOUT;
}

/**
 * The item's layout box relative to `root` (one of its offset parents), from offsets, so the popup's open zoom
 * (a transform) does not skew it. Null when `root` is not an offset parent of the item.
 */
export function boxWithin(item: HTMLElement, root: HTMLElement): GlideBox | null {
  let top = 0;
  let left = 0;
  let node: HTMLElement | null = item;
  while (node && node !== root) {
    top += node.offsetTop;
    left += node.offsetLeft;
    node = node.offsetParent as HTMLElement | null;
  }
  if (node !== root) return null;
  return { top, left, width: item.offsetWidth, height: item.offsetHeight, destructive: item.dataset.variant === "destructive" };
}
