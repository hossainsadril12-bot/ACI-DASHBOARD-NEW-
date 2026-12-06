import type { SiteStatus } from "@/lib/ooh/cost";
import type { DivisionName } from "@/lib/ooh/divisions";
import { DIVISIONS } from "@/lib/ooh/divisions";
import { DASH } from "@/lib/pages/ooh-texts";
import { cn } from "@/lib/utils";

// The small status pills the sites table and the site pop-up share. Names are React text.

const PILL = "inline-flex h-5 shrink-0 items-center rounded-full px-2 text-xs font-medium whitespace-nowrap";
const COLOR = new Map(DIVISIONS.map((d) => [d.name, d.color]));
/** Pill-only deeper shades for the three division colours too light for white text (Sadril, 6 Dec 2026), so every pill
 *  reaches 4.5:1. The map keeps the division colours. */
const PILL_SHADE: Partial<Record<DivisionName, string>> = { Dhaka: "#a66616", Chattogram: "#35843f", Mymensingh: "#10837c" };

/** Green: the period covers today. Same green as the bar list notes. */
export function LivePill() {
  return <span className={cn(PILL, "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:ring-emerald-800")}>Live</span>;
}

export function UpcomingPill() {
  return <span className={cn(PILL, "bg-sky-50 text-sky-700 ring-1 ring-sky-200 dark:bg-sky-950/40 dark:text-sky-300 dark:ring-sky-800")}>Upcoming</span>;
}

export function EndedPill() {
  return <span className={cn(PILL, "bg-gray-100 text-gray-600 ring-1 ring-gray-200 dark:bg-muted dark:text-muted-foreground dark:ring-border")}>Ended</span>;
}

/** The sites table's Status cell. */
export function StatusPill({ status }: { status: SiteStatus }) {
  if (status === "live") return <LivePill />;
  if (status === "upcoming") return <UpcomingPill />;
  if (status === "ended") return <EndedPill />;
  return <span className="text-muted-foreground">No dates</span>;
}

export function NotOnMapPill() {
  return <span className={cn(PILL, "bg-amber-100 text-amber-900 ring-1 ring-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:ring-amber-800")}>Not on map</span>;
}

/** The division's colour (a deeper shade where white would be too faint) with white text (Sadril, 6 Dec 2026); a site with no division shows Not on map. */
export function DivisionPill({ name }: { name: DivisionName | null }) {
  if (!name) return <NotOnMapPill />;
  return <span className={cn(PILL, "font-semibold")} style={{ backgroundColor: PILL_SHADE[name] ?? COLOR.get(name)!, color: "#ffffff" }}>{name}</span>;
}

/** Empty text shows a dash. */
export const orDash = (s: string) => (s.trim() ? s : DASH);
