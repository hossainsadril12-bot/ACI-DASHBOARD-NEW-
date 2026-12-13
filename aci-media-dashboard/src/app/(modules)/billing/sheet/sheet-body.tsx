import { EmptyNote } from "@/components/data/empty-state";
import Link from "next/link";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { PhoneMoreCellOnPhone, TableCell, TableHeader, TableHead, TableRow } from "@/components/ui/table";
import { formatBdt } from "@/lib/pages/channel";
import {
  SHEET_NOTE, SHEET_TOTALS_LABEL, TABLE_EMPTY, sheetCaption, sheetHref, sheetMoreText, type SheetKind, type SheetView,
} from "@/lib/pages/billing";
import { labelClass } from "@/lib/pages/billing-sheet-columns";
import { RAW } from "@/lib/pages/billing-sheet-shape";
import { cn } from "@/lib/utils";
import { SegmentedLinks } from "@/components/data/segmented";
import { SearchForm } from "../billing-controls";
import { RIGHT, ScrollTable, TOTAL_CELL, TOTAL_ROW } from "../billing-parts";
import { SheetColumnsMenu, SheetColumnsScope } from "./sheet-columns";

// The 5.3 body: the Search box, All lines | Unbilled only, the Columns menu, then the Billing lines card and the
// footnote. Only maps billingSheet to markup; every cell text comes from the builder and stays React text. The table is
// always drawn with all 22 columns; the Columns menu hides some through the scope's rules.
//
// Show all draws every line (2,956 in his file), so a line is plain <tr> and <td>s: the cells' shared look sits once on
// the <tbody> (BODY), and a cell carries at most one short class, its alignment or the wrap marker. Not `TableRow`: its
// class list would add about 170 bytes a line. On a phone a line ends with the shared phone Show all cell, so a card
// can open the 16 fields that are not keys; it is drawn on the client only (PhoneMoreCellOnPhone): 2,956 cells in the
// server markup would take 100 lines past 60 KB and the body past 80 KB, and a desktop never shows them.

const KIND_CLASS: Record<SheetKind, string | undefined> = {
  number: "text-right",
  percent: "text-right",
  wrap: "bs-wrap",
  text: undefined,
};
/** The look of every line cell (and the hover of every line), once for the whole body. The totals row is the body's
 *  last row: it keeps its own background and has no line under it. */
const BODY = cn(
  "text-xs [&>tr]:transition-colors [&>tr:not(:last-child):hover]:bg-muted/50",
  "[&>tr>td]:px-3 [&>tr>td]:py-2 [&>tr>td]:align-middle [&>tr>td]:whitespace-nowrap [&>tr>td]:tabular-nums [&>tr:not(:last-child)>td]:border-b",
  "[&_td.bs-wrap]:min-w-40 [&_td.bs-wrap]:whitespace-normal",
);

function Toolbar({ view }: { view: SheetView }) {
  const base = { fy: view.fy, q: view.q, all: view.all };
  return (
    <div className="flex min-w-0 flex-wrap items-end gap-3">
      <SearchForm path="/billing/sheet" id="bs-q" q={view.q} placeholder="Vendor, brand, media, PO, invoice"
        keep={[["fy", String(view.fy)], ["unbilled", view.unbilled ? "1" : ""]]} />
      <SegmentedLinks label="Lines shown" value={view.unbilled ? "unbilled" : "all"} items={[
        { key: "all", label: "All lines", href: sheetHref({ ...base, unbilled: false }) },
        { key: "unbilled", label: "Unbilled only", href: sheetHref({ ...base, unbilled: true }) },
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
          <EmptyNote>{TABLE_EMPTY}</EmptyNote>
        ) : (
          <SheetColumnsScope>
            {/* The search box above already searches these lines on the server (q), so no table search. Phone cards:
                vendor, brand, month, PO amount (incl. VAT) and unbilled. */}
            <ScrollTable label={title} search={false} columns={false} phone={{ keys: [RAW.VENDOR, RAW.BRAND, RAW.MONTH_TEXT, RAW.PO_AMOUNT, RAW.UNBILLED] }}>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  {view.columns.map((c, i) => (
                    <TableHead key={i} className={cn("sticky top-0 z-20 bg-gray-50 dark:bg-muted", (c.kind === "number" || c.kind === "percent") && "text-right")}>
                      {c.heading}
                    </TableHead>
                  ))}
                </TableRow>
              </TableHeader>
              <tbody className={BODY}>
                {view.rows.map((r, n) => (
                  <tr key={n} data-testid="bs-row">
                    {r.map((cell, i) => (
                      <td key={i} className={KIND_CLASS[view.columns[i].kind]}>{cell}</td>
                    ))}
                    <PhoneMoreCellOnPhone />
                  </tr>
                ))}
                <TableRow data-testid="bs-total-row" data-total-row="" className={TOTAL_ROW}>
                  {view.columns.map((c, i) => (
                    <TableCell key={i} className={cn("py-2", TOTAL_CELL, c.kind === "number" && RIGHT)}>
                      {c.kind === "number"
                        ? formatBdt(view.totals[i] ?? 0)
                        // The label sits in every text column; the scope shows it in the first one still shown.
                        : <span className={labelClass(i)}>{SHEET_TOTALS_LABEL}</span>}
                    </TableCell>
                  ))}
                </TableRow>
              </tbody>
            </ScrollTable>
          </SheetColumnsScope>
        )}
        {more && (
          <Link href={sheetHref({ fy: view.fy, q: view.q, unbilled: view.unbilled, all: !view.all })} prefetch={false}
            className="inline-flex min-h-10 max-sm:min-h-11 items-center text-sm font-medium text-primary underline-offset-2 hover:underline">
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
      <p className="text-xs text-muted-foreground">{SHEET_NOTE}</p>
    </div>
  );
}
