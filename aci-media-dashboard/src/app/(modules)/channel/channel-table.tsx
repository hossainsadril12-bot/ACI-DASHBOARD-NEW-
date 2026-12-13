import type { CSSProperties } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cellText, footnoteText, formatBdt, mnNum, pctText, tintPct, ZERO, type ChannelView } from "@/lib/pages/channel";
import { lastMonthColumns } from "@/lib/pages/phone-keys";
import { cn } from "@/lib/utils";
import { monthsHiddenByDefault } from "@/components/ui/table-columns";

// The row by month table of 4.1 to 4.3, laid out like his sheet. Only maps the view to markup: every figure comes from channelView.

const edge = "shadow-[inset_-1px_0_0_var(--color-border)]";
/** The name stays put while the months scroll. SL (3rem wide) sticks only from sm up, so on a phone it scrolls away and two months fit beside the name. */
const slCol = "sm:sticky sm:left-0 sm:z-10 w-12 min-w-12 max-w-12";
const nameCol = cn("sticky left-0 sm:left-12 z-10 min-w-28 sm:min-w-36 max-w-56 whitespace-normal", edge);
const right = "text-right tabular-nums";

/** Accent tint for a month cell: stronger with the value, relative to the biggest cell on screen (as on 3.2). */
function tint(v: number | null, maxCell: number): CSSProperties | undefined {
  const pct = tintPct(v, maxCell);
  return pct === null ? undefined : { backgroundColor: `color-mix(in oklab, var(--primary) ${pct.toFixed(1)}%, transparent)` };
}

function Months({ m, maxCell }: { m: (number | null)[]; maxCell?: number }) {
  return m.map((v, i) => {
    const style = maxCell === undefined ? undefined : tint(v, maxCell);
    return (
      <TableCell key={i} className={right}>
        {style ? <span className="inline-block rounded px-1.5 py-0.5" style={style}>{cellText(v)}</span> : cellText(v)}
      </TableCell>
    );
  });
}

/** Phone cards: the name is the card title (column 1; column 0 is SL), with the Total and the last 3 reported months (the
 *  page's own "not reported yet" rule). The months start at column 2, the Total follows them. */
const NAME_COL = 1;
function phoneKeys(view: ChannelView): number[] {
  return [2 + view.monthLabels.length, ...lastMonthColumns(view.reported, 2)];
}

export function ChannelTable({ view, noun }: { view: ChannelView; noun: string }) {
  const note = footnoteText(view);
  return (
    <Card className="min-w-0">
      <CardHeader>
        <CardTitle>{`${noun} × month`}</CardTitle>
        <CardDescription>BDT · darker cells = higher spend · same layout as the sheet</CardDescription>
      </CardHeader>
      {/* The table scrolls inside its card (the Table wrapper is overflow-x-auto); the page never scrolls sideways. */}
      <CardContent className="space-y-3">
        <Table data-testid="ch-table" phone={{ keys: phoneKeys(view), title: NAME_COL }} hiddenColumns={[...monthsHiddenByDefault(view.monthLabels, view.reported), "In Million"]}>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead className={cn(slCol, "bg-gray-50 dark:bg-muted")}>SL</TableHead>
              <TableHead className={cn(nameCol, "bg-gray-50 dark:bg-muted")}>{noun}</TableHead>
              {view.monthLabels.map((m) => <TableHead key={m} className="text-right">{m}</TableHead>)}
              <TableHead className="text-right">Total</TableHead>
              <TableHead className="text-right">%</TableHead>
              <TableHead className="text-right">In Million</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {view.rows.map((r, k) => (
              <TableRow key={`${k}-${r.sl}`} data-testid="ch-row" className="group">
                <TableCell className={cn(slCol, "bg-card text-muted-foreground")}>{r.sl}</TableCell>
                <TableCell className={cn(nameCol, "bg-card text-foreground")}>{r.name}</TableCell>
                <Months m={r.m} maxCell={view.maxCell} />
                <TableCell className={cn(right, "font-semibold text-foreground")}>{r.total === 0 ? ZERO : formatBdt(r.total)}</TableCell>
                <TableCell className={right}>{r.total === 0 ? ZERO : pctText(r.pct)}</TableCell>
                <TableCell className={right}>{r.total === 0 ? ZERO : mnNum(r.mn)}</TableCell>
              </TableRow>
            ))}
            <TableRow data-testid="ch-total-row" data-total-row className="bg-muted-strong font-semibold hover:bg-muted-strong">
              <TableCell className={cn(slCol, "bg-muted-strong")} />
              <TableCell className={cn(nameCol, "bg-muted-strong text-foreground")}>Total</TableCell>
              <Months m={view.totals.m} />
              <TableCell className={cn(right, "text-foreground")}>{view.totals.total === 0 ? ZERO : formatBdt(view.totals.total)}</TableCell>
              <TableCell className={right}>{view.totals.total === 0 ? ZERO : "100%"}</TableCell>
              <TableCell className={right}>{view.totals.total === 0 ? ZERO : mnNum(view.totals.mn)}</TableCell>
            </TableRow>
            <TableRow data-testid="ch-contribution-row" className="bg-muted text-gray-600 hover:bg-muted dark:text-muted-foreground">
              <TableCell className={cn(slCol, "bg-muted")} />
              <TableCell className={cn(nameCol, "bg-muted font-medium text-foreground")}>Contribution</TableCell>
              {view.contribution.map((c, i) => <TableCell key={i} className={right}>{c === null ? "" : `${c}%`}</TableCell>)}
              <TableCell />
              <TableCell />
              <TableCell />
            </TableRow>
          </TableBody>
        </Table>
        {note && <p className="text-xs text-muted-foreground">{note}</p>}
      </CardContent>
    </Card>
  );
}
