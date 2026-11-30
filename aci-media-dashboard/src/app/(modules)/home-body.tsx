import Link from "next/link";
import { NoDataYet } from "@/components/data/no-data-yet";
import { StatCard, StatGrid } from "@/components/data/stat-card";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { MEDIUM_BG, MEDIUM_EDGE } from "@/lib/channel-colors";
import { ZERO } from "@/lib/pages/atl";
import { barScale } from "@/lib/pages/channel";
import { mnText } from "@/lib/pages/fy-spend";
import type { HomeCard, HomeMedium, HomeSnapshot, HomeView } from "@/lib/pages/home";
import { cn } from "@/lib/utils";
import { BarsChart } from "./digital-performance/digital-charts";

// The 1 Home body: four cards, the monthly chart, the bars, the ATL and Digital snapshots and the brand table. Only maps
// homeView to markup; every figure and text comes from the builder. Names from his files are React text.

type Fy = NonNullable<HomeView["fy"]>;
type Month = Fy["monthly"][number];

/** The medium colours, and "Other" in gray-400 with a gray-500 edge (gray-400 alone is under 3:1 against white). */
const SEGMENT_BG: Record<HomeMedium, string> = { ...MEDIUM_BG, Other: "bg-gray-400" };
const SEGMENT_EDGE: Record<HomeMedium, string> = { ...MEDIUM_EDGE, Other: "ring-1 ring-inset ring-gray-500" };
const RIGHT = "border-b text-right tabular-nums";
const NO_MONTHS = "No months reported yet";

/** A card value: the figure, then its unit smaller and muted. From sm up they stay on one line, so card heights stay
 *  level; on a phone, two cards to a row, the figure is smaller and "BDT Mn" may go under a big figure ("1,215.00"),
 *  so no value is wider than its card. The text still reads "1,215.00 BDT Mn". */
function CardValue({ card }: { card: HomeCard }) {
  return (
    <span className="text-xl sm:whitespace-nowrap md:text-[28px]">
      {card.unit ? `${card.value} ` : card.value}
      {card.unit && <span className="text-sm font-medium whitespace-nowrap text-gray-500 md:text-base">{card.unit}</span>}
    </span>
  );
}

const valueOf = (m: Month, k: HomeMedium) => m.values[k as keyof Month["values"]] ?? 0;
/** One column read out: each medium with spend, then the total ("Jul'26: TV 1.00, Print 4.00, total 5.00 BDT Mn"). */
const columnText = (m: Month, media: HomeMedium[]) =>
  `${m.label}: ${[...media.flatMap((k) => (valueOf(m, k) > 0 ? [`${k} ${mnText(valueOf(m, k))}`] : [])), `total ${mnText(m.total)}`].join(", ")} BDT Mn`;

/** Stacked columns, one per reported month, a segment per medium bottom up, the total above and a legend. `wide`: no
 *  bars card beside it, so the chart takes the whole row. */
