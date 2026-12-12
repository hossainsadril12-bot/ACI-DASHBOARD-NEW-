import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { TableBody, TableCell, TableHeader, TableRow } from "@/components/ui/table";
import { barScale } from "@/lib/pages/channel";
import { formatMn } from "@/lib/pages/fy-spend";
import {
  BILLING_NOTE, NO_UNBILLED, TABLE_EMPTY, chartColumnText, mnNum, overviewCards, type GroupRow, type OverviewView,
} from "@/lib/pages/billing";
import { cn } from "@/lib/utils";
import { BILLED_BG, BillingCards, Head, PctCell, RIGHT, ScrollTable, UNBILLED_BG } from "../billing-parts";

// The 5.1 body: four cards, two charts in plain elements, the By media and By business tables and the note. Only
// maps billingOverview to markup; every figure and text comes from the builder.

/** A part's share of its column, 0 to 100%. `whole` adds the parts floored at 0, so a negative Unbilled (his sheet
 *  has some) never pushes the billed part past its column. */
const share = (part: number, whole: number) => (whole > 0 ? Math.min(100, (Math.max(0, part) / whole) * 100) : 0);

/** Stacked columns: his Billed below, his Unbilled on top, their sum above; the PO value in the tooltip. */
function BilledChart({ view }: { view: OverviewView }) {
  const { title, columns } = view.chart;
  const heights = barScale(columns.map((c) => c.total));
  return (
    <Card data-testid="bo-chart-fy" className="min-w-0 lg:col-span-3">
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        <CardDescription>BDT Mn · billed and unbilled</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {view.empty || columns.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">{TABLE_EMPTY}</p>
        ) : (
          // The columns scroll inside the card only when they cannot fit (a phone), opening on the newest months: the
          // scroller runs right to left, the columns inside left to right. Relative, so the sr-only text is placed
          // inside this box. A focusable region, so a keyboard can scroll it.
          <div tabIndex={0} role="region" aria-label={title} className="relative overflow-x-auto [direction:rtl]">
            <div className="flex w-full min-w-max items-end gap-2 pt-6 [direction:ltr]">
              {columns.map((c, i) => {
                const parts = Math.max(0, c.billed) + Math.max(0, c.unbilled);
                return (
                  <div key={c.label} data-testid="bo-column" title={chartColumnText(c)} className="flex min-w-12 flex-1 flex-col items-center gap-2">
                    <div className="relative h-[200px] w-full max-w-12" aria-hidden>
                      <div className="absolute inset-x-0 bottom-0 flex flex-col-reverse" style={{ height: `${heights[i]}%` }}>
                        {c.total > 0 && (
                          <span data-testid="bo-column-total" className="absolute bottom-full left-1/2 mb-1 -translate-x-1/2 text-xs font-semibold whitespace-nowrap text-foreground tabular-nums">
                            {mnNum(c.total)}
                          </span>
                        )}
                        {c.billed > 0 && <div data-part="billed" className={cn("w-full shrink-0 last-of-type:rounded-t-[3px]", BILLED_BG)} style={{ height: `${share(c.billed, parts)}%` }} />}
                        {c.unbilled > 0 && <div data-part="unbilled" className={cn("w-full shrink-0 last-of-type:rounded-t-[3px]", UNBILLED_BG)} style={{ height: `${share(c.unbilled, parts)}%` }} />}
                      </div>
                    </div>
                    <span className="text-xs whitespace-nowrap text-muted-foreground" aria-hidden>{c.label}</span>
                    {/* The drawn column is hidden from screen readers, which read this line instead. */}
                    <span className="sr-only">{chartColumnText(c)}</span>
                  </div>
                );
              })}
            </div>
          </div>
        )}
        <ul className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-gray-600 dark:text-muted-foreground">
          <li className="flex items-center gap-1.5"><span className={cn("size-3 rounded-[3px]", BILLED_BG)} aria-hidden /><span>Billed</span></li>
          <li className="flex items-center gap-1.5"><span className={cn("size-3 rounded-[3px]", UNBILLED_BG)} aria-hidden /><span>Unbilled</span></li>
        </ul>
      </CardContent>
    </Card>
  );
}

