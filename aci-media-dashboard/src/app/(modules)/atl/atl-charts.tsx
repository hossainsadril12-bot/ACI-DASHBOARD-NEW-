import { EmptyNote } from "@/components/data/empty-state";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { grpChartSub, grpEmptyText, grpText, pctText, rankingTitle, sovLineText, sovPlot, type AtlView } from "@/lib/pages/atl";
import { barScale } from "@/lib/pages/channel";
import { cn } from "@/lib/utils";

// The three 2.1 detail charts, in plain elements and one inline SVG (no chart library). Every figure comes from atlView.

type Detail = NonNullable<AtlView["detail"]>;

/** Values print above the columns only while they fit. */
const MAX_VALUES = 12;

/** Line colours: the focus in the accent, the three top spenders rose, amber and sky (as the media colours elsewhere). */
const LINE: Record<Detail["sovLines"][number]["tone"], { stroke: string; fill: string; swatch: string }> = {
  focus: { stroke: "stroke-primary", fill: "fill-primary", swatch: "bg-primary" },
  c1: { stroke: "stroke-rose-600", fill: "fill-rose-600", swatch: "bg-rose-600" },
  c2: { stroke: "stroke-amber-500", fill: "fill-amber-500", swatch: "bg-amber-500" },
  c3: { stroke: "stroke-sky-600", fill: "fill-sky-600", swatch: "bg-sky-600" },
};
/** Competitors in neutral gray-400 in both themes (a meaning colour; it reads on the dark card too). */
const BAR: Record<Detail["ranking"][number]["tone"], string> = { focus: "bg-foreground", aci: "bg-emerald-600", other: "bg-gray-400 dark:bg-gray-400" };

