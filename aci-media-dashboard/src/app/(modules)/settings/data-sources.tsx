import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { CardKey } from "@/lib/ingest/cards";
import { MEDIUM_BG } from "@/lib/channel-colors";
import type { DataSourceRow, DataSourceTag } from "@/lib/pages/settings";
import { rateText } from "@/lib/usd-rate";
import { cn } from "@/lib/utils";
import { RateForm } from "./rate-form";

// The 7.2 body: one row per file type, then the USD rate. Only maps dataSourceRows and the rate to markup.
// File names from his files are React text.

/** TV, Digital and OOH in their medium colours; the calendar in 3.1's emerald-700; FY, Channel and Billing in hues
 *  that no channel (CHANNEL_COLORS) or medium (MEDIUM_BG) uses, so no square reads as a channel. */
const SQUARE: Record<CardKey, string> = {
  atl: MEDIUM_BG.TV,
  digital: MEDIUM_BG.Digital,
  fy: "bg-orange-700",
  channel: "bg-fuchsia-600",
  billing: "bg-indigo-600",
  calendar: "bg-emerald-700",
  billboard: MEDIUM_BG.OOH,
};

const TAG: Record<DataSourceTag, string> = {
  Uploaded: "bg-gray-100 text-gray-700",
  "Manual edit": "bg-amber-50 text-amber-800",
  Empty: "border-gray-300 bg-white text-gray-500",
};

function Row({ row, admin }: { row: DataSourceRow; admin: boolean }) {
  return (
    <li data-testid={`ds-row-${row.key}`} className="flex flex-wrap items-start gap-x-3 gap-y-2 py-4 first:pt-0 last:pb-0">
      <span aria-hidden className={cn("mt-0.5 size-4 shrink-0 rounded-[4px]", SQUARE[row.key])} />
      <div className="min-w-0 flex-1 basis-48 space-y-0.5">
        <p className="font-semibold text-gray-900">{row.name}</p>
        <p className="text-gray-500">{row.feeds}</p>
        <p className="break-words text-gray-700">{row.nowShowing}</p>
        {row.loaded && <p className="text-gray-500">{row.loaded}</p>}
      </div>
      <div className="flex items-center gap-2">
        <Badge variant="outline" className={TAG[row.tag]}>{row.tag}</Badge>
        {admin && (
          <Link href={row.href} className={buttonVariants({ variant: "outline", size: "lg" })}>Open its upload card</Link>
        )}
      </div>
    </li>
  );
}

export function DataSourcesBody({ rows, rate, admin }: { rows: DataSourceRow[]; rate: number; admin: boolean }) {
  return (
    <div className="grid gap-6 lg:grid-cols-5">
      <Card className="min-w-0 lg:col-span-3">
        <CardHeader>
          <CardTitle>Data in this dashboard</CardTitle>
          <CardDescription>Update any of these in 6.1 Upload Data or 6.2 Manual Entry</CardDescription>
        </CardHeader>
        <CardContent>
          <ul className="divide-y divide-gray-100">
            {rows.map((r) => <Row key={r.key} row={r} admin={admin} />)}
          </ul>
        </CardContent>
      </Card>
      <Card className="min-w-0 self-start lg:col-span-2">
        <CardHeader>
          <CardTitle>Currency for digital spend</CardTitle>
          <CardDescription>Meta, YouTube and TikTok bill in USD; Influencer and Home show it in BDT Mn at this rate</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <p data-testid="ds-rate" className="text-lg font-semibold text-gray-900 tabular-nums">{`BDT ${rateText(rate)} per USD`}</p>
          {admin && <RateForm rate={rate} />}
        </CardContent>
      </Card>
    </div>
  );
}