/** Horizontal amber bars, largest unbilled first (the builder's order); the billed amount in the tooltip. */
function UnbilledChart({ view }: { view: OverviewView }) {
  const items = view.unbilledByMedia;
  const widths = barScale(items.map((b) => b.unbilled));
  const title = "Unbilled balance by media";
  return (
    <Card data-testid="bo-chart-media" className="min-w-0 lg:col-span-2">
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        <CardDescription>BDT Mn · what vendors still have to bill</CardDescription>
      </CardHeader>
      <CardContent>
        {items.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">{NO_UNBILLED}</p>
        ) : (
          <ul className="space-y-3">
            {items.map((b, i) => (
              <li key={b.name} data-testid="bo-media-bar" title={`Billed ${formatMn(b.billed)}`} className="text-sm">
                <div className="flex items-center justify-between gap-2" aria-hidden>
                  <span className="min-w-0 break-words text-gray-700 dark:text-foreground">{b.name}</span>
                  <span className="shrink-0 font-medium text-foreground tabular-nums">{mnNum(b.unbilled)}</span>
                </div>
                <div className="mt-1.5 h-2 rounded-full bg-muted" aria-hidden>
                  <div className={cn("h-2 rounded-full", UNBILLED_BG)} style={{ width: `${widths[i]}%` }} />
                </div>
                <span className="sr-only">{`${b.name}: ${formatMn(b.unbilled)} unbilled, billed ${formatMn(b.billed)}`}</span>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

function GroupTable({ testId, title, noun, rows }: { testId: string; title: string; noun: string; rows: GroupRow[] }) {
  return (
    <Card data-testid={testId} className="min-w-0">
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        <CardDescription>BDT Mn</CardDescription>
      </CardHeader>
      <CardContent>
        {rows.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">{TABLE_EMPTY}</p>
        ) : (
          // Phone cards: every figure (PO value, billed, unbilled, billed %).
          <ScrollTable label={title} phone={{ keys: [1, 2, 3, 4] }}>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <Head>{noun}</Head>
                <Head right>PO value</Head>
                <Head right>Billed</Head>
                <Head right>Unbilled</Head>
                <Head right>Billed %</Head>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((r, i) => (
                <TableRow key={`${i}-${r.name}`} data-testid="bo-row">
                  <TableCell className="min-w-28 border-b whitespace-normal text-foreground">{r.name}</TableCell>
                  <TableCell className={cn("border-b", RIGHT)}>{mnNum(r.po)}</TableCell>
                  <TableCell className={cn("border-b", RIGHT)}>{mnNum(r.billed)}</TableCell>
                  <TableCell className={cn("border-b", RIGHT)}>{mnNum(r.unbilled)}</TableCell>
                  <TableCell className={cn("border-b", RIGHT)}><PctCell pct={r.pct} /></TableCell>
                </TableRow>
              ))}
            </TableBody>
          </ScrollTable>
        )}
      </CardContent>
    </Card>
  );
}

export function OverviewBody({ view }: { view: OverviewView }) {
  return (
    <div className="space-y-6">
      <BillingCards prefix="bo" cards={overviewCards(view)} />
      <div className="grid gap-6 lg:grid-cols-5">
        <BilledChart view={view} />
        <UnbilledChart view={view} />
      </div>
      {/* Full width, so the Billed % column shows whole at 1280; side by side only where two fit (2xl). */}
      <div className="grid gap-6 2xl:grid-cols-2">
        <GroupTable testId="bo-table-media" title="By media" noun="Media" rows={view.byMedia} />
        <GroupTable testId="bo-table-business" title="By business" noun="Business" rows={view.byBusiness} />
      </div>
      <p className="text-xs text-muted-foreground">{BILLING_NOTE}</p>
    </div>
  );
}
