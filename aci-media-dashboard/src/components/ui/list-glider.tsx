"use client";

import { motion, useReducedMotion } from "motion/react";
import { useLayoutEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { boxWithin, glideTransition, HIDDEN_GLIDE, nextGlide, type GlideBox, type GlideState } from "./glide";

type Glide = { glide: GlideState; destructive: boolean };

/**
 * One highlight that glides to the highlighted item (base-ui `data-highlighted`, set by keyboard and pointer) of the
 * list it sits in. Put it first inside a positioned list (the scroll box or inside it), so it scrolls with the items and
 * the positioned items paint above it. In a gap between items it stays put; it hides when nothing is highlighted and
 * the pointer is out of the list. Coming out of hidden it is placed at once; reduced motion makes every move instant.
 */
export function ListGlider({ className }: { className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const reduce = useReducedMotion() ?? false;
  const [{ glide, destructive }, setGlide] = useState<Glide>({ glide: HIDDEN_GLIDE, destructive: false });

  useLayoutEffect(() => {
    const root = ref.current?.parentElement;
    if (!root) return;
    // A popup can open under the pointer, which then never "enters" it.
    let inside = root.matches(":hover");
    const read = () => {
      const item = root.querySelector<HTMLElement>("[data-highlighted]");
      const box: GlideBox | null | undefined = item ? (boxWithin(item, root) ?? undefined) : inside ? undefined : null;
      setGlide((prev) => {
        const next = nextGlide(prev.glide, box);
        if (next === prev.glide) return prev;
        return { glide: next, destructive: next.box ? next.box.destructive : prev.destructive };
      });
    };
    const enter = () => {
      inside = true;
    };
    const leave = () => {
      inside = false;
      read();
    };
    read();
    const observer = new MutationObserver(read);
    observer.observe(root, { subtree: true, attributes: true, attributeFilter: ["data-highlighted"] });
    root.addEventListener("pointerenter", enter);
    root.addEventListener("pointerleave", leave);
    return () => {
      observer.disconnect();
      root.removeEventListener("pointerenter", enter);
      root.removeEventListener("pointerleave", leave);
    };
  }, []);

  const { box } = glide;
  return (
    <motion.span
      ref={ref}
      aria-hidden
      data-slot="list-glider"
      data-variant={destructive ? "destructive" : undefined}
      initial={false}
      animate={box ? { x: box.left, y: box.top, width: box.width, height: box.height, opacity: 1 } : { opacity: 0 }}
      transition={glideTransition(reduce, glide)}
      className={cn(
        "pointer-events-none absolute top-0 left-0 rounded-md bg-accent data-[variant=destructive]:bg-destructive/10 dark:data-[variant=destructive]:bg-destructive/20",
        className,
      )}
    />
  );
}