export function GrpChart({ detail }: { detail: Detail }) {
  const series = detail.grpSeries;
  const heights = barScale(series.map((p) => p.grp));
  const empty = series.every((p) => p.grp === 0);
  const values = series.length <= MAX_VALUES;
  return (
    <Card data-testid="atl-grp-chart" className="min-w-0">
      <CardHeader>
        <CardTitle>{`${detail.focus.label} · GRP by month`}</CardTitle>
        <CardDescription>{grpChartSub(detail)}</CardDescription>
      </CardHeader>
      {/* The columns stretch across a wide card and scroll inside it only when they cannot fit (a phone); the page
          never scrolls sideways. Right to left, so a scrolling chart opens on the newest month; its content reads left
          to right. Relative, so the columns' sr-only text (absolute) is placed and clipped inside this box rather than
          against the page. A focusable region, so a keyboard can scroll it. */}
      <CardContent tabIndex={0} role="region" aria-label="GRP by month" className="relative overflow-x-auto [direction:rtl]">
        {empty ? (
          <EmptyNote className="[direction:ltr]">{grpEmptyText(detail)}</EmptyNote>
        ) : (
          <div className="flex w-full min-w-max items-end gap-1 pt-6 [direction:ltr]">
            {series.map((p, i) => (
              <div key={p.label} data-testid="atl-grp-column" className="flex min-w-9 flex-1 flex-col items-center gap-2">
                <div className="relative h-[180px] w-full max-w-8" aria-hidden>
                  <div className="absolute inset-x-0 bottom-0 rounded-t-[3px] bg-primary" style={{ height: `${heights[i]}%` }}>
                    {values && (
                      <span data-testid="atl-grp-value" className="absolute bottom-full left-1/2 mb-1 -translate-x-1/2 text-xs font-semibold whitespace-nowrap text-foreground tabular-nums">
                        {grpText(p.grp)}
                      </span>
                    )}
                  </div>
                </div>
                <span className="text-xs whitespace-nowrap text-muted-foreground" aria-hidden>{p.label}</span>
                {/* The drawn column and its label are hidden from screen readers, which read this line instead. */}
                <span className="sr-only">{`${p.label}: GRP ${grpText(p.grp)}`}</span>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

export function SovChart({ detail }: { detail: Detail }) {
  if (!detail.grpSeries.length) return null;
  const plot = sovPlot(detail.sovLines);
  return (
    <Card data-testid="atl-sov-chart" className="min-w-0">
      <CardHeader>
        <CardTitle>Share of voice vs top spenders</CardTitle>
        <CardDescription>SOV = share of category NGRP · competitors ranked by total spend</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {/* The plot draws at its natural width, its text at full size; a long history scrolls inside the card on a
            phone, starting at the newest month (right to left; the plot itself reads left to right, at the left of a
            wide card). The page never scrolls sideways. A focusable region, so a keyboard can scroll it. */}
        <div tabIndex={0} role="region" aria-label="Share of voice by month" className="overflow-x-auto [direction:rtl]">
          <div className="w-max min-w-full [direction:ltr]">
            <svg viewBox={`0 0 ${plot.width} ${plot.height}`} width={plot.width} height={plot.height} className="block max-w-none overflow-visible" aria-hidden="true">
              {plot.ticks.map((t) => (
                <g key={t.label}>
                  <line x1={plot.left} x2={plot.right} y1={t.y} y2={t.y} className="stroke-border" strokeWidth={1} />
                  <text data-tick="" x={plot.left - 6} y={t.y} dy="0.32em" textAnchor="end" className="fill-muted-foreground text-xs tabular-nums">{t.label}</text>
                </g>
              ))}
              {plot.labels.map((l) => (
                <text key={l.label} data-month="" x={l.x} y={plot.bottom + 18} textAnchor="middle" className="fill-muted-foreground text-xs">{l.label}</text>
              ))}
              {/* Keyed by position and name: two spellings in his file can show as one official name. */}
              {plot.lines.map((l, i) => (
                <g key={`${i}-${l.name}`}>
                  <polyline data-line={l.name} className={cn("fill-none", LINE[l.tone].stroke)} points={l.points} strokeWidth={l.tone === "focus" ? 2.5 : 1.75} strokeLinejoin="round" strokeLinecap="round" />
                  {l.dots.map((d) => (
                    <circle key={d.title} cx={d.x} cy={d.y} r={3.5} className={cn(LINE[l.tone].fill, "stroke-card")} strokeWidth={1.5}>
                      <title>{d.title}</title>
                    </circle>
                  ))}
                </g>
              ))}
            </svg>
          </div>
        </div>
        <ul data-testid="atl-sov-legend" className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-gray-600 dark:text-muted-foreground">
          {detail.sovLines.map((l, i) => (
            <li key={`${i}-${l.name}`} className="flex items-center gap-1.5">
              <span className={cn("h-1 w-4 rounded-full", LINE[l.tone].swatch)} aria-hidden />
              <span>{l.name}</span>
            </li>
          ))}
        </ul>
        {/* The drawn lines are hidden from screen readers, which read each line's values here. */}
        <ul className="sr-only">
          {detail.sovLines.map((l, i) => <li key={`${i}-${l.name}`}>{sovLineText(l)}</li>)}
        </ul>
      </CardContent>
    </Card>
  );
}

export function SovRanking({ detail }: { detail: Detail }) {
  if (!detail.ranking.length) return null;
  const widths = barScale(detail.ranking.map((r) => r.sov));
  return (
    <Card data-testid="atl-ranking" className="min-w-0">
      <CardHeader>
        <CardTitle>{`SOV ranking · ${detail.monthLabel}`}</CardTitle>
        <CardDescription>{detail.hiddenOnAir ? "Share of voice, brands on air (hidden ones not shown)" : "Share of voice, all brands on air"}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {/* A focusable region, so a keyboard can scroll a long list; the list inside keeps its list role. */}
        <div tabIndex={0} role="region" aria-label="SOV ranking" className="max-h-[360px] overflow-y-auto pr-1">
          <ul className="space-y-3">
            {detail.ranking.map((r, i) => (
              <li data-testid="atl-ranking-bar" title={rankingTitle(r)} key={`${i}-${r.name}`} className="text-sm">
                <div className="flex items-center justify-between gap-2" aria-hidden>
                  <span className={cn("min-w-0 break-words", r.tone === "focus" ? "font-semibold text-foreground" : "text-gray-700 dark:text-foreground")}>{r.name}</span>
                  <span className="shrink-0 font-medium text-foreground tabular-nums">{pctText(r.sov)}</span>
                </div>
                <div className="mt-1.5 h-2 rounded-full bg-muted" aria-hidden>
                  <div className={cn("h-2 rounded-full", BAR[r.tone])} style={{ width: `${widths[i]}%` }} />
                </div>
                <span className="sr-only">{`${r.name}: SOV ${pctText(r.sov)}, ${rankingTitle(r)}`}</span>
              </li>
            ))}
          </ul>
        </div>
        <ul data-testid="atl-ranking-legend" className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-gray-600 dark:text-muted-foreground">
          {[[BAR.focus, detail.focus.label], [BAR.aci, "Other ACI brands"], [BAR.other, "Competitors"]].map(([c, label]) => (
            <li key={label} className="flex items-center gap-1.5">
              <span className={cn("size-3 rounded-[3px]", c)} aria-hidden />
              <span>{label}</span>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}
