"use client";

import type { KeyboardEvent } from "react";
import type { OohPin } from "@/lib/pages/ooh";

// One billboard pin on the OOH map: a navy teardrop with a white dot (amber and 35 % bigger when focused, or while it is being moved), kept at
// the same screen size at any zoom (s = one screen pixel in map units). A button by keyboard: Enter or Space opens it; an assistive-technology click (detail 0) does too.

// A teardrop 24 units tall, its tip at (0, 0) on the site.
const PIN = "M0 0C-1.6-5-8-9.5-8-15.5A8 8 0 1 1 8-15.5C8-9.5 1.6-5 0 0Z";
/** The focused pin: amber-600 keeps 3:1 against its white dot and edge; in dark mode amber-400 with a near-black dot and
 *  edge (amber-400 is under 2:1 against white). */
const FOCUSED = "fill-amber-600 stroke-white dark:fill-amber-400 dark:stroke-slate-950";
/** What a pin announces: the location and the brand, leaving out an empty one. */
export const pinLabel = (p: { location: string; brand: string }) => [p.location, p.brand].map((x) => x.trim()).filter(Boolean).join(", ");
export const pressed = (e: KeyboardEvent) => e.key === "Enter" || e.key === " ";

export function Pin({ pin, s, focused, label, refOf, onOpen, onTip, onTipEnd }: {
  pin: OohPin; s: number; focused: boolean; label: boolean; refOf(el: SVGGElement | null): void;
  onOpen(): void; onTip(el: Element | null, cx?: number, cy?: number): void; onTipEnd(): void;
}) {
  const size = s * (focused ? 1.35 : 1);
  return (
    <g ref={refOf} data-pin={pin.id} data-testid="ooh-pin" role="button" tabIndex={0} aria-label={pinLabel(pin)}
      transform={`translate(${pin.x} ${pin.y})`} className="cursor-pointer outline-none [&:focus-visible>g>path]:stroke-amber-300"
      onPointerEnter={(e) => onTip(null, e.clientX, e.clientY)} onPointerLeave={onTipEnd}
      onFocus={(e) => onTip(e.currentTarget)} onBlur={onTipEnd}
      onKeyDown={(e) => { if (pressed(e)) { e.preventDefault(); onOpen(); } }}
      onClick={(e) => { if (e.detail === 0) onOpen(); }}>
      <g transform={`scale(${size})`}>
        <path d={PIN} className={focused ? FOCUSED : "fill-[#1e2a5a] stroke-white"} strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
        <circle cx={0} cy={-15.5} r={3.2} className={focused ? "fill-white dark:fill-slate-950" : "fill-white"} />
      </g>
      {/* From 3× zoom: the location beside the pin, dark text on a white halo so it reads on every division colour. */}
      {label && (
        <text x={12 * s} y={-12 * s} fontSize={11 * s} fontWeight={600} fill="#0f172a" stroke="white" strokeWidth={3 * s} paintOrder="stroke" className="pointer-events-none">
          {pin.location}
        </text>
      )}
    </g>
  );
}
