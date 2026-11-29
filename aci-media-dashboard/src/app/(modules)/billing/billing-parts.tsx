import type { ReactNode } from "react";
import { StatCard, type StatTone } from "@/components/data/stat-card";
import { TableHead } from "@/components/ui/table";
import { formatMn } from "@/lib/pages/fy-spend";
import { pctText, type CardText } from "@/lib/pages/billing";
import { cn } from "@/lib/utils";

// Pieces the billing pages share. Billed is the accent colour, unbilled amber-500.

export const BILLED_BG = "bg-primary";
export const UNBILLED_BG = "bg-amber-500";
export const RIGHT = "text-right tabular-nums";

const TONES: Record<string, StatTone> = { billed: "accent", unbilled: "warn", bill: "accent", awaiting: "warn" };

/** formatMn's text with the unit set smaller and muted. The figure and unit never break apart, so a big value does
 *  not push "BDT Mn" onto a second line and the card heights stay level; the text still reads "1,814.46 BDT Mn". */
export function MnValue({ mn }: { mn: number }) {
  const text = formatMn(mn);
  const figure = text.replace(/ BDT Mn$/, "");
  return (
    <span className="whitespace-nowrap">
      {figure} <span className="text-sm font-medium text-gray-500 md:text-base">BDT Mn</span>
    </span>
  );
}

/** A Total row cell kept in sight at the foot of its ScrollTable, on a solid background, like the sticky header. */
export const TOTAL_CELL = "sticky bottom-0 z-10 bg-gray-200";

/** The cards, `${prefix}-card-${key}`: four on 5.1 and 5.2, five on 5.4. */
export function BillingCards({ prefix, cards }: { prefix: "bo" | "vs" | "ob"; cards: CardText[] }) {
  return (
    <div className={cn("grid grid-cols-2 gap-3 md:gap-4", cards.length === 5 ? "lg:grid-cols-3 xl:grid-cols-5" : "xl:grid-cols-4")}>
      {cards.map((c) => (
        <StatCard
          key={c.key}
          testId={`${prefix}-card-${c.key}`}
          label={c.label}
          tone={TONES[c.key] ?? "neutral"}
          value={c.mn !== undefined ? <MnValue mn={c.mn} /> : c.text}
          // Notes wrap instead of cutting off on a phone, where the cards are two to a row.
          note={<span className="whitespace-normal">{c.note}</span>}
        />
      ))}
    </div>
  );
}

/** A table that scrolls inside its card both ways with its header kept on top; the page never scrolls sideways.
 *  A focusable region, so a keyboard can scroll it. */
export function ScrollTable({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div tabIndex={0} role="region" aria-label={label} className="max-h-[640px] overflow-auto rounded-md">
      <table className="w-full caption-bottom border-separate border-spacing-0 text-sm">{children}</table>
    </div>
  );
}

/** A sticky column heading. */
export function Head({ children, right }: { children: ReactNode; right?: boolean }) {
  return <TableHead className={cn("sticky top-0 z-20 bg-gray-50", right && "text-right")}>{children}</TableHead>;
}

/** Billed %: a small bar and a whole percent, or the dash when there is no base. */
export function PctCell({ pct }: { pct: number | null }) {
  return (
    <span className="inline-flex items-center justify-end gap-2">
      {pct !== null && (
        <span className="h-1.5 w-12 rounded-full bg-gray-100" aria-hidden>
          <span className={cn("block h-1.5 rounded-full", BILLED_BG)} style={{ width: `${Math.max(0, Math.min(pct, 100))}%` }} />
        </span>
      )}
      <span className="w-10 text-right tabular-nums">{pctText(pct)}</span>
    </span>
  );
}
