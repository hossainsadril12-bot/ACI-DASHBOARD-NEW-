"use client";

import { motion, useReducedMotion } from "motion/react";
import { forwardRef, useState, type ElementType, type HTMLAttributes, type MouseEvent } from "react";
import { cn } from "@/lib/utils";

export interface SharedLayoutBgProps extends HTMLAttributes<HTMLElement> {
  as?: "ul" | "div";
  /** Pixels trimmed from the top and bottom of the highlight. */
  inset?: number;
  pillClassName?: string;
}

export const SharedLayoutBg = forwardRef<HTMLElement, SharedLayoutBgProps>(function SharedLayoutBg(
  { as = "div", inset = 0, pillClassName, className, children, onMouseMove, onMouseLeave, ...rest },
  ref,
) {
  const reduce = useReducedMotion() ?? false;
  const [box, setBox] = useState<{ top: number; height: number } | null>(null);
  const Tag = as as ElementType;
  const Pill = as === "ul" ? motion.li : motion.span;

  const track = (event: MouseEvent<HTMLElement>) => {
    onMouseMove?.(event);
    const root = event.currentTarget;
    const row = (event.target as HTMLElement).closest<HTMLElement>("a,button");
    const sub = row?.closest("[data-slot=sidebar-menu-sub]");
    if (!row || !root.contains(row) || (sub && root.contains(sub))) {
      setBox(null);
      return;
    }
    const r = row.getBoundingClientRect();
    const p = root.getBoundingClientRect();
    setBox({ top: r.top - p.top + inset, height: r.height - inset * 2 });
  };

  return (
    <Tag
      {...rest}
      ref={ref}
      className={cn("relative", className)}
      onMouseMove={track}
      onMouseLeave={(event: MouseEvent<HTMLElement>) => {
        onMouseLeave?.(event);
        setBox(null);
      }}
    >
      <Pill
        aria-hidden
        role={as === "ul" ? "presentation" : undefined}
        initial={false}
        animate={box ? { opacity: 1, top: box.top, height: box.height } : { opacity: 0 }}
        transition={reduce ? { duration: 0 } : { type: "spring", stiffness: 500, damping: 40 }}
        className={cn("pointer-events-none absolute inset-x-0 top-0 list-none", pillClassName)}
      />
      {children}
    </Tag>
  );
});
