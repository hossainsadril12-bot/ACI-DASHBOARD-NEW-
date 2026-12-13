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
  Uploaded: "bg-muted text-gray-700 dark:text-foreground",
  "Manual edit": "bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-200",
  Empty: "border-gray-300 dark:border-input bg-card text-muted-foreground",
};

/** "Now showing: ..." with only the file name allowed to break anywhere (his names are long runs without spaces). */
function NowShowing({ row }: { row: DataSourceRow }) {
  const at = row.file === null ? -1 : row.nowShowing.lastIndexOf(`${row.file} · `);
  if (row.file === null || at < 0) return <p className="text-gray-700 dark:text-foreground">{row.nowShowing}</p>;
  return (
    <p className="text-gray-700 dark:text-foreground">
      {row.nowShowing.slice(0, at)}
      <span className="break-all">{row.file}</span>
      {row.nowShowing.slice(at + row.file.length)}
    </p>
  );
}

/** A grid row: the name, then the lines under it across the free width. On a row of 28rem or more (the list is the
 *  container) the tag and link sit at the right of the name and keep their size; on a narrower row they go below. */
function Row({ row, links }: { row: DataSourceRow; links: boolean }) {
  return (
    <li
      data-testid={`ds-row-${row.key}`}
      className="grid grid-cols-[1rem_minmax(0,1fr)] items-start gap-x-3 gap-y-0.5 py-4 first:pt-0 last:pb-0 @md:grid-cols-[1rem_minmax(0,1fr)_auto]"
    >
      <span aria-hidden className={cn("col-start-1 row-start-1 mt-1 size-4 rounded-[4px] @md:mt-0 @md:self-center", SQUARE[row.key])} />
      <p data-part="name" className="col-start-2 row-start-1 font-semibold text-foreground @md:self-center">{row.name}</p>
      <div data-part="detail" className="col-start-2 row-start-2 min-w-0 space-y-0.5 @md:col-end-4">
        <p className="text-muted-foreground">{row.feeds}</p>
        <NowShowing row={row} />
        {row.loaded && <p className="text-muted-foreground">{row.loaded}</p>}
      </div>
      <div data-part="actions" className="col-start-2 row-start-3 mt-1.5 flex flex-wrap items-center gap-2 @md:col-start-3 @md:row-start-1 @md:mt-0 @md:justify-self-end">
        <Badge variant="outline" className={TAG[row.tag]}>{row.tag}</Badge>
        {links && (
          <Link href={row.href} className={buttonVariants({ variant: "outline", size: "lg" })}>
            Open its upload card<span className="sr-only">{` for ${row.name}`}</span>
          </Link>
        )}
      </div>
    </li>
  );
}

/** `admin`: the rate form. `links`: each row's upload card link (the admin, an editor). */
export function DataSourcesBody({ rows, rate, admin, links }: { rows: DataSourceRow[]; rate: number; admin: boolean; links: boolean }) {
  return (
    <div className="grid gap-6 lg:grid-cols-5">
      <Card className="min-w-0 lg:col-span-3">
        <CardHeader>
          <CardTitle>Data in this dashboard</CardTitle>
          <CardDescription>Update any of these in 6.1 Upload Data or 6.2 Manual Entry</CardDescription>
        </CardHeader>
        <CardContent>
          <ul className="@container divide-y divide-gray-100 dark:divide-border">
            {rows.map((r) => <Row key={r.key} row={r} links={links} />)}
          </ul>
        </CardContent>
      </Card>
      <Card className="min-w-0 self-start lg:col-span-2">
        <CardHeader>
          <CardTitle>Currency for digital spend</CardTitle>
          <CardDescription>Meta, YouTube and TikTok bill in USD; Influencer and Home show it in BDT Mn at this rate</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <p data-testid="ds-rate" className="text-lg font-semibold text-foreground tabular-nums">{`BDT ${rateText(rate)} per USD`}</p>
          {admin && <RateForm rate={rate} />}
        </CardContent>
      </Card>
    </div>
  );
}
