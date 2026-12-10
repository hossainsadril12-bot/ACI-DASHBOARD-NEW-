"use client";

import { motion, useReducedMotion } from "motion/react";
import { cn } from "@/lib/utils";
import { markerTransition } from "./glide";

/**
 * The active option's fill, rendered inside the active option only. Every marker of one group shares `layoutId`, so
 * when the active option changes motion slides it (by transform) from the old option to the new one with the sidebar
 * spring; reduced motion moves it at once. It sits under the label (`-z-10`), so the option must be `relative isolate`.
 */
export function SlidingMarker({ layoutId, slot, className }: { layoutId: string; slot: string; className?: string }) {
  const reduce = useReducedMotion() ?? false;
  return (
    <motion.span
      aria-hidden
      data-slot={slot}
      layoutId={layoutId}
      transition={markerTransition(reduce)}
      className={cn("pointer-events-none absolute -z-10", className)}
    />
  );
}
