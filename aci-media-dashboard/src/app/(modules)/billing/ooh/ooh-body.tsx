import Link from "next/link";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { TableBody, TableCell, TableHeader, TableRow } from "@/components/ui/table";
import { plural } from "@/lib/pages/billing-params";
import { mnNum, statementCell } from "@/lib/pages/billing";
import { barScale, formatBdt } from "@/lib/pages/channel";
import { formatMn } from "@/lib/pages/fy-spend";
import {
  CHECK_TIP, OOH_EMPTY, OOH_HEADINGS, OOH_NOTE, OOH_STATUS_CAPTION, OOH_VENDOR_CAPTION, oohCaption, oohCards, oohHref, oohMoreText, oohTotalLabel, vendorBars,
  type OohDate, type OohRow, type OohView,
} from "@/lib/pages/ooh-bills";
import { cn } from "@/lib/utils";
import { LinkGroup, SearchForm } from "../billing-controls";
import { BillingCards, Head, RIGHT, ScrollTable, TOTAL_CELL, TOTAL_ROW } from "../billing-parts";

// The 5.4 body: the Search box, five cards, the status and vendor charts in plain elements, then the statement with its
// status chips and the footnote. Only maps oohBills to markup; every figure and text comes from the builder, and his
// text stays React text.

/** A thin outline, so a white or yellow status colour still shows on white. */
const OUTLINE = "ring-1 ring-inset ring-black/15 dark:ring-white/25";
const PAID_BG = "bg-amber-600";
const AWAITING_BG = "bg-amber-200";
const bdt = (mn: number) => `${formatBdt(mn * 1e6)} BDT`;

/** The status in normal text beside a dot in its colour ("#rrggbb" from oohBills, checked there). */
function StatusTag({ status, color }: { status: string; color: string }) {
  return (
    <span data-testid="ob-status" className="inline-flex items-center gap-1.5 whitespace-nowrap">
      <span className={cn("size-2.5 shrink-0 rounded-full", OUTLINE)} style={{ backgroundColor: color }} aria-hidden />
      <span>{status}</span>
    </span>
  );
}

function Toolbar({ view }: { view: OohView }) {
  return (
    <SearchForm path="/billing/ooh" id="ob-q" q={view.q} placeholder="Vendor, PO, bill, brand, location"
      keep={[["fy", String(view.fy)], ["status", view.status === "all" ? "" : view.status]]} />
  );
}

