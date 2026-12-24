"use client";

import { useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Lock } from "lucide-react";
import { useClearNewParam } from "@/lib/use-new-param";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EmptyState } from "@/components/data/empty-state";
import { CHANNEL_COLORS, FALLBACK_COLOR, mainChannel } from "@/lib/channel-colors";
import { formatMillion } from "@/lib/money";
import { dayLabel, daysInMonth, monthBounds } from "@/lib/month";
import { PLAN_CHANNELS, type CampaignView } from "@/lib/plan";
import { assignLanes, barPosition } from "@/lib/timeline";
import { cn } from "@/lib/utils";
import { CampaignDialog } from "./campaign-dialog";

export type PlanView = "timeline" | "calendar" | "list";
type Option = { id: number; name: string };

const STATUS_CLASS = {
  planned: "bg-gray-100 text-gray-700 dark:bg-muted dark:text-foreground",
  live: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200",
  done: "bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-200",
};
const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

const colorOf = (c: CampaignView) => CHANNEL_COLORS[mainChannel(c.lines) ?? ""] ?? FALLBACK_COLOR;
const dateLabel = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

export function PlanBoard({
  view,
  month,
  today,
  brands,
  campaigns,
  brandId,
  admin = false,
  visitor = false,
}: {
  view: PlanView;
  month: string;
  today: string;
  brands: Option[];
  campaigns: CampaignView[];
  brandId?: number;
  /** Only the admin adds and edits campaigns (the save actions require it); everyone else reads the plan. */
  admin?: boolean;
  /** Nobody is signed in: the note then offers Sign in, which cannot help a signed-in person. */
  visitor?: boolean;
}) {
  const [editing, setEditing] = useState<CampaignView | null>(null);
  const [open, setOpen] = useState(false);
  const [formKey, setFormKey] = useState(0);

  // Quick actions > New campaign arrives as ?new=campaign. Next.js keeps this board mounted across such a push, so it
  // acts each time the parameter appears: a fresh empty form for the admin. Taking the parameter out of the address
  // turns `asked` off again, so a refresh opens nothing and the next click counts as a new arrival.
  const asked = useSearchParams().get("new") === "campaign";
  const [handled, setHandled] = useState(false);
  if (asked !== handled) {
    setHandled(asked);
    if (asked && admin && brands.length > 0) {
      setEditing(null);
      setFormKey((k) => k + 1);
      setOpen(true);
    }
  }
  useClearNewParam(asked);

  const openCampaign = (c: CampaignView | null) => {
    setEditing(c);
    setOpen(true);
  };
  const pick = admin ? openCampaign : undefined;
  const defaultStart = today.startsWith(month) ? today : monthBounds(month).start;

  if (brands.length === 0) {
    return admin ? (
      <EmptyState title="No brands yet" message="Add a brand in Businesses & Brands, or show a hidden one, then plan its campaigns here.">
        <Link href="/businesses" className="text-sm font-medium underline max-sm:inline-flex max-sm:min-h-11 max-sm:items-center">Open Businesses & Brands</Link>
      </EmptyState>
    ) : (
      <EmptyState title="No brands yet" message="The admin adds the brands. Their campaigns then show here." />
    );
  }

  return (
    <section className="space-y-4">
      {!admin && (
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg border border-border bg-gray-50 px-4 py-3 text-sm text-gray-700 dark:bg-muted dark:text-foreground">
          <Lock className="size-4 shrink-0 text-muted-foreground" aria-hidden />
          <span>{visitor ? "Only the admin can edit the plan. Sign in to edit." : "Only the admin can edit the plan."}</span>
          {visitor && <Link href="/sign-in" className="font-medium text-primary underline underline-offset-2 max-sm:inline-flex max-sm:min-h-11 max-sm:items-center">Sign in</Link>}
        </p>
      )}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Legend />
        {admin && <Button onClick={() => openCampaign(null)}>Add campaign</Button>}
      </div>

      {view === "timeline" && <Timeline month={month} today={today} brands={brands} campaigns={campaigns} onSelect={pick} />}
      {view === "calendar" && <Calendar month={month} today={today} campaigns={campaigns} onSelect={pick} />}
      {view === "list" && <List campaigns={campaigns} onSelect={pick} />}

      {campaigns.length === 0 && (
        <EmptyState title="No campaigns this month" message={admin ? "Add a campaign with its dates and planned cost per channel." : "The admin adds campaigns with their dates and planned cost per channel."} />
      )}

      {admin && <CampaignDialog
        key={formKey}
        open={open}
        onOpenChange={setOpen}
        campaign={editing}
        brands={brands}
        defaultStart={defaultStart}
        defaultBrandId={brandId}
      />}
    </section>
  );
}

