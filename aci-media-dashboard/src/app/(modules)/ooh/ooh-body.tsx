import { SegmentedLinks } from "@/components/data/segmented";
import { StackedColumns, type StackSeries } from "@/components/data/stacked-columns";
import { StatCard, UnitValue } from "@/components/data/stat-card";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { mnText } from "@/lib/pages/fy-spend";
import { NONE, OTHER, type OohView } from "@/lib/pages/ooh";
import { cn } from "@/lib/utils";
import { formKey, HiddenFields, SELECT, SHOW } from "../atl/controls";
import { BarsChart } from "../digital-performance/digital-charts";
import { OohMapCard } from "./ooh-map";
import { OohSitesProvider } from "./ooh-sites-context";
import { SitesTable } from "./sites-table";

// The 2.3 body: five KPI cards, the division map, billboard cost by month, all sites, and the two FY-report cards.
// Only maps oohView to markup; every figure and text comes from the builder. Names from his files are React text.
// Viewers and the admin see the same page in this slice (no edit controls).

/** Series colours by index, cycling; "No business" and "Other brands" are gray (gray-400 alone is under 3:1 on white,
 *  so it gets a gray-500 edge, as Home's "Other"; amber-500 likewise). */
const SERIES_BG = ["bg-blue-600", "bg-orange-500", "bg-emerald-600", "bg-amber-500 ring-1 ring-inset ring-amber-600", "bg-violet-600", "bg-cyan-600"];
const GRAY = "bg-gray-400 ring-1 ring-inset ring-gray-500";
const colour = (i: number) => SERIES_BG[i % SERIES_BG.length];
const NO_REPORT = "No FY spend report yet";
/** A link picker up to this many FYs; more go in a select. */
const MAX_LINKS = 4;
const RIGHT = "text-right tabular-nums";

/** Card notes wrap instead of cutting off on a phone, where the cards are two to a row. */
const Wrap = ({ children }: { children: string }) => <span className="whitespace-normal">{children}</span>;

function Kpis({ view }: { view: OohView }) {
  // Five cards: two to a row on a phone, three on a laptop, all five in one row from xl (as 2.2 and 2.4).
  return (
    <div className="grid grid-cols-2 gap-3 md:gap-4 lg:grid-cols-3 xl:grid-cols-5">
      {view.kpis.map((k) => (
        <StatCard key={k.id} label={k.label} testId={`ooh-kpi-${k.id}`} tone={k.id === "fycost" ? "accent" : "neutral"}
          value={<UnitValue value={k.value} unit={k.unit} />} note={<Wrap>{k.note}</Wrap>} />
      ))}
    </div>
  );
}

