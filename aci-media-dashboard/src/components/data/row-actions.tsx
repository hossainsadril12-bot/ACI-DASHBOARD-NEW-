"use client";

import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

/** Icon-only row button with a visible tooltip and an accessible name. 36px target (Fitts's law). */
export function IconAction({
  label, icon: Icon, onClick, disabled, tone = "default",
}: { label: string; icon: LucideIcon; onClick: () => void; disabled?: boolean; tone?: "default" | "danger" }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      disabled={disabled}
      className={cn(
        "inline-grid size-9 max-sm:size-11 place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none disabled:opacity-40",
        tone === "danger" ? "hover:text-red-600 dark:hover:text-red-400" : "hover:text-foreground",
      )}
    >
      <Icon className="size-4" aria-hidden />
    </button>
  );
}
