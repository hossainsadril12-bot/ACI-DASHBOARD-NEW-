import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Inbox, type LucideIcon } from "lucide-react";

/** Wix-style empty area: icon, one line of what is missing, one line of what to do next. */
export function EmptyState({ title, message, children, icon: Icon = Inbox, className }: { title: string; message?: string; children?: ReactNode; icon?: LucideIcon; className?: string }) {
  return (
    <div className={cn("flex flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-gray-300 bg-gray-50/60 px-6 py-12 text-center dark:border-input dark:bg-muted/40", className)}>
      <span className="mb-1 grid size-11 place-items-center rounded-full bg-card text-gray-400 shadow-xs ring-1 ring-border dark:text-muted-foreground" aria-hidden>
        <Icon className="size-5" />
      </span>
      <p className="font-medium text-foreground">{title}</p>
      {message && <p className="max-w-md text-sm text-muted-foreground">{message}</p>}
      {children && <div className="mt-3 flex gap-2">{children}</div>}
    </div>
  );
}

/** The empty look inside a card or table (no rows for these filters, nothing this month): a small icon over one
 *  centred line. Page-level "nothing uploaded" keeps EmptyState. */
export function EmptyNote({ children, icon: Icon = Inbox, className }: { children: ReactNode; icon?: LucideIcon; className?: string }) {
  return (
    <div data-slot="empty-note" className={cn("flex flex-col items-center gap-2 px-4 py-8 text-center", className)}>
      <Icon className="size-5 text-gray-400 dark:text-muted-foreground" aria-hidden />
      <p className="max-w-md text-sm text-muted-foreground">{children}</p>
    </div>
  );
}