/** The FY choice for the cost card: links (keeping the map metric), or a GET form with a select past MAX_LINKS. */
function FyPicker({ view }: { view: OohView }) {
  const keep: [string, string][] = view.metric === "cost" ? [["metric", "cost"]] : [];
  const href = (fy: number) => `/ooh?${new URLSearchParams([["fy", String(fy)], ...keep]).toString()}`;
  if (view.fyOptions.length <= MAX_LINKS) {
    return (
      // Scrolls inside the card if four FYs cannot fit on a phone.
      <div className="min-w-0 max-w-full overflow-x-auto">
        <SegmentedLinks label="Financial year" value={String(view.fyStart)}
          items={view.fyOptions.map((o) => ({ key: String(o.value), label: o.label, href: href(o.value) }))} />
      </div>
    );
  }
  return (
    <form key={formKey(String(view.fyStart), view.metric)} action="/ooh" className="flex min-w-0 max-w-full items-end gap-2">
      <HiddenFields pairs={keep} />
      <label className="flex min-w-0 flex-col gap-1 text-xs font-medium text-gray-600 dark:text-muted-foreground">
        Financial year
        <select name="fy" defaultValue={String(view.fyStart)} className={SELECT}>
          {view.fyOptions.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
      </label>
      <button type="submit" className={SHOW}>Show</button>
    </form>
  );
}

function CostByMonth({ view }: { view: OohView }) {
  const c = view.costByMonth;
  const title = `Billboard cost by month · ${view.fyLabel}`;
  const series: StackSeries[] = c.series.map((s) => ({ key: s.key, label: s.label, className: s.key === NONE ? GRAY : colour(s.index) }));
  const swatch = new Map(series.map((s) => [s.key, s.className]));
  return (
    <Card data-testid="ooh-cost-month" className="min-w-0">
      <CardHeader>
        {/* min-w-0: the header is a grid, whose track would otherwise grow to the picker's full width on a phone. */}
        <div className="flex min-w-0 flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <CardTitle>{title}</CardTitle>
            <CardDescription>Each site&apos;s contract cost is spread evenly over its start–end period · BDT Mn · by business</CardDescription>
          </div>
          <FyPicker view={view} />
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {/* Side by side (2/3 and 1/3) from xl; below that the 1/3 column is too narrow for the table, so it goes under. */}
        <div className="grid gap-6 xl:grid-cols-3">
          <div className="min-w-0 xl:col-span-2">
            <StackedColumns title={title} testId="ooh-cost-chart" series={series} columns={c.columns} valueText={mnText} unit="BDT Mn"
              empty={`No billboard cost in ${view.fyLabel}`} />
          </div>
          {/* A focusable region, so a keyboard can scroll the table if a long business name widens it on a phone. */}
          <div data-testid="ooh-cost-business" tabIndex={0} role="region" aria-label={`Billboard cost by business, ${view.fyLabel}`} className="min-w-0 self-start overflow-x-auto">
            <table className="w-full border-separate border-spacing-0 text-sm">
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead>Business</TableHead>
                  <TableHead className="text-right">{`${view.fyLabel} (Mn)`}</TableHead>
                  <TableHead className="text-right">Share</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {c.businesses.map((b) => (
                  <TableRow key={b.key} className="hover:bg-gray-50 dark:hover:bg-muted">
                    <TableCell className="border-b whitespace-normal">
                      <span className="flex items-center gap-2">
                        <span className={cn("size-2.5 shrink-0 rounded-[3px]", swatch.get(b.key))} aria-hidden />
                        <span className="min-w-0 break-words">{b.label}</span>
                      </span>
                    </TableCell>
                    <TableCell className={cn("border-b", RIGHT)}>{mnText(b.mn)}</TableCell>
                    <TableCell className={cn("border-b text-muted-foreground", RIGHT)}>{b.share}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
              <TableFooter className="bg-transparent">
                <TableRow className="hover:bg-transparent">
                  <TableCell className="font-semibold text-foreground">Total</TableCell>
                  <TableCell className={cn("font-semibold text-foreground", RIGHT)}>{mnText(c.totalMn)}</TableCell>
                  <TableCell className={cn("font-semibold text-foreground", RIGHT)}>{c.totalMn ? "100%" : "–"}</TableCell>
                </TableRow>
              </TableFooter>
            </table>
          </div>
        </div>
        {c.unspread && <p className="text-xs text-muted-foreground">{c.unspread}</p>}
      </CardContent>
    </Card>
  );
}

function AllSites({ view }: { view: OohView }) {
  const n = view.sites.length;
  const onMap = n - view.noPin.count;
  return (
    <Card data-testid="ooh-sites" className="min-w-0">
      <CardHeader>
        <CardTitle>All billboard sites</CardTitle>
        <CardDescription>{`${n} ${n === 1 ? "site" : "sites"} · ${onMap} on the map · click a location to see it on the map`}</CardDescription>
      </CardHeader>
      <CardContent>
        <SitesTable sites={view.sites} fyShort={view.fyShort} />
      </CardContent>
    </Card>
  );
}

/** The two FY-report cards, each labelled with the report's own FY (which can differ from the cost card's FY). */
function Spend({ view }: { view: OohView }) {
  const spend = view.spend;
  const fy = spend ? ` · ${spend.fyLabel}` : "";
  const message = !spend ? NO_REPORT : `No OOH spend for this business in ${spend.fyLabel} so far.`;
  const hasBars = !!spend && spend.bars.length > 0;
  const series: StackSeries[] = (spend?.series ?? []).map((s, i) => ({ key: s, label: s, className: s === OTHER ? GRAY : colour(i) }));
  return (
    <div className="grid gap-6 lg:grid-cols-5">
      <Card data-testid="ooh-spend-month" className="min-w-0 lg:col-span-3">
        <CardHeader>
          <CardTitle>{`Monthly OOH spend${fy}`}</CardTitle>
          <CardDescription>BDT Mn · top 3 brands, rest grouped · FY media spend report</CardDescription>
        </CardHeader>
        <CardContent>
          <StackedColumns title={`Monthly OOH spend${fy}`} testId="ooh-spend-chart" series={series} columns={hasBars ? spend.monthly : []}
            valueText={mnText} unit="BDT Mn" empty={message} />
        </CardContent>
      </Card>
      <div className="min-w-0 lg:col-span-2">
        {hasBars ? (
          <BarsChart prefix="ooh" title={`OOH spend by brand${fy}`} sub="FY to date, BDT Mn" valueText={mnText}
            items={spend.bars.map((b) => ({ name: b.name, value: b.value, note: `${spend.lastFyLabel}: ${mnText(b.py)} Mn` }))} />
        ) : (
          <Card data-testid="ooh-bars" className="h-full min-w-0">
            <CardHeader>
              <CardTitle>{`OOH spend by brand${fy}`}</CardTitle>
              <CardDescription>FY to date, BDT Mn</CardDescription>
            </CardHeader>
            <CardContent>
              <p className="py-10 text-center text-sm text-muted-foreground">{message}</p>
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}

// `admin` is taken for the page contract; this slice has no edit controls, so both see the same page.
export function OohBody({ view }: { view: OohView; admin: boolean }) {
  return (
    <div className="space-y-6">
      <Kpis view={view} />
      <OohSitesProvider sites={view.sites}>
        <div className="space-y-6">
          <OohMapCard view={view} />
          <CostByMonth view={view} />
          {view.sites.length > 0 && <AllSites view={view} />}
          <Spend view={view} />
        </div>
      </OohSitesProvider>
    </div>
  );
}
