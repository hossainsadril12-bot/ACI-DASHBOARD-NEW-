import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { barScale } from "@/lib/pages/channel";
import { PLATFORMS, stackScale, type Platform } from "@/lib/pages/digital";
import { cn } from "@/lib/utils";

// The 2.2 and 2.4 charts, in plain elements (no chart library), like the 3.1 and 4.x charts. Every figure and every
// text comes from the builders; these only lay them out.

/** Platform colours: Meta sky, YouTube rose, TikTok near-black. TikTok's near-black is under 3:1 on the dark card and
 *  read as an empty box with an edge, so in dark mode it is a light grey (TikTok's own black-and-white), filled. */
export const PLATFORM_BG: Record<Platform, string> = { Meta: "bg-sky-600", YouTube: "bg-rose-600", TikTok: "bg-gray-800 dark:bg-gray-300" };

type Month = { month: string; label: string; values: Record<Platform, number>; total: number };

/** Stacked columns, one per month, a segment per platform, the total above each column and a legend. */
export function MonthlyChart({ prefix, sub, monthly, totalText, columnText }: {
  prefix: "dg" | "inf"; sub: string; monthly: Month[]; totalText: (n: number) => string; columnText: (m: Month) => string;
}) {
  if (!monthly.length) return null;
  const scale = stackScale(monthly);
  const title = "Spend by month and platform";
  return (
    <Card data-testid={`${prefix}-chart-monthly`} className="min-w-0">
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        <CardDescription>{sub}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {/* The columns stretch across a wide card and scroll inside it only when they cannot fit (a phone); the page
            never scrolls sideways. Relative, so the sr-only text is placed inside this box. A focusable region, so a
            keyboard can scroll it. */}
        <div tabIndex={0} role="region" aria-label={title} className="relative overflow-x-auto">
          <div className="flex w-full min-w-max items-end gap-2 pt-6">
            {monthly.map((m, i) => (
              <div key={m.month} className="flex min-w-14 flex-1 flex-col items-center gap-2">
                <div className="relative h-[200px] w-full max-w-12" aria-hidden>
                  <div className="absolute inset-x-0 bottom-0 flex flex-col-reverse" style={{ height: `${scale[i].height}%` }}>
                    <span data-testid={`${prefix}-month-total`} className="absolute bottom-full left-1/2 mb-1 -translate-x-1/2 text-xs font-semibold whitespace-nowrap text-foreground tabular-nums">
                      {totalText(m.total)}
                    </span>
                    {PLATFORMS.map((p) =>
                      m.values[p] > 0 ? (
                        <div key={p} data-platform={p} className={cn("w-full shrink-0 last-of-type:rounded-t-[3px]", PLATFORM_BG[p])} style={{ height: `${scale[i].parts[p]}%` }} />
                      ) : null,
                    )}
                  </div>
                </div>
                <span className="text-xs whitespace-nowrap text-muted-foreground" aria-hidden>{m.label}</span>
                {/* The drawn column and its label are hidden from screen readers, which read this line instead. */}
                <span className="sr-only">{columnText(m)}</span>
              </div>
            ))}
          </div>
        </div>
        <ul data-testid={`${prefix}-legend`} className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-gray-600 dark:text-muted-foreground">
          {PLATFORMS.map((p) => (
            <li key={p} className="flex items-center gap-1.5">
              <span className={cn("size-3 rounded-[3px]", PLATFORM_BG[p])} aria-hidden />
              <span>{p}</span>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}

/** Horizontal bars, biggest first (the builder's order). Home's and 2.3's bars use it too. An item's `note` (2.3: last
 *  FY's figure) shows under its bar and joins its read-out. */
export function BarsChart({ prefix, title, sub, items, valueText, footnote }: {
  prefix: "dg" | "inf" | "home" | "ooh"; title: string; sub: string; items: { name: string; value: number; note?: string }[]; valueText: (n: number) => string;
  /** A line under the bars (2.3: the credits the bars leave out). */
  footnote?: string;
}) {
  if (!items.length) return null;
  const widths = barScale(items.map((b) => b.value));
  return (
    <Card data-testid={`${prefix}-bars`} className="min-w-0">
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        <CardDescription>{sub}</CardDescription>
      </CardHeader>
      <CardContent>
        {/* A focusable region, so a keyboard can scroll a long list; the list inside keeps its list role. */}
        <div tabIndex={0} role="region" aria-label={title} className="max-h-[360px] overflow-y-auto pr-1">
          <ul className="space-y-3">
            {items.map((b, i) => (
              <li key={`${i}-${b.name}`} data-testid={`${prefix}-bar`} className="text-sm">
                <div className="flex items-center justify-between gap-2" aria-hidden>
                  <span className="min-w-0 break-words text-gray-700 dark:text-foreground">{b.name}</span>
                  <span className="shrink-0 font-medium text-foreground tabular-nums">{valueText(b.value)}</span>
                </div>
                <div className="mt-1.5 h-2 rounded-full bg-muted" aria-hidden>
                  <div className="h-2 rounded-full bg-primary" style={{ width: `${widths[i]}%` }} />
                </div>
                {b.note && <p className="mt-1 text-xs text-muted-foreground tabular-nums" aria-hidden>{b.note}</p>}
                <span className="sr-only">{`${b.name}: ${valueText(b.value)}${b.note ? `, ${b.note}` : ""}`}</span>
              </li>
            ))}
          </ul>
        </div>
        {footnote && <p data-testid={`${prefix}-bars-note`} className="mt-3 text-xs leading-relaxed text-muted-foreground">{footnote}</p>}
      </CardContent>
    </Card>
  );
}
