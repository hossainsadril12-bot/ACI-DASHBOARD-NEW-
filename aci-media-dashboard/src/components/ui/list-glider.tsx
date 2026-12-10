"use client";

import { motion, useReducedMotion } from "motion/react";
import { useLayoutEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { glideAnimate, glideTransition, HIDDEN_GLIDE, nextGlide, trackHighlight, type GlideState } from "./glide";

type Glide = { glide: GlideState; destructive: boolean };

/**
 * One highlight that glides to the highlighted item (base-ui `data-highlighted`, set by keyboard and pointer) of the
 * list it sits in. Put it first inside a positioned list (the scroll box or inside it), so it scrolls with the items and
 * the positioned items, labels and separators paint above it. It re-measures when the list or the item changes size
 * (a popup opens before its final width). In a gap between items it stays put; it hides when nothing is highlighted
 * and the pointer is out of the list, or a scroll cleared the highlight. Under a disabled item it is dimmed like the
 * item. Coming out of hidden it is placed at once; reduced motion makes every move instant.
 */
export function ListGlider({ className }: { className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const reduce = useReducedMotion() ?? false;
  const [{ glide, destructive }, setGlide] = useState<Glide>({ glide: HIDDEN_GLIDE, destructive: false });

  useLayoutEffect(() => {
    const root = ref.current?.parentElement;
    if (!root) return;
    return trackHighlight(root, (box) =>
      setGlide((prev) => {
        const next = nextGlide(prev.glide, box);
        if (next === prev.glide) return prev;
        // Hiding keeps the last tint, so a destructive highlight fades out red.
        return { glide: next, destructive: next.box ? next.box.destructive : prev.destructive };
      }),
    );
  }, []);

  return (
    <motion.span
      ref={ref}
      aria-hidden
      data-slot="list-glider"
      data-variant={destructive ? "destructive" : undefined}
      initial={false}
      animate={glideAnimate(glide.box)}
      transition={glideTransition(reduce, glide)}
      className={cn(
        "pointer-events-none absolute top-0 left-0 rounded-md bg-accent data-[variant=destructive]:bg-destructive/10 dark:data-[variant=destructive]:bg-destructive/20",
        className,
      )}
    />
  );
}
