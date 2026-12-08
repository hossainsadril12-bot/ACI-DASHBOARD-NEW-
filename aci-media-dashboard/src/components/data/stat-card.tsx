import Link from "next/link";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export type StatTone = "neutral" | "good" | "warn" | "bad" | "accent";

const TONE: Record<StatTone, { dot: string; line: string; edge: string }> = {
  neutral: { dot: "bg-gray-300", line: "stroke-gray-400", edge: "" },
  good: { dot: "bg-emerald-500", line: "stroke-emerald-500", edge: "" },
  warn: { dot: "bg-amber-500", line: "stroke-amber-500", edge: "" },
  bad: { dot: "bg-red-500", line: "stroke-red-500", edge: "" },
  accent: { dot: "bg-primary", line: "stroke-primary", edge: "shadow-[inset_0_3px_0_#00A55D]" },
};

/** Small trend line like the Wix key-stat boxes. Needs at least 2 points. */
export function Sparkline({ values, className }: { values: number[]; className?: string }) {
  if (values.length < 2) return null;
  const max = Math.max(...values);
  const min = Math.min(...values);
  const span = max - min || 1;
  const pts = values.map((v, i) => `${(i / (values.length - 1)) * 100},${28 - ((v - min) / span) * 24}`).join(" ");
  return (
    <svg viewBox="0 0 100 30" preserveAspectRatio="none" className={cn("h-8 w-24 overflow-visible", className)} aria-hidden>
      <polyline points={pts} fill="none" strokeWidth={2} vectorEffect="non-scaling-stroke" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/**
 * One key stat: label, big number, short note, optional trend.
 * With `href` the whole box is the link, so the click target is as large as the box (Fitts's law).
 */
export function StatCard({
  label, value, note, href, tone = "neutral", active, testId, trend,
}: { label: string; value: ReactNode; note?: ReactNode; href?: string; tone?: StatTone; active?: boolean; testId?: string; trend?: number[] }) {
  const body = (
    <>
      <p className="flex items-center gap-2 text-sm text-gray-600 dark:text-muted-foreground">
        <span className={cn("size-2 shrink-0 rounded-[2px]", TONE[tone].dot)} aria-hidden />
        {label}
      </p>
      <div className="mt-2 flex items-end justify-between gap-2">
        <p className="text-2xl leading-none font-semibold tracking-tight text-foreground tabular-nums md:text-[28px]">{value}</p>
        {trend && <Sparkline values={trend} className={TONE[tone].line} />}
      </div>
      {note && <p className="mt-2 truncate text-xs text-muted-foreground tabular-nums">{note}</p>}
    </>
  );
  // A size container, so UnitValue sizes by this card's width rather than the screen's.
  const base = cn("@container block rounded-lg border border-border bg-card p-4 md:p-5", TONE[tone].edge, active && "border-primary ring-1 ring-primary");
  return href ? (
    <Link href={href} data-testid={testId} className={cn(base, "transition-[border-color,box-shadow] hover:border-primary/50 hover:shadow-md")}>{body}</Link>
  ) : (
    <div data-testid={testId} className={base}>{body}</div>
  );
}

/**
 * The card width (content box) from which a figure of `chars` characters is drawn at 28px with its unit at 16px on one
 * line: about 12.5px a character, plus 60px for " BDT Mn" (measured at 1280: "1,814.46 BDT Mn" is 154px). Below it the
 * figure is 20px and the unit 14px. Full class strings, so Tailwind finds them.
 */
const FULL_SIZE = [
  { chars: 4, figure: "@min-[8rem]:text-[28px]", unit: "@min-[8rem]:text-base" },
  { chars: 6, figure: "@min-[9rem]:text-[28px]", unit: "@min-[9rem]:text-base" },
  { chars: 8, figure: "@min-[10rem]:text-[28px]", unit: "@min-[10rem]:text-base" },
  { chars: Infinity, figure: "@min-[12rem]:text-[28px]", unit: "@min-[12rem]:text-base" },
] as const;

/**
 * A card value: the figure, then its unit smaller and muted ("1,814.46 BDT Mn"). Home, 2.4 and 5.1 to 5.4 all use it,
 * so their cards behave the same. Sized by the card (StatCard is a size container), not the screen, because a 5-card
 * row at 1280 is about as narrow as a 2-card row on a phone. The figure is full size when it fits with its unit on one
 * line (FULL_SIZE), else smaller; from 8rem (a phone's card) a figure of up to 8 characters and its unit stay on one
 * line at the smaller size, so card heights stay level. In a narrower card the unit may go under the figure, never
 * split itself. A figure with no unit ("58%") is full size from 10rem, with Home's other cards (smaller on a phone).
 */
export function UnitValue({ value, unit }: { value: string; unit: string | null }) {
  const size = FULL_SIZE.find((s) => value.length <= s.chars)!;
  const figure = unit ? size.figure : "@min-[10rem]:text-[28px]";
  const nowrap = value.length <= 8 ? "@min-[8rem]:whitespace-nowrap" : "@min-[10rem]:whitespace-nowrap";
  return (
    <span className={`text-xl ${nowrap} ${figure}`}>
      {unit ? `${value} ` : value}
      {unit && <span className={`text-sm font-medium whitespace-nowrap text-muted-foreground ${size.unit}`}>{unit}</span>}
    </span>
  );
}

/** A smaller figure with its unit apart (the Home snapshots): the unit muted and never split; in a narrow column it
 *  goes under the figure as a whole. */
export function FigureValue({ value, unit }: { value: string; unit?: string }) {
  return unit ? (
    <>
      {`${value} `}
      <span className="text-xs font-medium whitespace-nowrap text-muted-foreground">{unit}</span>
    </>
  ) : (
    value
  );
}

/** The gap of every card grid: 12px on a phone (two cards still fit), 24px from md, the same as between sections. */
export const CARD_GRID = "gap-3 md:gap-6";

/** Up to 4 stats in a row (Miller's law). */
export function StatGrid({ children }: { children: ReactNode }) {
  return <div data-card-grid="" className={cn("grid grid-cols-2 xl:grid-cols-4", CARD_GRID)}>{children}</div>;
}
