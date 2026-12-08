import { SegmentedLinks } from "@/components/data/segmented";
import { CARD_GRID, StatCard, UnitValue } from "@/components/data/stat-card";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { PLATFORMS, type PlatformChoice } from "@/lib/pages/digital";
import { mnText } from "@/lib/pages/fy-spend";
import {
  INFLUENCER_NOTE, NO_POSTS, influencerCardText, influencerHref, influencerMonthText, postCells, type InfluencerView,
} from "@/lib/pages/influencer";
import { cn } from "@/lib/utils";
import { BarsChart, MonthlyChart } from "../digital-performance/digital-charts";

// The 2.4 body: five cards, two charts and the influencer posts. Only maps influencerView to markup.

/** The header's Platform choice, as links (shared with 2.2 through the address only). */
export function PlatformLinks({ platform }: { platform: PlatformChoice }) {
  return (
    // 40px touch targets; the links scroll on their own on a phone.
    <div className="max-w-full overflow-x-auto [&_a]:h-10">
      <SegmentedLinks
        label="Platform"
        value={platform}
        items={[{ key: "all", label: "All platforms", href: influencerHref("all") }, ...PLATFORMS.map((p) => ({ key: p, label: p, href: influencerHref(p) }))]}
      />
    </div>
  );
}

/** Card notes wrap instead of cutting off on a phone, where the cards are two to a row. */
const Wrap = ({ children }: { children: string }) => <span className="whitespace-normal">{children}</span>;

const HEADS = ["Brand", "Platform", "Month", "Content", "Spend (BDT Mn)", "Reach", "Views", "CPV", "CTR"];
const brandCol = "sticky left-0 min-w-36 max-w-56 whitespace-normal shadow-[inset_-1px_0_0_var(--color-border)]";
/** From Spend on, every column holds figures. */
const FIRST_FIGURE = 4;

function Posts({ posts }: { posts: InfluencerView["posts"] }) {
  return (
    <Card className="min-w-0">
      <CardHeader>
        <CardTitle>Influencer posts</CardTitle>
        <CardDescription>Sorted by spend</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {!posts.length ? (
          <p className="py-6 text-center text-sm text-muted-foreground">{NO_POSTS}</p>
        ) : (
          // The table scrolls inside its card both ways with its header kept on top; the page never scrolls sideways.
          // A focusable region, so a keyboard can scroll it.
          <div tabIndex={0} role="region" aria-label="Influencer posts" className="max-h-[640px] overflow-auto rounded-md">
            <table data-testid="inf-table" className="w-full caption-bottom border-separate border-spacing-0 text-sm">
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  {HEADS.map((h, i) => (
                    <TableHead key={h} className={cn("sticky top-0 z-20 bg-gray-50 dark:bg-muted", i === 0 && cn(brandCol, "z-30"), i >= FIRST_FIGURE && "text-right")}>{h}</TableHead>
                  ))}
                </TableRow>
              </TableHeader>
              <TableBody>
                {posts.map((p, k) => {
                  const c = postCells(p);
                  const figures = [c.spend, c.reach, c.views, c.cpv, c.ctr];
                  return (
                    <TableRow key={k} data-testid="inf-row" className="group hover:bg-gray-50 dark:hover:bg-muted">
                      <TableCell className={cn(brandCol, "z-10 border-b bg-card font-semibold text-foreground group-hover:bg-gray-50 dark:group-hover:bg-muted")}>{c.brand}</TableCell>
                      <TableCell className="border-b">{c.platform}</TableCell>
                      <TableCell className="border-b">{c.month}</TableCell>
                      <TableCell className="max-w-72 border-b whitespace-normal">
                        {/* A link only when the builder vouched for it (http or https); his text is React text. */}
                        {p.href ? (
                          <a href={p.href} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-10 items-center text-primary underline-offset-2 hover:underline">{c.content}</a>
                        ) : (
                          c.content
                        )}
                      </TableCell>
                      {figures.map((v, i) => <TableCell key={i} className="border-b text-right">{v}</TableCell>)}
                    </TableRow>
                  );
                })}
              </TableBody>
            </table>
          </div>
        )}
        <p className="text-xs text-muted-foreground">{INFLUENCER_NOTE}</p>
      </CardContent>
    </Card>
  );
}

export function InfluencerPage({ view }: { view: InfluencerView }) {
  return (
    <div className="space-y-6">
      <div data-card-grid="" className={cn("grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-5", CARD_GRID)}>
        {influencerCardText(view.cards).map((c) => (
          <StatCard key={c.id} label={c.label} testId={`inf-card-${c.id}`} tone={c.id === "spend" ? "accent" : "neutral"} value={c.unit ? <UnitValue value={c.value} unit={c.unit} /> : c.value} note={<Wrap>{c.sub}</Wrap>} />
        ))}
      </div>
      <MonthlyChart prefix="inf" sub="BDT Mn" monthly={view.monthly} totalText={mnText} columnText={influencerMonthText} />
      <BarsChart prefix="inf" title="Spend by brand" sub="BDT Mn" items={view.brands} valueText={mnText} />
      <Posts posts={view.posts} />
    </div>
  );
}
