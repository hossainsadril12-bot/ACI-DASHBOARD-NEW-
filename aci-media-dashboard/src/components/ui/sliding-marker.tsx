"use client";

import { motion, useReducedMotion } from "motion/react";
import { cn } from "@/lib/utils";
import { markerTransition } from "./glide";

/**
 * The active option's fill, rendered inside the active option only. Every marker of one group shares `layoutId`, so
 * when the active option changes motion slides it (by transform) from the old option to the new one with the sidebar
 * spring; reduced motion moves it at once. It sits under the labels (`-z-10`): the option is `relative` and the group
 * (not each option) is `isolate`, so while it slides across other options it stays under their labels too.
 * `data-layout-id` shows the group in the markup.
 */
export function SlidingMarker({ layoutId, slot, className }: { layoutId: string; slot: string; className?: string }) {
  const reduce = useReducedMotion() ?? false;
  return (
    <motion.span
      aria-hidden
      data-slot={slot}
      layoutId={layoutId}
      data-layout-id={layoutId}
      transition={markerTransition(reduce)}
      className={cn("pointer-events-none absolute -z-10", className)}
    />
  );
}
