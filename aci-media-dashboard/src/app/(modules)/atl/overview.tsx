import Link from "next/link";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { atlHref, grpText, mnNum, noDataText, pctText, wholePct, ZERO, type AtlView } from "@/lib/pages/atl";
import { cn } from "@/lib/utils";
import { formKey, HiddenFields, SELECT, SHOW } from "./controls";

// 2.1 section A: every category for one month. Only maps atlView's overview to markup.

type Row = AtlView["overview"]["rows"][number];

const right = "text-right tabular-nums";
const nameCol = "sticky left-0 z-10 min-w-36 max-w-56 whitespace-normal shadow-[inset_-1px_0_0_var(--color-gray-200)]";
export const TAG = "inline-flex h-5 items-center rounded-full px-2 text-xs font-medium whitespace-nowrap";

function Cells({ r }: { r: Row }) {
  const lead = r.leader && (
    <TableCell className="whitespace-normal">
      <span className="inline-flex flex-wrap items-center gap-x-1.5 gap-y-1">
        <span className="text-gray-900">{r.leader.name}</span>
        <span className="text-gray-500 tabular-nums">{wholePct(r.leader.sov)}</span>
        {r.leader.ours && <span className={cn(TAG, "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-600/20")}>ACI leads</span>}
      </span>
    </TableCell>
  );
  const catSp = <TableCell className={right}>{mnNum(r.categorySp)}</TableCell>;
  if (r.state === "on-air" && r.own) {
    return (
      <>
        <TableCell className={right}>{grpText(r.own.grp)}</TableCell>
        <TableCell className={right}>{mnNum(r.own.sp)}</TableCell>
        <TableCell className={right}><span className="font-semibold text-gray-900">{pctText(r.own.sov)}</span></TableCell>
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
      <TableCell className={right}><span className={cn(TAG, "bg-gray-100 text-gray-600")}>Not on air</span></TableCell>
      <TableCell className={right}>{ZERO}</TableCell>
      <TableCell className={right}>{ZERO}</TableCell>
      {lead}
      {catSp}
    </>
  );
}

function OverviewRow({ r, href, monthLabel }: { r: Row; href: string; monthLabel: string }) {
  return (
    <TableRow
      data-testid="atl-overview-row"
      data-slug={r.slug}
      {...(r.selected ? { "data-selected": "true" } : {})}
      className={cn("group relative cursor-pointer hover:bg-gray-50", r.selected && "bg-primary/5 outline-2 -outline-offset-2 outline-primary")}
    >
      <TableCell className={cn(nameCol, r.selected ? "bg-[color-mix(in_oklab,var(--primary)_5%,white)]" : "bg-white group-hover:bg-gray-50")}>
        <Link
          href={href}
          aria-current={r.selected ? "true" : undefined}
          className="flex min-h-10 items-center font-semibold text-gray-900 underline-offset-2 group-hover:text-primary group-hover:underline"
        >
          {r.own?.name ?? r.name}
        </Link>
      </TableCell>
      <TableCell className="text-gray-600">
        {r.business}
        {/* The whole row opens the detail without script. The name cell is sticky, so it is the containing block of
            anything inside it and the name link cannot stretch past it; this empty cover in a plain cell stretches over
            the relative row instead, under the sticky name cell. The name link stays the one a keyboard and a screen
            reader reach. */}
        <Link href={href} aria-hidden="true" tabIndex={-1} className="absolute inset-0" />
      </TableCell>
      {r.state === "no-data" ? (
        <TableCell colSpan={7} className="whitespace-normal text-gray-500">{noDataText(monthLabel, r.latestLabel)}</TableCell>
      ) : (
        <Cells r={r} />
      )}
    </TableRow>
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
            <label className="flex flex-col gap-1 text-xs font-medium text-gray-600">
              Month
              <select name="month" defaultValue={overview.month} className={SELECT}>
                {overview.months.map((m) => <option key={m.key} value={m.key}>{m.label}</option>)}
              </select>
            </label>
            {detail && <HiddenFields pairs={[["cat", detail.slug], ["cmonth", detail.month], ["focus", detail.focus.key]]} />}
            <button type="submit" className={SHOW}>Show</button>
          </form>
        )}
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead className={cn(nameCol, "bg-gray-50")}>Category (our brand)</TableHead>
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
