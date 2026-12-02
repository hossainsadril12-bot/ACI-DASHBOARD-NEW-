import { barScale } from "@/lib/pages/channel";
import { cn } from "@/lib/utils";

// Stacked columns in plain elements (no chart library), drawn like Home's monthly chart: one column per entry, a
// segment per series bottom up in series order, the total above, a legend, and a read-out line per column for screen
// readers. The caller gives the card around it; this is the chart body. Every figure and text comes from the caller.

/** A series: its key in `values`, its legend label and the Tailwind class(es) of its segment and legend square. */
export type StackSeries = { key: string; label: string; className: string };
type Column = { label: string; values: Record<string, number>; total: number };

export function StackedColumns({ title, testId, series, columns, valueText, unit, empty }: {
  title: string;
  testId: string;
  series: StackSeries[];
  columns: Column[];
  /** A figure as shown: the total above a column, and each figure in the read-out. */
  valueText: (n: number) => string;
  /** The read-out unit, "BDT Mn". */
  unit: string;
  /** Shown instead of the chart when there are no columns or every total is 0. */
  empty: string;
}) {
  const shown = columns.some((c) => c.total > 0);
  const heights = barScale(columns.map((c) => c.total));
  const valueOf = (c: Column, key: string) => c.values[key] ?? 0;
  // "Jul'26: Salt 0.03, total 0.05 BDT Mn": each series with a value, then the total.
  const readOut = (c: Column) =>
    `${c.label}: ${[...series.flatMap((s) => (valueOf(c, s.key) > 0 ? [`${s.label} ${valueText(valueOf(c, s.key))}`] : [])), `total ${valueText(c.total)}`].join(", ")} ${unit}`;

  return (
    <div data-testid={testId} className="min-w-0 space-y-4">
      {!shown ? (
        <p className="py-10 text-center text-sm text-muted-foreground">{empty}</p>
      ) : (
        <>
          {/* The columns scroll inside the card only when they cannot fit (a phone); the page never scrolls sideways.
              Relative, so the sr-only text is placed inside this box. A focusable region, so a keyboard can scroll it. */}
          <div tabIndex={0} role="region" aria-label={title} className="relative overflow-x-auto">
            <div className="flex w-full min-w-max items-end gap-2 pt-6">
              {columns.map((c, i) => {
                const parts = series.reduce((a, s) => a + Math.max(0, valueOf(c, s.key)), 0);
                return (
                  <div key={c.label} data-testid={`${testId}-column`} className="flex min-w-11 flex-1 flex-col items-center gap-2">
                    <div className="relative h-[200px] w-full max-w-12" aria-hidden>
                      <div className="absolute inset-x-0 bottom-0 flex flex-col-reverse" style={{ height: `${heights[i]}%` }}>
                        {c.total > 0 && (
                          <span data-testid={`${testId}-total`} className="absolute bottom-full left-1/2 mb-1 -translate-x-1/2 text-xs font-semibold whitespace-nowrap text-foreground tabular-nums">
                            {valueText(c.total)}
                          </span>
                        )}
                        {series.map((s) =>
                          valueOf(c, s.key) > 0 ? (
                            <div key={s.key} data-series={s.key} className={cn("w-full shrink-0 last-of-type:rounded-t-[3px]", s.className)} style={{ height: `${(valueOf(c, s.key) / parts) * 100}%` }} />
                          ) : null,
                        )}
                      </div>
                    </div>
                    <span className="text-xs whitespace-nowrap text-muted-foreground" aria-hidden>{c.label}</span>
                    {/* The drawn column and its label are hidden from screen readers, which read this line instead. */}
                    <span className="sr-only">{readOut(c)}</span>
                  </div>
                );
              })}
            </div>
          </div>
          <ul data-testid={`${testId}-legend`} className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-gray-600 dark:text-muted-foreground">
            {series.map((s) => (
              <li key={s.key} className="flex items-center gap-1.5">
                <span className={cn("size-3 shrink-0 rounded-[3px]", s.className)} aria-hidden />
                <span>{s.label}</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