/** One bar per legend status in legend order, in the status colour, scaled to the largest. */
function StatusChart({ view }: { view: OohView }) {
  const widths = barScale(view.byStatus.map((s) => s.amount));
  return (
    <Card data-testid="ob-chart-status" className="min-w-0">
      <CardHeader>
        <CardTitle>Bill amount by status</CardTitle>
        <CardDescription>{OOH_STATUS_CAPTION}</CardDescription>
      </CardHeader>
      <CardContent>
        <ul className="space-y-3">
          {view.byStatus.map((s, i) => (
            <li key={s.status} data-testid="ob-status-bar" title={`${plural(s.count, "bill", "bills")} · ${bdt(s.amount)}`} className="text-sm">
              <div className="flex flex-wrap items-center justify-between gap-x-2" aria-hidden>
                <StatusTag status={s.status} color={s.color} />
                <span className="font-medium text-foreground tabular-nums">{s.label}</span>
              </div>
              <div className="mt-1.5 h-2 rounded-full bg-muted" aria-hidden>
                <div className={cn("h-2 rounded-full", OUTLINE)} style={{ backgroundColor: s.color, width: `${widths[i]}%` }} />
              </div>
              <span className="sr-only">{`${s.status}: ${formatMn(s.amount)}, ${plural(s.count, "bill", "bills")}`}</span>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}

/** Stacked bars per vendor, largest first: paid dark, awaiting payment light; the total on the right. */
function VendorChart({ view }: { view: OohView }) {
  const items = vendorBars(view.byVendor);
  const widths = barScale(items.map((v) => v.total));
  const part = (x: number, total: number) => (total > 0 ? Math.min(100, (Math.max(0, x) / total) * 100) : 0);
  return (
    <Card data-testid="ob-chart-vendor" className="min-w-0">
      <CardHeader>
        <CardTitle>Bill amount by vendor</CardTitle>
        <CardDescription>{OOH_VENDOR_CAPTION}</CardDescription>
      </CardHeader>
      <CardContent>
        {items.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">{OOH_EMPTY}</p>
        ) : (
          // Every vendor up to 15 (the card grows); past that the 12 largest and one Other vendors bar, so no row is cut.
          <ul className="space-y-3">
            {items.map((v, i) => (
              <li key={`${i}-${v.name}`} data-testid="ob-vendor-bar" data-other={v.others ? "" : undefined} title={`Paid ${bdt(v.paid)} · Awaiting payment ${bdt(v.awaiting)}`} className="text-sm">
                <div className="flex items-center justify-between gap-2" aria-hidden>
                  <span className="min-w-0 break-words text-gray-700 dark:text-foreground">{v.name}</span>
                  <span className="shrink-0 font-medium text-foreground tabular-nums">{mnNum(v.total)}</span>
                </div>
                <div className="mt-1.5 h-2 rounded-full bg-muted" aria-hidden>
                  <div className="flex h-2 overflow-hidden rounded-full" style={{ width: `${widths[i]}%` }}>
                    {v.paid > 0 && <div data-part="paid" className={cn("h-2", PAID_BG)} style={{ width: `${part(v.paid, v.paid + v.awaiting)}%` }} />}
                    {v.awaiting > 0 && <div data-part="awaiting" className={cn("h-2", AWAITING_BG)} style={{ width: `${part(v.awaiting, v.paid + v.awaiting)}%` }} />}
                  </div>
                </div>
                <span className="sr-only">{`${v.name}: ${formatMn(v.total)}, paid ${formatMn(v.paid)}, awaiting payment ${formatMn(v.awaiting)}`}</span>
              </li>
            ))}
          </ul>
        )}
        <ul className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-gray-600 dark:text-muted-foreground">
          <li className="flex items-center gap-1.5"><span className={cn("size-3 rounded-[3px]", PAID_BG)} aria-hidden /><span>Paid</span></li>
          <li className="flex items-center gap-1.5"><span className={cn("size-3 rounded-[3px]", AWAITING_BG)} aria-hidden /><span>Awaiting payment</span></li>
        </ul>
      </CardContent>
    </Card>
  );
}

/** A date as "1 Jan 2025", or his original text in grey when it could not be read; a screen reader hears "(as written)". */
function DateText({ d }: { d: OohDate }) {
  return d.unread ? <span className="text-muted-foreground">{d.text}<span className="sr-only"> (as written)</span></span> : <>{d.text}</>;
}

function BillRow({ r }: { r: OohRow }) {
  const c = "border-b py-2";
  return (
    <TableRow data-testid="ob-row" className={cn(!r.paid && "bg-amber-50/60 dark:bg-amber-950/40")}>
      <TableCell className={cn(c, RIGHT)}>{r.sl}</TableCell>
      <TableCell className={cn(c, "min-w-40 font-semibold whitespace-normal text-foreground")}>{r.vendor}</TableCell>
      <TableCell className={c}>{r.po}</TableCell>
      <TableCell className={c}>{r.bill}</TableCell>
      <TableCell className={cn(c, RIGHT)}>{statementCell(r.poAmount)}</TableCell>
      <TableCell className={cn(c, RIGHT)}>{statementCell(r.billAmount)}</TableCell>
      <TableCell className={cn(c, RIGHT)}>{statementCell(r.diff, true)}</TableCell>
      <TableCell className={c}><DateText d={r.start} /></TableCell>
      <TableCell className={c}>
        <DateText d={r.end} />
        {r.check && <span title={CHECK_TIP} className="ml-1.5 rounded bg-amber-100 px-1.5 py-0.5 text-xs font-medium text-amber-800 dark:bg-amber-950/60 dark:text-amber-200">check</span>}
      </TableCell>
      <TableCell className={c}>{r.business}</TableCell>
      <TableCell className={cn(c, "min-w-32 whitespace-normal")}>{r.brand}</TableCell>
      <TableCell className={c}><DateText d={r.submit} /></TableCell>
      <TableCell className={c}><DateText d={r.payReq} /></TableCell>
      <TableCell className={cn(c, "min-w-32 whitespace-normal")}>{r.billNote}</TableCell>
      <TableCell className={c}>{r.cheque}</TableCell>
      <TableCell className={cn(c, "min-w-40 whitespace-normal")}>{r.location}</TableCell>
      <TableCell className={cn(c, "min-w-40 whitespace-normal")}>{r.comments}</TableCell>
      <TableCell className={c}><StatusTag status={r.status} color={r.color} /></TableCell>
    </TableRow>
  );
}

function Statement({ view }: { view: OohView }) {
  const title = "OOH / billboard billing statement";
  const more = oohMoreText(view);
  const t = view.total;
  return (
    <Card data-testid="ob-table" className="min-w-0">
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        <CardDescription>{oohCaption(view)}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <LinkGroup label="Status" items={view.chips.map((c) => ({
          key: c.value, label: c.label, active: c.active, href: oohHref({ fy: view.fy, q: view.q, status: c.value, all: view.all }),
        }))} />
        {view.empty ? (
          <p className="py-6 text-center text-sm text-muted-foreground">{OOH_EMPTY}</p>
        ) : (
          // The search box above already searches these bills on the server (q), so no table search. Phone cards: titled by
          // the vendor (column 1; column 0 is SL), with PO amount, bill amount, brand and status.
          <ScrollTable label={title} search={false} phone={{ keys: [1, 4, 5, 10, 17], title: 1 }}
            hiddenColumns={["Bill No", "Bill Difference", "Start Date", "End Date", "Business", "Payment Request Date", "Bill", "Cheque", "Location", "Comments"]}>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                {OOH_HEADINGS.map((h, i) => <Head key={h} right={[0, 4, 5, 6].includes(i)}>{h}</Head>)}
              </TableRow>
            </TableHeader>
            <TableBody className="text-xs">
              {view.rows.map((r) => <BillRow key={r.sl} r={r} />)}
              <TableRow data-testid="ob-total-row" data-total-row="" className={TOTAL_ROW}>
                <TableCell colSpan={4} className={cn("py-2", TOTAL_CELL)}>{oohTotalLabel(t.bills)}</TableCell>
                <TableCell className={cn("py-2", TOTAL_CELL, RIGHT)}>{statementCell(t.poAmount)}</TableCell>
                <TableCell className={cn("py-2", TOTAL_CELL, RIGHT)}>{statementCell(t.billAmount)}</TableCell>
                <TableCell className={cn("py-2", TOTAL_CELL, RIGHT)}>{statementCell(t.diff)}</TableCell>
                <TableCell colSpan={11} className={TOTAL_CELL} />
              </TableRow>
            </TableBody>
          </ScrollTable>
        )}
        {more && (
          <Link href={oohHref({ fy: view.fy, q: view.q, status: view.status, all: !view.all })} prefetch={false}
            className="inline-flex min-h-10 items-center text-sm font-medium text-primary underline-offset-2 hover:underline">
            {more}
          </Link>
        )}
      </CardContent>
    </Card>
  );
}

export function OohBody({ view }: { view: OohView }) {
  return (
    <div className="space-y-6">
      <Toolbar view={view} />
      <BillingCards prefix="ob" cards={oohCards(view)} />
      <div className="grid gap-6 lg:grid-cols-2">
        <StatusChart view={view} />
        <VendorChart view={view} />
      </div>
      <Statement view={view} />
      <p className="text-xs text-muted-foreground">{OOH_NOTE}</p>
    </div>
  );
}
