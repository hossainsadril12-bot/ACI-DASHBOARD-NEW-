import { ActionForm } from "@/components/data/action-form";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { FormSelect } from "@/components/ui/form-select";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatMillion } from "@/lib/money";
import { formatMonth } from "@/lib/month";
import type { BudgetRow, PlanLevel } from "@/lib/plan";
import { cn } from "@/lib/utils";
import { setBudgetAction } from "./actions";

const LEVEL: Record<PlanLevel, { label: string; className: string }> = {
  ok: { label: "On track", className: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200" },
  orange: { label: "Near limit", className: "bg-orange-100 text-orange-800 dark:bg-orange-950 dark:text-orange-200" },
  red: { label: "Over budget", className: "bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-200" },
  "no-budget": { label: "No budget set", className: "bg-gray-100 text-gray-600 dark:bg-muted dark:text-muted-foreground" },
  "no-spend": { label: "No spend data yet", className: "bg-gray-100 text-gray-600 dark:bg-muted dark:text-muted-foreground" },
};

/** Rounded down, so 99.6% never reads 100% beside Near limit. The tiny step keeps 0.58 * 100 (57.99999999999999) at 58. */
const wholePercent = (pct: number) => Math.floor(pct + 1e-9);

/** `admin` shows the Set budget form; a visitor reads the table (setting a budget requires the admin). */
export function BudgetPanel({ month, rows, admin = false }: { month: string; rows: BudgetRow[]; admin?: boolean }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Budget, plan and actual spend · {formatMonth(month)}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="overflow-x-auto">
          {/* Phone cards: the figures and the status; the reason sits behind Show all. */}
          <Table data-testid="budget-table" searchLabel="Search budget" phone={{ keys: [1, 3, 4, 5, 6] }}>
            <TableHeader>
              <TableRow>
                <TableHead>Brand</TableHead>
                <TableHead className="text-right">Budget (M)</TableHead>
                <TableHead>Reason</TableHead>
                <TableHead className="text-right">Planned (M)</TableHead>
                <TableHead className="text-right">Actual spend (M)</TableHead>
                <TableHead className="text-right">Used</TableHead>
                <TableHead>Status</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((r) => (
                <TableRow key={r.brandId} data-testid={`budget-${r.brandName}`}>
                  <TableCell className="font-medium">{r.brandName}</TableCell>
                  <TableCell className="text-right tabular-nums">{r.budget === null ? "–" : formatMillion(r.budget)}</TableCell>
                  <TableCell className="max-w-80 min-w-40 break-words whitespace-normal">{r.reason ?? "–"}</TableCell>
                  <TableCell className={cn("text-right tabular-nums", r.plannedOverBudget && "font-semibold text-red-700 dark:text-red-400")}>
                    {formatMillion(r.planned)}
                    {r.plannedOverBudget && <span className="sr-only"> (plan is over budget)</span>}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{r.actual === null ? "–" : formatMillion(r.actual)}</TableCell>
                  <TableCell className="text-right tabular-nums">{r.pct === null ? "–" : `${wholePercent(r.pct)}%`}</TableCell>
                  <TableCell>
                    <span className={cn("rounded-md px-2 py-0.5 text-xs", LEVEL[r.level].className)}>{LEVEL[r.level].label}</span>
                    {r.plannedOverBudget && <span className="ml-1 rounded-md bg-red-100 px-2 py-0.5 text-xs text-red-800 dark:bg-red-950 dark:text-red-200">Plan over budget</span>}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
        <p className="text-xs text-muted-foreground">
          Planned cost is split across months by campaign days. Actual spend comes from 3.2 FY Media Spend. Used % compares actual spend with budget.
        </p>

        {admin && <ActionForm action={setBudgetAction} className="flex flex-wrap items-end gap-2 border-t border-border pt-4">
          <input type="hidden" name="month" value={month} />
          <label className="flex flex-col gap-1 text-sm">
            Brand
            <FormSelect name="brandId" aria-label="Budget brand" required defaultValue={rows[0] ? String(rows[0].brandId) : undefined} className="w-56 max-w-full"
              options={rows.map((r) => ({ value: String(r.brandId), label: r.brandName }))} />
          </label>
          <label className="flex flex-col gap-1 text-sm">
            Budget for {formatMonth(month)} (BDT)
            <Input name="amount" aria-label="Budget amount" inputMode="numeric" placeholder="25,000,000" className="w-44" required />
          </label>
          <label className="flex flex-1 flex-col gap-1 text-sm">
            Reason
            <Input name="reason" aria-label="Budget reason" placeholder="Why is this budget set or changed?" required />
          </label>
          <Button type="submit" variant="outline">Set budget</Button>
        </ActionForm>}
      </CardContent>
    </Card>
  );
}
