"use client";

import { useState } from "react";
import Link from "next/link";
import { Lock } from "lucide-react";
import { SegmentedButtons } from "@/components/data/segmented";
import type { ChannelKey } from "@/lib/manual/rules";
import { BillboardEditor } from "./billboard-editor";
import { ChannelEditor } from "./channel-editor";
import { FyEditor } from "./fy-editor";
import { ANY_RANGE, defaultQuarter, type BillRange, type ManualEntryData, type Quarter } from "./manual-drafts";

type View = "channel" | "fy" | "bills";
const VIEWS: { key: View; label: string }[] = [
  { key: "channel", label: "Channel cost" },
  { key: "fy", label: "FY media spend" },
  { key: "bills", label: "OOH / billboard bills" },
];

/**
 * Manual Entry (design 3). Every editor stays mounted (only hidden), so unsaved edits survive switching. A viewer sees the
 * same editors with the inputs off; the server refuses a viewer's save anyway.
 */
export function ManualEntry({ admin, data }: { admin: boolean; data: ManualEntryData }) {
  const [view, setView] = useState<View>("channel");
  const [sheet, setSheet] = useState<ChannelKey>("elec");
  const [fyBrand, setFyBrand] = useState<string | null>(null);
  const [billQuery, setBillQuery] = useState("");
  // The Submit Date range lives here with the search, so the remount after a bill save keeps both.
  const [billRange, setBillRange] = useState<BillRange>(ANY_RANGE);
  // One quarter for Channel cost and FY media spend (view controls design 1.1), from the Channel cost FY, the section that
  // opens first. Not remembered after a reload. This renders per request (page.tsx awaits connection()), so the clock read is
  // never in a static shell.
  const [quarter, setQuarter] = useState<Quarter>(() => defaultQuarter(new Date(), data.channel.fyStart));
  return (
    <div className="min-w-0 space-y-4">
      {!admin && (
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg border border-border bg-gray-50 px-4 py-3 text-sm text-gray-700 dark:bg-muted dark:text-foreground">
          <Lock className="size-4 shrink-0 text-muted-foreground" aria-hidden />
          <span>Only the admin can change data. Sign in to edit.</span>
          <Link href="/sign-in" className="font-medium text-primary underline underline-offset-2">Sign in</Link>
        </p>
      )}
      <div className="max-w-full overflow-x-auto">
        <SegmentedButtons label="Manual Entry sections" items={VIEWS} value={view} onChange={setView} />
      </div>
      <section data-testid="manual-channel" hidden={view !== "channel"} className="min-w-0">
        <ChannelEditor key={`channel-${data.channel.versionId ?? "none"}`} {...data.channel} readOnly={!admin} sheet={sheet} onSheet={setSheet}
          quarter={quarter} onQuarter={setQuarter} />
      </section>
      <section data-testid="manual-fy" hidden={view !== "fy"} className="min-w-0">
        <FyEditor key={`fy-${data.fy.versionId ?? "none"}`} {...data.fy} businesses={data.businesses} brandNames={data.brandNames} readOnly={!admin} brand={fyBrand} onBrand={setFyBrand}
          quarter={quarter} onQuarter={setQuarter} />
      </section>
      <section data-testid="manual-bills" hidden={view !== "bills"} className="min-w-0">
        <BillboardEditor key={`bills-${data.billboard.versionId ?? "none"}`} {...data.billboard} businesses={data.businesses} brandNames={data.brandNames} readOnly={!admin}
          query={billQuery} onQuery={setBillQuery} range={billRange} onRange={setBillRange} />
      </section>
    </div>
  );
}
