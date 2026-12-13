import type { ReactNode } from "react";
import { CARD_GRID, StatCard, UnitValue, type StatTone } from "@/components/data/stat-card";
import { Table, TableHead } from "@/components/ui/table";
import type { PhoneOptions } from "@/components/ui/table-phone";
import { mnText } from "@/lib/pages/fy-spend";
import { pctText, type CardText } from "@/lib/pages/billing";
import { cn } from "@/lib/utils";

// Pieces the billing pages share. Billed is the accent colour, unbilled amber-500.

export const BILLED_BG = "bg-primary";
export const UNBILLED_BG = "bg-amber-500";
export const RIGHT = "text-right tabular-nums";

const TONES: Record<string, StatTone> = { billed: "accent", unbilled: "warn", bill: "accent", awaiting: "warn" };

/** A BDT Mn card value: the shared UnitValue, as Home and 2.4 draw theirs; the text reads "1,814.46 BDT Mn". */
export function MnValue({ mn }: { mn: number }) {
  return <UnitValue value={mnText(mn)} unit="BDT Mn" />;
}

/** A Total row cell kept in sight at the foot of its ScrollTable, on a solid background, like the sticky header. */
export const TOTAL_CELL = "sticky bottom-0 z-10 bg-muted-strong";

/** The Total row itself: the same solid band, bold, with no hover change. */
export const TOTAL_ROW = "bg-muted-strong font-semibold text-foreground hover:bg-muted-strong";

/** The cards, `${prefix}-card-${key}`: four on 5.1 and 5.2, five on 5.4. */
export function BillingCards({ prefix, cards }: { prefix: "bo" | "vs" | "ob"; cards: CardText[] }) {
  return (
    <div data-card-grid="" className={cn("grid grid-cols-2", CARD_GRID, cards.length === 5 ? "lg:grid-cols-3 xl:grid-cols-5" : "xl:grid-cols-4")}>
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
 *  A focusable region, so a keyboard can scroll it. Relative, so the cells' sr-only text (absolute) is placed and
 *  clipped inside the scroller; without it that text sat past the page's right edge and the page scrolled sideways.
 *  The shared Table's search field sits above the scroller, so it never scrolls away. `phone` picks the columns on the
 *  phone cards (the shared Table's prop). */
export function ScrollTable({ label, search, searchLabel, phone, columns, hiddenColumns, children }: {
  label: string; search?: boolean; searchLabel?: string; phone?: PhoneOptions;
  /** The shared Columns menu (on for big tables, 9+ named columns); off where the page has its own (5.3). */
  columns?: boolean;
  /** The headings this table starts without (owner, 13 Dec: important columns first). */
  hiddenColumns?: readonly string[]; children: ReactNode;
}) {
  return (
    <Table search={search} searchLabel={searchLabel} phone={phone} columns={columns} hiddenColumns={hiddenColumns} className="w-full caption-bottom border-separate border-spacing-0 text-sm"
      container={{ tabIndex: 0, role: "region", "aria-label": label, className: "relative max-h-[640px] overflow-auto rounded-md" }}>
      {children}
    </Table>
  );
}

/** A sticky column heading. */
export function Head({ children, right }: { children: ReactNode; right?: boolean }) {
  return <TableHead className={cn("sticky top-0 z-20 bg-gray-50 dark:bg-muted", right && "text-right")}>{children}</TableHead>;
}

/** Billed %: a small bar and a whole percent, or the dash when there is no base. */
export function PctCell({ pct }: { pct: number | null }) {
  return (
    <span className="inline-flex items-center justify-end gap-2">
      {pct !== null && (
        <span className="h-1.5 w-12 rounded-full bg-muted" aria-hidden>
          <span className={cn("block h-1.5 rounded-full", BILLED_BG)} style={{ width: `${Math.max(0, Math.min(pct, 100))}%` }} />
        </span>
      )}
      <span className="w-10 text-right tabular-nums">{pctText(pct)}</span>
    </span>
  );
}
