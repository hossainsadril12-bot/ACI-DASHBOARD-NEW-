import type { CSSProperties } from "react";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatMn, type FyLine, type FySpendView } from "@/lib/pages/fy-spend";
import { lastMonthColumns } from "@/lib/pages/phone-keys";
import { cn } from "@/lib/utils";
import { monthsHiddenByDefault } from "@/components/ui/table-columns";

// The brand by month table of 3.2. Only maps the view model to markup: every figure comes from fySpendView.

const ZERO = "–"; // the single-character empty marker, as in his file and Manual Entry
/** Table cells carry the number only (the unit is in the subline); same rounding rule as formatMn. */
const num = (n: number) => formatMn(n).replace(/ BDT Mn$/, "");

const sticky = "sticky left-0 z-10 min-w-36 max-w-56 whitespace-normal shadow-[inset_-1px_0_0_var(--color-border)]";
const right = "text-right tabular-nums";

/** Accent tint for a brand month cell: stronger with the value, relative to the biggest brand cell on screen. */
function tint(v: number, maxCell: number): CSSProperties | undefined {
  if (!maxCell || v <= 0) return undefined;
  const alpha = 0.08 + (0.55 * v) / maxCell;
  return { backgroundColor: `color-mix(in oklab, var(--primary) ${(alpha * 100).toFixed(1)}%, transparent)` };
}

/** `data-total-row` on a total Row element lets Table leave it out of its row count from the props alone, so a client
 *  render does not show the search toolbar for 8 brands plus totals and then drop it after mount. The tr gets it from
 *  `kind`, for the server HTML and the search. */
function Row({ line, kind, maxCell }: { line: FyLine; kind: "brand" | "total" | "grand"; maxCell: number; "data-total-row"?: true }) {
  const shade = kind === "grand" ? "bg-muted-strong" : kind === "total" ? "bg-muted" : "bg-card";
  return (
    <TableRow
      data-testid={kind === "grand" ? "fy-grand-total" : undefined}
      data-total-row={kind === "brand" ? undefined : true}
      className={cn(
        kind === "brand" && "group",
        kind === "total" && "bg-muted font-medium hover:bg-muted",
        kind === "grand" && "bg-muted-strong font-semibold hover:bg-muted-strong",
      )}
    >
      <TableCell className={cn(sticky, shade, "text-foreground")}>{line.name}</TableCell>
      {line.m.map((v, i) => (
        <TableCell key={i} className={right}>
          {v === null ? null : v === 0 ? ZERO : kind === "brand" ? (
            <span className="inline-block rounded px-1.5 py-0.5" style={tint(v, maxCell)}>{num(v)}</span>
          ) : (
            num(v)
          )}
        </TableCell>
      ))}
      <TableCell className={cn(right, "font-semibold text-foreground")}>{num(line.fytd)}</TableCell>
      <TableCell className={right}>{line.py === 0 ? ZERO : num(line.py)}</TableCell>
      <TableCell className={right}>{line.pct === null ? ZERO : `${line.pct}%`}</TableCell>
    </TableRow>
  );
}

/** Phone cards: FY to date, the last 3 reported months (the same "not reported yet" rule as the table note) and last
 *  FY full year. Column 0 is Brand, the months follow, then FY to date and last FY. */
function phoneKeys(view: FySpendView): number[] {
  const fytd = 1 + view.monthLabels.length;
  return [fytd, ...lastMonthColumns(view.reported, 1), fytd + 1];
}

export function FyTable({ view }: { view: FySpendView }) {
  return (
    <Table data-testid="fy-table" phone={{ keys: phoneKeys(view) }} hiddenColumns={monthsHiddenByDefault(view.monthLabels, view.reported)}>
      <TableHeader>
        <TableRow className="hover:bg-transparent">
          <TableHead className={cn(sticky, "bg-gray-50 dark:bg-muted")}>Brand</TableHead>
          {view.monthLabels.map((m) => <TableHead key={m} className="text-right">{m}</TableHead>)}
          <TableHead className="text-right">FY to date</TableHead>
          <TableHead className="text-right">{`FY ${view.lastFyLabel} full year`}</TableHead>
          <TableHead className="text-right">{`% of FY ${view.lastFyLabel}`}</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {view.groups.flatMap((g, gi) => [
          ...g.lines.map((l, li) => <Row key={`${gi}-${li}`} line={l} kind="brand" maxCell={view.maxCell} />),
          <Row key={`${gi}-total`} line={g.total} kind="total" maxCell={view.maxCell} data-total-row />,
        ])}
        <Row line={view.grandTotal} kind="grand" maxCell={view.maxCell} data-total-row />
      </TableBody>
    </Table>
  );
}
