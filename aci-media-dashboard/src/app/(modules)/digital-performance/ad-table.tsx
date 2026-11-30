import Link from "next/link";
import { SegmentedLinks } from "@/components/data/segmented";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { digitalHref, showToggle, tabLabel, tableEmptyText, tableSub, TOTAL_NOTE, type Cell, type DigitalView } from "@/lib/pages/digital";
import { cn } from "@/lib/utils";

// The 2.2 ads table: his sheet's own headings, one platform at a time. Only maps the view to markup.

const ANCHOR = "dg-ads";
/** Brand stays put while the columns scroll sideways. */
const brandCol = "sticky left-0 min-w-36 max-w-56 whitespace-normal shadow-[inset_-1px_0_0_var(--color-border)]";
/** From Reach (Impressions on YouTube) on, every column holds figures. */
const FIRST_FIGURE = 5;

/** His text as React text; a link only when the builder vouched for it (http or https). */
function LinkCell({ c }: { c: Cell }) {
  return c.href ? (
    <a href={c.href} target="_blank" rel="noopener noreferrer" title={c.title} className="inline-flex min-h-10 items-center text-primary underline-offset-2 hover:underline">{c.text}</a>
  ) : (
    <span title={c.title}>{c.text}</span>
  );
}

export function AdTable({ view }: { view: DigitalView }) {
  const t = view.tables.find((x) => x.platform === view.tab)!;
  const { params } = view;
  const toggle = showToggle(t, params.all);
  const link = t.columns.indexOf("Content Link");
  return (
    <Card id={ANCHOR} className="min-w-0 scroll-mt-20">
      <CardHeader>
        <CardTitle>{t.title}</CardTitle>
        <CardDescription>{tableSub(t)}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {params.platform === "all" && (
          // 40px touch targets; the tabs scroll on their own on a phone.
          <div className="max-w-full overflow-x-auto [&_a]:h-10">
            <SegmentedLinks
              label="Ads table"
              value={t.platform}
              items={view.tables.map((x) => ({ key: x.platform, label: tabLabel(x), href: `${digitalHref({ ...params, tab: x.platform })}#${ANCHOR}` }))}
            />
          </div>
        )}
        {t.count === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">{tableEmptyText(t.platform)}</p>
        ) : (
          <>
            {/* The table scrolls inside its card both ways with its header kept on top; the page never scrolls
                sideways. A focusable region, so a keyboard can scroll it. */}
            <div tabIndex={0} role="region" aria-label={t.title} className="max-h-[640px] overflow-auto rounded-md">
              <table data-testid="dg-table" data-platform={t.platform} className="w-full caption-bottom border-separate border-spacing-0 text-sm">
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    {t.columns.map((h, i) => (
                      <TableHead key={h} className={cn("sticky top-0 z-20 bg-gray-50 dark:bg-muted", i === 0 && cn(brandCol, "z-30"), i >= FIRST_FIGURE && "text-right")}>{h}</TableHead>
                    ))}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {t.rows.map((r, k) => (
                    <TableRow key={k} data-testid="dg-row" className="group hover:bg-gray-50 dark:hover:bg-muted">
                      {r.cells.map((c, i) =>
                        i === 0 ? (
                          <TableCell key={i} className={cn(brandCol, "z-10 border-b bg-card group-hover:bg-gray-50 dark:group-hover:bg-muted")}>
                            <span className="font-semibold text-foreground">{c.text}</span>
                            {view.showBusiness && <span className="block text-xs text-muted-foreground">{r.business}</span>}
                          </TableCell>
                        ) : (
                          <TableCell key={i} className={cn("border-b", i >= FIRST_FIGURE && "text-right")}>
                            {i === link ? <LinkCell c={c} /> : c.text}
                          </TableCell>
                        ),
                      )}
                    </TableRow>
                  ))}
                  <TableRow data-testid="dg-total-row" className="bg-gray-200 font-semibold hover:bg-gray-200 dark:bg-muted dark:hover:bg-muted">
                    {t.totalCells.map((v, i) => (
                      <TableCell key={i} className={cn(i === 0 && cn(brandCol, "z-10 bg-gray-200 text-foreground dark:bg-muted"), i >= FIRST_FIGURE && "text-right")}>{v}</TableCell>
                    ))}
                  </TableRow>
                </TableBody>
              </table>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs text-muted-foreground">{TOTAL_NOTE}</p>
              {toggle && (
                <Link
                  href={`${digitalHref({ ...params, all: !params.all })}#${ANCHOR}`}
                  prefetch={false}
                  data-testid="dg-show-all"
                  className="inline-flex h-10 items-center rounded-lg border border-gray-300 bg-card px-4 text-sm font-medium text-foreground shadow-xs hover:bg-gray-50 dark:border-input dark:hover:bg-muted"
                >
                  {toggle}
                </Link>
              )}
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}