function MonthlyChart({ fy, wide }: { fy: Fy; wide: boolean }) {
  const title = "Monthly spend by media";
  const heights = barScale(fy.monthly.map((m) => m.total));
  return (
    <Card data-testid="home-chart-monthly" className={cn("min-w-0", wide ? "lg:col-span-5" : "lg:col-span-3")}>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        <CardDescription>BDT Mn, reported months</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {!fy.monthly.length ? (
          <p className="py-6 text-center text-sm text-gray-500">{NO_MONTHS}</p>
        ) : (
          // The columns scroll inside the card only when they cannot fit (a phone); the page never scrolls sideways.
          // Relative, so the sr-only text is placed inside this box. A focusable region, so a keyboard can scroll it.
          <div tabIndex={0} role="region" aria-label={title} className="relative overflow-x-auto">
            <div className="flex w-full min-w-max items-end gap-2 pt-6">
              {fy.monthly.map((m, i) => {
                const parts = fy.shownMedia.reduce((a, k) => a + Math.max(0, valueOf(m, k)), 0);
                return (
                  <div key={m.label} data-testid="home-column" className="flex min-w-14 flex-1 flex-col items-center gap-2">
                    <div className="relative h-[200px] w-full max-w-12" aria-hidden>
                      <div className="absolute inset-x-0 bottom-0 flex flex-col-reverse" style={{ height: `${heights[i]}%` }}>
                        <span data-testid="home-month-total" className="absolute bottom-full left-1/2 mb-1 -translate-x-1/2 text-xs font-semibold whitespace-nowrap text-gray-900 tabular-nums">
                          {mnText(m.total)}
                        </span>
                        {fy.shownMedia.map((k) =>
                          valueOf(m, k) > 0 ? (
                            <div key={k} data-medium={k} className={cn("w-full shrink-0 last-of-type:rounded-t-[3px]", SEGMENT_BG[k], SEGMENT_EDGE[k])} style={{ height: `${(valueOf(m, k) / parts) * 100}%` }} />
                          ) : null,
                        )}
                      </div>
                    </div>
                    <span className="text-xs whitespace-nowrap text-gray-500" aria-hidden>{m.label}</span>
                    {/* The drawn column and its label are hidden from screen readers, which read this line instead. */}
                    <span className="sr-only">{columnText(m, fy.shownMedia)}</span>
                  </div>
                );
              })}
            </div>
          </div>
        )}
        {fy.monthly.length > 0 && (
          <ul data-testid="home-legend" className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-gray-600">
            {fy.shownMedia.map((k) => (
              <li key={k} className="flex items-center gap-1.5">
                <span className={cn("size-3 rounded-[3px]", SEGMENT_BG[k], SEGMENT_EDGE[k])} aria-hidden />
                <span>{k}</span>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

/** A snapshot card: four figures or its message, and a link to the page it sums up. */
function Snapshot({ testId, snap, href, linkText }: { testId: string; snap: HomeSnapshot; href: string; linkText: string }) {
  return (
    <Card data-testid={testId} className="min-w-0">
      <CardHeader>
        <CardTitle>{snap.title}</CardTitle>
        {snap.sub && <CardDescription>{snap.sub}</CardDescription>}
      </CardHeader>
      <CardContent className="space-y-3">
        {snap.figures ? (
          <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            {snap.figures.map((f) => (
              <div key={f.label} data-testid="home-figure" className="min-w-0">
                <dt className="text-xs text-gray-500">{f.label}</dt>
                <dd className="mt-1 text-lg font-semibold text-gray-900 tabular-nums">{f.value}</dd>
                {f.sub && <dd className="text-xs text-gray-500">{f.sub}</dd>}
              </div>
            ))}
          </dl>
        ) : (
          <p className="py-2 text-sm text-gray-500">{snap.message}</p>
        )}
        <Link href={href} className="inline-flex min-h-10 items-center text-sm font-medium text-primary underline-offset-2 hover:underline">{linkText}</Link>
      </CardContent>
    </Card>
  );
}

const brandCol = "sticky left-0 min-w-36 max-w-56 whitespace-normal shadow-[inset_-1px_0_0_var(--color-gray-200)]";
const TABLE_TITLE = "Brand spend, FY to date";

function Brands({ fy, business }: { fy: Fy; business: string | null }) {
  const heads = ["Brand", "Business", ...fy.shownMedia, "FY to date", `FY ${fy.lastFyLabel} full year`, `% of FY ${fy.lastFyLabel}`];
  return (
    <Card data-testid="home-brands" className="min-w-0">
      <CardHeader>
        <CardTitle>{TABLE_TITLE}</CardTitle>
        <CardDescription>{`BDT Mn · % of FY ${fy.lastFyLabel} compares spend so far with the full last year`}</CardDescription>
      </CardHeader>
      <CardContent>
        {!fy.brands.length ? (
          <p className="py-6 text-center text-sm text-gray-500">{`No spend for ${business ?? "this selection"} in FY ${fy.fyLabel} yet.`}</p>
        ) : (
          // The table scrolls inside its card both ways with its header kept on top; the page never scrolls sideways.
          // A focusable region, so a keyboard can scroll it.
          <div tabIndex={0} role="region" aria-label={TABLE_TITLE} className="max-h-[640px] overflow-auto rounded-md">
            <table className="w-full caption-bottom border-separate border-spacing-0 text-sm">
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  {heads.map((h, i) => (
                    <TableHead key={h} className={cn("sticky top-0 z-20 bg-gray-50", i === 0 && cn(brandCol, "z-30"), i >= 2 && "text-right")}>{h}</TableHead>
                  ))}
                </TableRow>
              </TableHeader>
              <TableBody>
                {fy.brands.map((r) => (
                  <TableRow key={`${r.business}\u0000${r.brand}`} data-testid="home-brand-row" className="group hover:bg-gray-50">
                    <TableCell className={cn(brandCol, "z-10 border-b bg-white font-semibold text-gray-900 group-hover:bg-gray-50")}>{r.brand}</TableCell>
                    <TableCell className="border-b">{r.business}</TableCell>
                    {fy.shownMedia.map((m) => <TableCell key={m} className={RIGHT}>{r[m] ?? ZERO}</TableCell>)}
                    <TableCell className={cn(RIGHT, "font-semibold text-gray-900")}>{r.fytd}</TableCell>
                    <TableCell className={RIGHT}>{r.py}</TableCell>
                    <TableCell className={RIGHT}>
                      {r.isNew ? <span className="rounded-sm bg-blue-50 px-1.5 py-0.5 text-xs font-medium text-blue-700">new</span> : r.pct}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

export function HomeBody({ view, admin, business }: { view: HomeView; admin: boolean; business: string | null }) {
  const { fy } = view;
  // Without FY data, a snapshot shows only when its own data exists.
  const atl = fy || view.atl.hasData;
  const digital = fy || view.digital.hasData;
  const bars = fy ? fy.bars.items.length > 0 : false;
  return (
    <div className="space-y-6">
      {fy ? (
        <>
          <StatGrid>
            {fy.cards.map((c) => (
              <StatCard
                key={c.id}
                label={c.label}
                testId={`home-card-${c.id}`}
                tone={c.id === "spend" ? "accent" : "neutral"}
                value={<CardValue card={c} />}
                // Wraps instead of cutting off on a phone, where the cards are two to a row.
                note={<span className="whitespace-normal">{c.sub}</span>}
              />
            ))}
          </StatGrid>
          <div className="grid gap-6 lg:grid-cols-5">
            <MonthlyChart fy={fy} wide={!bars} />
            {/* No bars, no grid cell: an empty one would leave a gap beside the chart. */}
            {bars && (
              <div className="min-w-0 lg:col-span-2">
                <BarsChart prefix="home" title={fy.bars.title} sub={fy.bars.sub} items={fy.bars.items} valueText={mnText} />
              </div>
            )}
          </div>
        </>
      ) : (
        <NoDataYet fileName="CB Media Spent Report" card="fy" admin={admin} />
      )}
      {(atl || digital) && (
        <div className="grid gap-6 lg:grid-cols-2">
          {atl && <Snapshot testId="home-atl" snap={view.atl} href="/atl" linkText="Open ATL Media Performance" />}
          {digital && <Snapshot testId="home-digital" snap={view.digital} href="/digital-performance" linkText="Open Digital Media Performance" />}
        </div>
      )}
      {fy && <Brands fy={fy} business={business} />}
    </div>
  );
}
