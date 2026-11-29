import Link from "next/link";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { TableBody, TableCell, TableHeader, TableHead, TableRow } from "@/components/ui/table";
import { formatBdt } from "@/lib/pages/channel";
import {
  SHEET_NOTE, SHEET_TOTALS_LABEL, TABLE_EMPTY, sheetCaption, sheetHref, sheetMoreText, type SheetKind, type SheetView,
} from "@/lib/pages/billing";
import { columnClass, labelClass } from "@/lib/pages/billing-sheet-columns";
import { cn } from "@/lib/utils";
import { LinkGroup, SearchForm } from "../billing-controls";
import { RIGHT, ScrollTable, TOTAL_CELL } from "../billing-parts";
import { SheetColumnsMenu, SheetColumnsScope } from "./sheet-columns";

// The 5.3 body: the Search box, All lines | Unbilled only, the Columns menu, then the Billing lines card and the
// footnote. Only maps billingSheet to markup; every cell text comes from the builder and stays React text. The table is
// always drawn with all 22 columns; the Columns menu hides some through the scope's classes.

const KIND_CLASS: Record<SheetKind, string> = {
  number: RIGHT,
  percent: RIGHT,
  wrap: "min-w-40 whitespace-normal",
  text: "",
};

function Toolbar({ view }: { view: SheetView }) {
  const base = { fy: view.fy, q: view.q, all: view.all };
  return (
    <div className="flex min-w-0 flex-wrap items-end gap-3">
      <SearchForm path="/billing/sheet" id="bs-q" q={view.q} placeholder="Vendor, brand, media, PO, invoice"
        keep={[["fy", String(view.fy)], ["unbilled", view.unbilled ? "1" : ""]]} />
      <LinkGroup label="Lines shown" items={[
        { key: "all", label: "All lines", href: sheetHref({ ...base, unbilled: false }), active: !view.unbilled },
        { key: "unbilled", label: "Unbilled only", href: sheetHref({ ...base, unbilled: true }), active: view.unbilled },
      ]} />
      <SheetColumnsMenu headings={view.columns.map((c) => c.heading)} />
    </div>
  );
}

function Lines({ view }: { view: SheetView }) {
  const title = "Billing lines";
  const more = sheetMoreText(view);
  return (
    <Card data-testid="bs-table" className="min-w-0">
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        <CardDescription>{sheetCaption(view)}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {view.empty ? (
          <p className="py-6 text-center text-sm text-gray-500">{TABLE_EMPTY}</p>
        ) : (
          <SheetColumnsScope>
            <ScrollTable label={title}>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  {view.columns.map((c, i) => (
                    <TableHead key={i} className={cn("sticky top-0 z-20 bg-gray-50", (c.kind === "number" || c.kind === "percent") && "text-right", columnClass(i))}>
                      {c.heading}
                    </TableHead>
                  ))}
                </TableRow>
              </TableHeader>
              <TableBody className="text-xs">
                {view.rows.map((r, n) => (
                  <TableRow key={n} data-testid="bs-row">
                    {r.map((cell, i) => (
                      <TableCell key={i} className={cn("border-b py-2", KIND_CLASS[view.columns[i].kind], columnClass(i))}>{cell}</TableCell>
                    ))}
                  </TableRow>
                ))}
                <TableRow data-testid="bs-total-row" className="bg-gray-200 font-semibold text-gray-900 hover:bg-gray-200">
                  {view.columns.map((c, i) => (
                    <TableCell key={i} className={cn("py-2", TOTAL_CELL, c.kind === "number" && RIGHT, columnClass(i))}>
                      {c.kind === "number"
                        ? formatBdt(view.totals[i] ?? 0)
                        // The label sits in every text column; the scope shows it in the first one still shown.
                        : <span className={labelClass(i)}>{SHEET_TOTALS_LABEL}</span>}
                    </TableCell>
                  ))}
                </TableRow>
              </TableBody>
            </ScrollTable>
          </SheetColumnsScope>
        )}
        {more && (
          <Link href={sheetHref({ fy: view.fy, q: view.q, unbilled: view.unbilled, all: !view.all })} prefetch={false}
            className="inline-flex min-h-10 items-center text-sm font-medium text-primary underline-offset-2 hover:underline">
            {more}
          </Link>
        )}
      </CardContent>
    </Card>
  );
}

export function SheetBody({ view }: { view: SheetView }) {
  return (
    <div className="space-y-6">
      <Toolbar view={view} />
      <Lines view={view} />
      <p className="text-xs text-gray-500">{SHEET_NOTE}</p>
    </div>
  );
}
