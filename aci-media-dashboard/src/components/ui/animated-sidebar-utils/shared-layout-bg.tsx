"use client";

import { motion, useReducedMotion } from "motion/react";
import {
  createContext,
  forwardRef,
  useState,
  type ElementType,
  type HTMLAttributes,
  type PointerEvent,
} from "react";
import { cn } from "@/lib/utils";
import { HIDDEN, nextHover, pillTransition, type HoverBox } from "./hover-box";

/** True inside a SharedLayoutBg: its rows leave the hover background to the gliding highlight. */
export const SharedLayoutBgContext = createContext(false);

export interface SharedLayoutBgProps extends HTMLAttributes<HTMLElement> {
  as?: "ul" | "div";
  /** Pixels trimmed from the top and bottom of the highlight. */
  inset?: number;
  pillClassName?: string;
}

/** The row (link or button) under the pointer as a box in `root`, or undefined when the pointer is not on a row. */
function rowBox(root: HTMLElement, target: EventTarget | null, inset: number): HoverBox | undefined {
  if (!(target instanceof Element)) return undefined;
  const row = target.closest<HTMLElement>("a,button");
  if (!row || !root.contains(row)) return undefined;
  const r = row.getBoundingClientRect();
  const p = root.getBoundingClientRect();
  return { top: r.top - p.top + inset, left: r.left - p.left, height: r.height - inset * 2 };
}

/**
 * A list with one soft hover highlight that glides between its rows. In a gap between rows the highlight stays on
 * the last row; it fades out only when the pointer leaves the list. Coming out of hidden it is placed at the row and
 * fades in (no slide from the last row). The state changes only when the hovered row changes.
 */
export const SharedLayoutBg = forwardRef<HTMLElement, SharedLayoutBgProps>(function SharedLayoutBg(
  { as = "div", inset = 0, pillClassName, className, children, onPointerOver, onPointerLeave, ...rest },
  ref,
) {
  const reduce = useReducedMotion() ?? false;
  const [hover, setHover] = useState(HIDDEN);
  const Tag = as as ElementType;
  const Pill = as === "ul" ? motion.li : motion.span;
  const { box, appear } = hover;

  return (
    <Tag
      {...rest}
      ref={ref}
      className={cn("relative", className)}
      onPointerOver={(event: PointerEvent<HTMLElement>) => {
        onPointerOver?.(event);
        const row = rowBox(event.currentTarget, event.target, inset);
        setHover((prev) => nextHover(prev, row));
      }}
      onPointerLeave={(event: PointerEvent<HTMLElement>) => {
        onPointerLeave?.(event);
        setHover((prev) => nextHover(prev, null));
      }}
    >
      <Pill
        aria-hidden
        role={as === "ul" ? "presentation" : undefined}
        initial={false}
        animate={box ? { opacity: 1, top: box.top, left: box.left, height: box.height } : { opacity: 0 }}
        transition={pillTransition(reduce, appear)}
        className={cn("pointer-events-none absolute inset-x-0 top-0 list-none", pillClassName)}
      />
      <SharedLayoutBgContext.Provider value>{children}</SharedLayoutBgContext.Provider>
    </Tag>
  );
});