/** A campaign on the board: a button that opens it for the admin, plain text for a visitor (who cannot edit). */
function Pick({ c, onSelect, children, ...rest }: { c: CampaignView; onSelect?: (c: CampaignView) => void; children: React.ReactNode; className?: string; title?: string; style?: React.CSSProperties }) {
  return onSelect ? (
    <button type="button" onClick={() => onSelect(c)} {...rest}>{children}</button>
  ) : (
    <div {...rest}>{children}</div>
  );
}

function Legend() {
  return (
    <ul className="flex flex-wrap gap-3 text-xs text-muted-foreground" aria-label="Channel colours">
      {PLAN_CHANNELS.map((c) => (
        <li key={c.code} className="flex items-center gap-1">
          <span className={cn("inline-block size-3 rounded-sm", CHANNEL_COLORS[c.code])} />
          {c.name}
        </li>
      ))}
    </ul>
  );
}

function Timeline({
  month, today, brands, campaigns, onSelect,
}: { month: string; today: string; brands: Option[]; campaigns: CampaignView[]; onSelect?: (c: CampaignView) => void }) {
  const days = daysInMonth(month);
  const todayOffset = today.startsWith(month) ? Number(today.slice(8, 10)) - 1 : null;
  const pct = (n: number) => `${(n / days) * 100}%`;

  // A bar is its lane less 6 px. On a phone the admin's bars are buttons, so their lanes grow to give a 44 px target.
  return (
    <div className={cn("overflow-x-auto rounded-lg border border-border bg-card [--lane:30px]", onSelect && "max-sm:[--lane:50px]")} data-testid="plan-timeline">
      <div className="min-w-[900px]">
        <div className="flex border-b border-border text-[11px] text-muted-foreground max-sm:text-xs">
          <div className="w-40 shrink-0 px-3 py-2 font-medium">Brand</div>
          <div className="relative flex flex-1">
            {Array.from({ length: days }, (_, i) => (
              <div key={i} className={cn("flex-1 py-2 text-center", todayOffset === i && "font-semibold text-foreground")}>{i + 1}</div>
            ))}
          </div>
        </div>
        {brands.map((b) => {
          const own = campaigns.filter((c) => c.brandId === b.id);
          const lanes = assignLanes(own.map((c) => ({ id: c.id, start: c.startDate, end: c.endDate })));
          const laneCount = Math.max(1, ...[...lanes.values()].map((l) => l + 1));
          return (
            <div key={b.id} className="flex border-b border-border/60 last:border-b-0">
              <div className="w-40 shrink-0 px-3 py-2 text-sm font-medium text-foreground">{b.name}</div>
              <div className="relative flex-1" style={{ height: `calc(var(--lane) * ${laneCount} + 8px)` }}>
                {todayOffset !== null && (
                  <div aria-hidden className="absolute inset-y-0 w-px bg-red-400" style={{ left: pct(todayOffset + 0.5) }} />
                )}
                {own.map((c) => {
                  const pos = barPosition(c.startDate, c.endDate, month);
                  if (!pos) return null;
                  return (
                    <Pick
                      key={c.id}
                      onSelect={onSelect}
                      c={c}
                      title={`${c.name} · ${dateLabel(c.startDate)} to ${dateLabel(c.endDate)} · ${formatMillion(c.total)}M`}
                      className={cn("absolute truncate rounded px-2 text-left text-xs font-medium shadow-sm hover:opacity-90", colorOf(c))}
                      style={{ left: pct(pos.offset), width: pct(pos.span), top: `calc(var(--lane) * ${lanes.get(c.id) ?? 0} + 4px)`, height: "calc(var(--lane) - 6px)" }}
                    >
                      {c.name}
                    </Pick>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function Calendar({
  month, today, campaigns, onSelect,
}: { month: string; today: string; campaigns: CampaignView[]; onSelect?: (c: CampaignView) => void }) {
  const days = daysInMonth(month);
  const firstWeekday = (new Date(`${month}-01T00:00:00Z`).getUTCDay() + 6) % 7;
  const cells: (string | null)[] = [
    ...Array.from({ length: firstWeekday }, () => null),
    ...Array.from({ length: days }, (_, i) => `${month}-${String(i + 1).padStart(2, "0")}`),
  ];
  while (cells.length % 7) cells.push(null);

  return (
    <div className="overflow-x-auto rounded-lg border border-border bg-card" data-testid="plan-calendar">
      <div className="grid min-w-[700px] grid-cols-7">
        {WEEKDAYS.map((d) => <div key={d} className="border-b border-border px-2 py-1 text-xs font-medium text-muted-foreground">{d}</div>)}
        {cells.map((date, i) => {
          const on = date ? campaigns.filter((c) => c.startDate <= date && c.endDate >= date) : [];
          return (
            <div key={i} className={cn("min-h-24 border-b border-r border-border/60 p-1", !date && "bg-muted/50")}>
              {date && (
                <>
                  <p className={cn("text-xs text-muted-foreground", date === today && "font-semibold text-red-600 dark:text-red-400")}>{Number(date.slice(8))}</p>
                  <div className="mt-1 space-y-0.5">
                    {on.slice(0, 3).map((c) => (
                      <Pick key={c.id} onSelect={onSelect} c={c}
                        className={cn("block w-full truncate rounded px-1 text-left text-[11px] max-sm:text-xs", onSelect && "max-sm:min-h-11", colorOf(c))}>
                        {c.brandName}: {c.name}
                      </Pick>
                    ))}
                    {on.length > 3 && <p className="text-[11px] text-muted-foreground max-sm:text-xs">+{on.length - 3} more</p>}
                  </div>
                </>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function List({ campaigns, onSelect }: { campaigns: CampaignView[]; onSelect?: (c: CampaignView) => void }) {
  if (campaigns.length === 0) return null;
  return (
    <div className="rounded-lg border border-border bg-card p-5" data-testid="plan-list">
      <Table searchLabel="Search campaigns">
        <TableHeader>
          <TableRow>
            <TableHead>Brand</TableHead>
            <TableHead>Campaign</TableHead>
            <TableHead>Dates</TableHead>
            <TableHead>Status</TableHead>
            <TableHead>Channels</TableHead>
            <TableHead className="text-right">Planned (M)</TableHead>
            <TableHead>Updated</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {campaigns.map((c) => (
            <TableRow key={c.id} className={cn(onSelect && "cursor-pointer")} onClick={onSelect ? () => onSelect(c) : undefined}>
              <TableCell>{c.brandName}</TableCell>
              <TableCell className="font-medium">{c.name}</TableCell>
              <TableCell>{dateLabel(c.startDate)} to {dateLabel(c.endDate)}</TableCell>
              <TableCell><span className={cn("rounded-md px-2 py-0.5 text-xs capitalize", STATUS_CLASS[c.status])}>{c.status}</span></TableCell>
              <TableCell>{c.lines.map((l) => l.name).join(", ")}</TableCell>
              <TableCell className="text-right tabular-nums">{formatMillion(c.total)}</TableCell>
              <TableCell className="text-xs text-muted-foreground">{dayLabel(new Date(c.updatedAt))}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
