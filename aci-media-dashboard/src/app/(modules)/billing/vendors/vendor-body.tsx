import Link from "next/link";
import { EmptyState } from "@/components/data/empty-state";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { TableBody, TableCell, TableHeader, TableRow } from "@/components/ui/table";
import {
  TABLE_EMPTY, VENDOR_EMPTY, billingHref, mnNum, statementCell, vendorCards, type VendorView,
} from "@/lib/pages/billing";
import { cn } from "@/lib/utils";
import { ClickableRow } from "../../atl/row-link";
import { BillingCards, Head, PctCell, RIGHT, ScrollTable, TOTAL_CELL, TOTAL_ROW } from "../billing-parts";

// The 5.2 body: four cards and the statement for one vendor, then every vendor. Only maps vendorStatement to markup;
// every figure and text comes from the builder. His names and numbers are React text.

const AMOUNTS = ["PO amount", "Billed", "Unbilled", "ASF", "VAT", "Running unbilled"];
const TEXTS = ["Month", "PO no.", "Invoice", "Business", "Brand(s)", "Media"];

function Statement({ view }: { view: VendorView }) {
  const st = view.statement!;
  const t = st.total;
  return (
    <Card data-testid="vs-statement" className="min-w-0">
      <CardHeader>
        <CardTitle>{st.title}</CardTitle>
        <CardDescription>One line per PO and invoice · running unbilled balance on the right</CardDescription>
      </CardHeader>
      <CardContent>
        {/* Phone cards: brand(s), PO amount, billed, unbilled and running unbilled under the month. */}
        <ScrollTable label={st.title} searchLabel="Search statement" phone={{ keys: [4, 6, 7, 8, 11] }} hiddenColumns={["Invoice", "Business", "ASF", "VAT"]}>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              {TEXTS.map((h) => <Head key={h}>{h}</Head>)}
              {AMOUNTS.map((h) => <Head key={h} right>{h}</Head>)}
            </TableRow>
          </TableHeader>
          <TableBody>
            {st.lines.map((l, i) => (
              <TableRow key={i} data-testid="vs-line">
                <TableCell className="border-b">{l.month}</TableCell>
                <TableCell className="border-b">{l.po}</TableCell>
                <TableCell className="border-b">{l.invoice}</TableCell>
                <TableCell className="min-w-28 border-b whitespace-normal">{l.business}</TableCell>
                <TableCell className="min-w-32 border-b whitespace-normal">{l.brands}</TableCell>
                <TableCell className="border-b">{l.media}</TableCell>
                <TableCell className={cn("border-b", RIGHT)}>{statementCell(l.poAmount)}</TableCell>
                <TableCell className={cn("border-b", RIGHT)}>{statementCell(l.billed)}</TableCell>
                <TableCell className={cn("border-b", RIGHT)}>{statementCell(l.unbilled, true)}</TableCell>
                <TableCell className={cn("border-b", RIGHT)}>{statementCell(l.asf, true)}</TableCell>
                <TableCell className={cn("border-b", RIGHT)}>{statementCell(l.vat, true)}</TableCell>
                <TableCell className={cn("border-b font-medium text-foreground", RIGHT)}>{statementCell(l.running)}</TableCell>
              </TableRow>
            ))}
            <TableRow data-testid="vs-total-row" data-total-row className={TOTAL_ROW}>
              <TableCell colSpan={6} className={TOTAL_CELL}>Total</TableCell>
              <TableCell className={cn(TOTAL_CELL, RIGHT)}>{statementCell(t.poAmount)}</TableCell>
              <TableCell className={cn(TOTAL_CELL, RIGHT)}>{statementCell(t.billed)}</TableCell>
              <TableCell className={cn(TOTAL_CELL, RIGHT)}>{statementCell(t.unbilled, true)}</TableCell>
              <TableCell className={cn(TOTAL_CELL, RIGHT)}>{statementCell(t.asf, true)}</TableCell>
              <TableCell className={cn(TOTAL_CELL, RIGHT)}>{statementCell(t.vat, true)}</TableCell>
              <TableCell className={TOTAL_CELL} />
            </TableRow>
          </TableBody>
        </ScrollTable>
      </CardContent>
    </Card>
  );
}

function AllVendors({ view }: { view: VendorView }) {
  const title = "All vendors";
  return (
    <Card data-testid="vs-vendors" className="min-w-0">
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        <CardDescription>Click a vendor to open its statement · BDT Mn</CardDescription>
      </CardHeader>
      <CardContent>
        {view.vendors.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">{TABLE_EMPTY}</p>
        ) : (
          // Phone cards: every figure (lines, PO value, billed, unbilled, billed %), so no Show all inside a row that opens.
          <ScrollTable label={title} searchLabel="Search vendors" phone={{ keys: [1, 2, 3, 4, 5] }}>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <Head>Vendor</Head>
                <Head right>Lines</Head>
                <Head right>PO value</Head>
                <Head right>Billed</Head>
                <Head right>Unbilled</Head>
                <Head right>Billed %</Head>
              </TableRow>
            </TableHeader>
            <TableBody>
              {view.vendors.map((v) => {
                const href = billingHref("/billing/vendors", { fy: view.fy, vendor: v.name });
                const open = v.name === view.vendor;
                // A click anywhere in the row opens the statement (with script); the name link is the path without
                // script and the one a keyboard and a screen reader reach. Not prefetched: most are never opened.
                return (
                  <ClickableRow key={v.name} href={href} data-testid="vs-vendor-row" className={cn("cursor-pointer", open && "bg-primary/5")}>
                    <TableCell className="min-w-40 border-b py-0 whitespace-normal">
                      <Link href={href} prefetch={false} aria-current={open ? "true" : undefined} className={cn("inline-flex min-h-10 max-sm:min-h-11 items-center py-1 text-foreground underline-offset-2 hover:underline", open && "font-semibold text-primary")}>
                        {v.name}
                      </Link>
                    </TableCell>
                    <TableCell className={cn("border-b", RIGHT)}>{v.lines}</TableCell>
                    <TableCell className={cn("border-b", RIGHT)}>{mnNum(v.po)}</TableCell>
                    <TableCell className={cn("border-b", RIGHT)}>{mnNum(v.billed)}</TableCell>
                    <TableCell className={cn("border-b", RIGHT)}>{mnNum(v.unbilled)}</TableCell>
                    <TableCell className={cn("border-b", RIGHT)}><PctCell pct={v.pct} /></TableCell>
                  </ClickableRow>
                );
              })}
            </TableBody>
          </ScrollTable>
        )}
      </CardContent>
    </Card>
  );
}

export function VendorBody({ view }: { view: VendorView }) {
  return (
    <div className="space-y-6">
      {view.empty || !view.cards || !view.statement ? (
        <EmptyState title={VENDOR_EMPTY} />
      ) : (
        <>
          <BillingCards prefix="vs" cards={vendorCards(view.cards)} />
          <Statement view={view} />
        </>
      )}
      <AllVendors view={view} />
    </div>
  );
}
