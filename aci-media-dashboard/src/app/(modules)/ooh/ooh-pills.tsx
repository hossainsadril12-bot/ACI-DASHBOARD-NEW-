import type { DivisionName } from "@/lib/ooh/divisions";
import { DIVISIONS } from "@/lib/ooh/divisions";
import { textOn } from "@/lib/ooh/text-on";
import { DASH } from "@/lib/pages/ooh-texts";
import { cn } from "@/lib/utils";

// The small status pills the sites table and the site pop-up share. Names are React text.

const PILL = "inline-flex h-5 shrink-0 items-center rounded-full px-2 text-xs font-medium whitespace-nowrap";
const COLOR = new Map(DIVISIONS.map((d) => [d.name, d.color]));

/** Green: the period covers today. Same green as the bar list notes. */
export function LivePill() {
  return <span className={cn(PILL, "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:ring-emerald-800")}>Live</span>;
}

export function NotOnMapPill() {
  return <span className={cn(PILL, "bg-amber-100 text-amber-900 ring-1 ring-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:ring-amber-800")}>Not on map</span>;
}

/** The division's own colour with the text colour that reads best on it (white or near-black); a site with no division shows Not on map. */
export function DivisionPill({ name }: { name: DivisionName | null }) {
  if (!name) return <NotOnMapPill />;
  const bg = COLOR.get(name)!;
  return <span className={cn(PILL, "font-semibold")} style={{ backgroundColor: bg, color: textOn(bg) }}>{name}</span>;
}

/** Empty text shows a dash. */
export const orDash = (s: string) => (s.trim() ? s : DASH);
