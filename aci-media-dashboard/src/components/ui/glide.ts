// The gliding list highlight and the sliding active marker, kept pure so they can be unit tested.
// Same behaviour as the sidebar pill (animated-sidebar-utils/hover-box.ts), but moved by transform (x, y). nextGlide is
// not hover-box's nextHover: a list item's box also has a width and a tone, and a change in either alone (the popup
// reaching its final width after opening, a destructive or disabled item) must move the glider, where nextHover would
// call it the same row.
import { SPRING_LAYOUT } from "./animated-sidebar-utils/ease";

/** The highlighted item's layout box inside the list, and whether it is destructive (own tint) or disabled (dimmed). */
export type GlideBox = { top: number; left: number; width: number; height: number; destructive: boolean; disabled: boolean };
/** `appear` is true when the highlight comes out of hidden: it is then placed, not slid in. */
export type GlideState = { box: GlideBox | null; appear: boolean };

export const HIDDEN_GLIDE: GlideState = { box: null, appear: false };

const near = (a: number, b: number) => Math.abs(a - b) < 0.5;
const same = (a: GlideBox, b: GlideBox) =>
  near(a.top, b.top) && near(a.left, b.left) && near(a.width, b.width) && near(a.height, b.height) && a.destructive === b.destructive && a.disabled === b.disabled;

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

/** Where the glider goes: on the item's box (dimmed like a disabled item, which is 50% dimmed), or transparent. */
export function glideAnimate(box: GlideBox | null) {
  if (!box) return { opacity: 0 };
  return { x: box.left, y: box.top, width: box.width, height: box.height, opacity: box.disabled ? 0.5 : 1 };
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
  return {
    top, left, width: item.offsetWidth, height: item.offsetHeight,
    destructive: item.dataset.variant === "destructive", disabled: item.dataset.disabled !== undefined,
  };
}

/** The attribute base-ui sets on the highlighted menu or select item (by keyboard and by pointer). */
export const HIGHLIGHTED_ATTR = "data-highlighted";

/**
 * Watches the list `root` and reports where its highlight should be, as `nextGlide` takes it: the highlighted item's
 * box, `undefined` (keep its place: the pointer is in a gap of the list) or `null` (hide).
 * - It re-reads when base-ui moves the highlight, and when the list or the highlighted item changes size (a popup
 *   opens before it has its final width, so the first box can be too narrow).
 * - A scroll that clears the highlight hides it even with the pointer in the list (a wheel scroll moves the items away
 *   from under it); gaps keep it again once another item is highlighted.
 * Returns the cleanup.
 */
export function trackHighlight(root: HTMLElement, report: (box: GlideBox | null | undefined) => void): () => void {
  const doc = root.ownerDocument;
  // A popup can open under the pointer, which then never "enters" it.
  let inside = root.matches(":hover");
  let item: HTMLElement | null = null;
  let scrolledFrom: HTMLElement | null | undefined;
  const read = () => {
    const next = root.querySelector<HTMLElement>(`[${HIGHLIGHTED_ATTR}]`);
    if (next !== item) {
      if (item) sizes.unobserve(item);
      if (next) sizes.observe(next);
      // The pointer reached another item since the scroll: gaps keep the highlight again.
      if (next && scrolledFrom !== undefined && next !== scrolledFrom) scrolledFrom = undefined;
      item = next;
    }
    if (next) report(boxWithin(next, root) ?? undefined);
    else report(inside && scrolledFrom === undefined ? undefined : null);
  };
  const sizes = new ResizeObserver(read);
  const highlights = new MutationObserver(read);
  const enter = () => {
    inside = true;
  };
  const leave = () => {
    inside = false;
    read();
  };
  const scrolled = () => {
    scrolledFrom = item;
    read();
  };
  read();
  sizes.observe(root);
  highlights.observe(root, { subtree: true, attributes: true, attributeFilter: [HIGHLIGHTED_ATTR] });
  root.addEventListener("pointerenter", enter);
  root.addEventListener("pointerleave", leave);
  // Scroll events do not bubble: listen in the capture phase for the list's own scroll box and the popup's.
  doc.addEventListener("scroll", scrolled, true);
  return () => {
    highlights.disconnect();
    sizes.disconnect();
    root.removeEventListener("pointerenter", enter);
    root.removeEventListener("pointerleave", leave);
    doc.removeEventListener("scroll", scrolled, true);
  };
}
