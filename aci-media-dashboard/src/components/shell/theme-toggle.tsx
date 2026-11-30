"use client";

import { useSyncExternalStore } from "react";
import { useTheme } from "next-themes";
import { Moon, Sun } from "lucide-react";
import { cn } from "@/lib/utils";

type Variant = "bar" | "menu";

const noop = () => () => {};

// Top bar: a 40px round icon button. Phone menu: a 40px sidebar row with the name as text.
const STYLE: Record<Variant, string> = {
  bar: "inline-grid size-10 shrink-0 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none",
  menu: "flex min-h-10 w-full items-center gap-2.5 rounded-md px-3 py-2 text-left text-sm leading-5 text-sidebar-foreground transition-colors hover:bg-sidebar-accent hover:text-white focus-visible:ring-3 focus-visible:ring-sidebar-ring/60 focus-visible:outline-none",
};

/** The theme the button switches to. Before the theme is known, dark (the page starts light). */
export const nextTheme = (resolved: string | undefined) => (resolved === "dark" ? "light" : "dark");

/** Moon and "Dark mode" in light mode, sun and "Light mode" in dark mode: the name says what a click does. */
export function ThemeToggleButton({ resolvedTheme, onToggle, variant = "bar" }: { resolvedTheme: string | undefined; onToggle: () => void; variant?: Variant }) {
  const name = nextTheme(resolvedTheme) === "dark" ? "Dark mode" : "Light mode";
  const Icon = name === "Dark mode" ? Moon : Sun;
  return (
    <button type="button" onClick={onToggle} aria-label={variant === "bar" ? name : undefined} title={variant === "bar" ? name : undefined} className={STYLE[variant]}>
      <Icon className={variant === "bar" ? "size-[18px]" : "size-[18px] shrink-0 text-sidebar-foreground/60"} aria-hidden />
      {variant === "menu" && name}
    </button>
  );
}

/**
 * The light and dark mode switch. The theme is only known in the browser, so the server and the first client render
 * show a blank box of the same size (no hydration mismatch, no layout shift).
 */
export function ThemeToggle({ variant = "bar" }: { variant?: Variant }) {
  const mounted = useSyncExternalStore(noop, () => true, () => false);
  const { resolvedTheme, setTheme } = useTheme();
  if (!mounted) return <span aria-hidden="true" className={cn(STYLE[variant], "pointer-events-none")} />;
  return <ThemeToggleButton variant={variant} resolvedTheme={resolvedTheme} onToggle={() => setTheme(nextTheme(resolvedTheme))} />;
}
