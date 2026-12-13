import Link from "next/link";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { atlHref, grpText, mnNum, noDataText, pctText, wholePct, ZERO, type AtlView } from "@/lib/pages/atl";
import { cn } from "@/lib/utils";
import { FormSelect } from "@/components/ui/form-select";
import { FIELD, formKey, HiddenFields, SELECT_W, SHOW } from "./controls";
import { ClickableRow } from "./row-link";

// 2.1 section A: every category for one month. Only maps atlView's overview to markup.

type Row = AtlView["overview"]["rows"][number];

const right = "text-right tabular-nums";
const nameCol = "sticky left-0 z-10 min-w-36 max-w-56 whitespace-normal shadow-[inset_-1px_0_0_var(--color-border)]";
export const TAG = "inline-flex h-5 items-center rounded-md px-2 text-xs font-medium whitespace-nowrap";
/** The emerald "ours" tint (ACI leads, Ours), a dark tint with light text in dark mode. */
export const OURS_TAG = "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-600/20 dark:bg-emerald-950/60 dark:text-emerald-300 dark:ring-emerald-400/30";

function Cells({ r }: { r: Row }) {
  // Always one cell, so the columns stay under their heads: "–" when no listed brand leads (only hidden ones ahead).
  const lead = (
    <TableCell className="whitespace-normal">
      {r.leader ? (
        <span className="inline-flex flex-wrap items-center gap-x-1.5 gap-y-1">
          <span className="text-foreground">{r.leader.name}</span>
          <span className="text-muted-foreground tabular-nums">{wholePct(r.leader.sov)}</span>
          {r.leader.ours && <span className={cn(TAG, OURS_TAG)}>ACI leads</span>}
        </span>
      ) : ZERO}
    </TableCell>
  );
  const catSp = <TableCell className={right}>{mnNum(r.categorySp)}</TableCell>;
  if (r.state === "on-air" && r.own) {
    return (
      <>
        <TableCell className={right}>{grpText(r.own.grp)}</TableCell>
        <TableCell className={right}>{mnNum(r.own.sp)}</TableCell>
        <TableCell className={right}><span className="font-semibold text-foreground">{pctText(r.own.sov)}</span></TableCell>
        <TableCell className={right}>{pctText(r.own.soe)}</TableCell>
        <TableCell className={right}>{`#${r.rank} of ${r.onAir}`}</TableCell>
        {lead}
        {catSp}
      </>
    );
  }
  return (
    <>
      <TableCell className={right}>{ZERO}</TableCell>
      <TableCell className={right}>{ZERO}</TableCell>
      <TableCell className={right}><span className={cn(TAG, "bg-muted text-gray-600 dark:text-muted-foreground")}>Not on air</span></TableCell>
      <TableCell className={right}>{ZERO}</TableCell>
      <TableCell className={right}>{ZERO}</TableCell>
      {lead}
      {catSp}
    </>
  );
}

function OverviewRow({ r, href, monthLabel }: { r: Row; href: string; monthLabel: string }) {
  // A click anywhere in the row opens the detail (ClickableRow, with script). The name link is the path without script
  // and the one a keyboard and a screen reader reach. Not prefetched: one link per category, most never opened.
  return (
    <ClickableRow
      href={href}
      data-testid="atl-overview-row"
      data-slug={r.slug}
      {...(r.selected ? { "data-selected": "true" } : {})}
      className={cn("group cursor-pointer", r.selected && "bg-primary/5 outline-2 -outline-offset-2 outline-primary dark:bg-primary/10")}
    >
      {/* The selected name cell is opaque (it covers the columns scrolling under it): the row's tint mixed into the card. */}
      <TableCell className={cn(nameCol, r.selected ? "bg-[color-mix(in_oklab,var(--primary)_5%,var(--card))] dark:bg-[color-mix(in_oklab,var(--primary)_10%,var(--card))]" : "bg-card")}>
        <Link
          href={href}
          prefetch={false}
          aria-current={r.selected ? "true" : undefined}
          className="flex min-h-10 max-sm:min-h-11 items-center font-semibold text-foreground underline-offset-2 group-hover:text-primary group-hover:underline"
        >
          {r.own?.name ?? r.name}
        </Link>
      </TableCell>
      <TableCell className="text-gray-600 dark:text-muted-foreground">{r.business}</TableCell>
      {r.state === "no-data" ? (
        <TableCell colSpan={7} className="whitespace-normal text-muted-foreground">{noDataText(monthLabel, r.latestLabel)}</TableCell>
      ) : (
        <Cells r={r} />
      )}
    </ClickableRow>
  );
}

export function Overview({ view }: { view: AtlView }) {
  const { overview, detail } = view;
  return (
    <Card data-testid="atl-overview" className="min-w-0">
      <CardHeader>
        <CardTitle>All ATL categories at a glance</CardTitle>
        <CardDescription>Our brand&apos;s TV weight against its category · click a row to open it</CardDescription>
      </CardHeader>
      {/* The table scrolls inside its card (the Table wrapper is overflow-x-auto); the page never scrolls sideways. */}
      <CardContent className="space-y-4">
        {overview.months.length > 0 && (
          <form key={formKey(overview.month, detail?.slug ?? "", detail?.month ?? "", detail?.focus.key ?? "")} action="/atl" className="flex flex-wrap items-end gap-2">
            <label className={FIELD}>
              Month
              <FormSelect name="month" aria-label="Overview month" defaultValue={overview.month} className={SELECT_W}
                options={overview.months.map((m) => ({ value: m.key, label: m.label }))} />
            </label>
            {detail && <HiddenFields pairs={[["cat", detail.slug], ["cmonth", detail.month], ["focus", detail.focus.key]]} />}
            <button type="submit" aria-label="Show month" className={SHOW}>Show</button>
          </form>
        )}
        {/* Phone cards: business, GRP, spend, SOV and SOV rank (so GRP starts shown); a tap on a card opens the category, as the row does. */}
        <Table searchLabel="Search ATL categories" phone={{ keys: [1, 2, 3, 4, 6] }} hiddenColumns={["SOE", "Category spend (BDT Mn)"]}>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead className={cn(nameCol, "bg-gray-50 dark:bg-muted")}>Category (our brand)</TableHead>
              <TableHead>Business</TableHead>
              <TableHead className="text-right">GRP</TableHead>
              <TableHead className="text-right">Spend (BDT Mn)</TableHead>
              <TableHead className="text-right">SOV</TableHead>
              <TableHead className="text-right">SOE</TableHead>
              <TableHead className="text-right">SOV rank</TableHead>
              <TableHead>Category leader (SOV)</TableHead>
              <TableHead className="text-right">Category spend (BDT Mn)</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {overview.rows.map((r) => (
              <OverviewRow
                key={r.slug}
                r={r}
                monthLabel={overview.monthLabel}
                // The selected row keeps the detail's month and focus; another row opens its category at the defaults.
                href={atlHref({ month: overview.month, cat: r.slug, ...(r.selected && detail ? { cmonth: detail.month, focus: detail.focus.key } : {}) }, "atl-detail")}
              />
            ))}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
}
