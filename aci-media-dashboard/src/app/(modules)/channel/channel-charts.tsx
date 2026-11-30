import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { barScale, columnText, mnNum, pctText, shareText, type ChannelView } from "@/lib/pages/channel";

// The two chart cards of 4.1 to 4.3, in plain elements (no chart library). Every figure comes from channelView.

function MonthlyChart({ chart }: { chart: ChannelView["chart"] }) {
  const heights = barScale(chart.map((c) => c.value));
  return (
    <Card data-testid="ch-chart-monthly" className="min-w-0 lg:col-span-3">
      <CardHeader>
        <CardTitle>Monthly spend</CardTitle>
        <CardDescription>BDT Mn · months with data</CardDescription>
      </CardHeader>
      {/* The columns scroll inside the card on a phone; the page never scrolls sideways. */}
      <CardContent className="overflow-x-auto">
        <div className="flex min-w-max items-end gap-2 pt-6">
          {chart.map((c, i) => (
            <div key={c.label} data-testid="ch-month-column" title={columnText(c)} className="flex w-16 shrink-0 flex-col items-center gap-2">
              <div className="relative h-[200px] w-10" aria-hidden>
                <div data-testid="ch-month-bar" className="absolute inset-x-0 bottom-0 rounded-t-[3px] bg-primary" style={{ height: `${heights[i]}%` }}>
                  <span data-testid="ch-month-value" className="absolute bottom-full left-1/2 mb-1 -translate-x-1/2 text-xs font-semibold whitespace-nowrap text-foreground tabular-nums">
                    {mnNum(c.value)}
                  </span>
                </div>
              </div>
              <span className="text-xs whitespace-nowrap text-muted-foreground" aria-hidden>{c.label}</span>
              {/* The drawn column and its label are hidden from screen readers, which read this line instead. */}
              <span className="sr-only">{columnText(c)}</span>
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}

function ShareChart({ share, noun }: { share: ChannelView["share"]; noun: string }) {
  const widths = barScale(share.map((s) => s.value));
  return (
    <Card data-testid="ch-chart-share" className="min-w-0 lg:col-span-2">
      <CardHeader>
        <CardTitle>{`Share by ${noun.toLowerCase()}`}</CardTitle>
        <CardDescription>FY to date, BDT Mn</CardDescription>
      </CardHeader>
      <CardContent>
        <ul className="max-h-[300px] space-y-3 overflow-y-auto pr-1">
          {share.map((s, i) => (
            <li key={`${i}-${s.name}`} data-testid="ch-share-bar" title={`${pctText(s.pct)} of total`} className="text-sm">
              <div className="flex items-center justify-between gap-2" aria-hidden>
                <span className="min-w-0 break-words text-gray-700 dark:text-foreground">{s.name}</span>
                <span data-testid="ch-share-value" className="shrink-0 font-medium text-foreground tabular-nums">{mnNum(s.value)}</span>
              </div>
              <div className="mt-1.5 h-1.5 rounded-full bg-muted" aria-hidden>
                <div className="h-1.5 rounded-full bg-primary" style={{ width: `${widths[i]}%` }} />
              </div>
              <span className="sr-only">{shareText(s)}</span>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}

/** Monthly spend and the share list, side by side 3:2 on a wide screen, stacked on a phone. Nothing with no spend yet. */
export function ChannelCharts({ view, noun }: { view: ChannelView; noun: string }) {
  if (!view.chart.length) return null;
  return (
    <div className="grid gap-6 lg:grid-cols-5">
      <MonthlyChart chart={view.chart} />
      <ShareChart share={view.share} noun={noun} />
    </div>
  );
}
