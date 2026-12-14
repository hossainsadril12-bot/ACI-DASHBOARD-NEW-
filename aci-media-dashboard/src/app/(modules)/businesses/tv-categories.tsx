"use client";

import { Fragment, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import type { CatalogCompetitor } from "@/store/catalog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { CompetitorMenu } from "./competitor-controls";
import { HiddenTag } from "./fields";

/**
 * One TV (ATL) category of the business: its competitors that are not skipped, and its skipped (deleted) ones, which
 * only the rename dialog reads (a deleted name must be restored first). `actions`: the admin's Change and Hide.
 */
export type TvCategory = {
  slug: string;
  name: string;
  hidden: boolean;
  ownBrands: string[];
  competitors: CatalogCompetitor[];
  skipped: CatalogCompetitor[];
  actions?: ReactNode;
};

/** How many competitors an open category shows before "Show N more". */
const FIRST = 5;

/**
 * The open category's row of competitors, under its category row. `data-total-row` keeps it out of the table search's
 * counts and its toolbar rule (the search hides it while a query is typed); followParent then gives it its category
 * row's hidden state, so it hides and shows with its category and never on its own. `data-no-glide`: no hover glide.
 */
export const PANEL_ROW_PROPS = { "data-total-row": "", "data-no-glide": "" } as const;

/** The panel row takes its category row's hidden state. Writes only on a change, so its own observer settles. */
export function followParent(panel: { hidden: boolean }, parent: { hidden: boolean } | null): void {
  const hide = parent?.hidden ?? false;
  if (panel.hidden !== hide) panel.hidden = hide;
}

/** Ref callback for the panel row: follows its category row (the row before it) whenever either one's `hidden` changes. */
function followCategoryRow(panel: HTMLTableRowElement | null) {
  const parent = panel?.previousElementSibling;
  if (!panel || !(parent instanceof HTMLTableRowElement)) return;
  const sync = () => followParent(panel, parent);
  sync();
  const observer = new MutationObserver(sync);
  observer.observe(parent, { attributes: true, attributeFilter: ["hidden"] });
  observer.observe(panel, { attributes: true, attributeFilter: ["hidden"] });
  return () => observer.disconnect();
}

/** The TV categories of one business. Each row opens to its competitors, under the row. */
export function TvCategories({ businessSlug, admin, categories }: { businessSlug: string; admin: boolean; categories: TvCategory[] }) {
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const baseId = useId();
  // Each category's open/close button: where focus goes when a competitor row is deleted or merged away.
  const buttons = useRef(new Map<string, HTMLButtonElement>());
  const columns = admin ? 4 : 3;
  const toggle = (slug: string) =>
    setOpen((prev) => {
      const next = new Set(prev);
      if (!next.delete(slug)) next.add(slug);
      return next;
    });

  return (
    <div className="overflow-x-auto">
      {/* Phone cards: our brands, the competitor count and the admin's actions under the category. */}
      <Table data-testid="atl-table" searchLabel="Search TV categories" phone={{ keys: admin ? [1, 2, 3] : [1, 2] }}>
        <TableHeader>
          <TableRow>
            <TableHead>Category</TableHead>
            <TableHead>Our brands</TableHead>
            <TableHead>Competitors</TableHead>
            {admin && <TableHead><span className="sr-only">Actions</span></TableHead>}
          </TableRow>
        </TableHeader>
        <TableBody>
          {categories.map((a, i) => {
            const isOpen = open.has(a.slug);
            const panelId = `${baseId}-${i}`;
            return (
              <Fragment key={a.slug}>
                <TableRow className={a.hidden ? "text-muted-foreground" : undefined}>
                  <TableCell className="min-w-40">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        ref={(el) => {
                          if (el) buttons.current.set(a.slug, el);
                          else buttons.current.delete(a.slug);
                        }}
                        aria-expanded={isOpen}
                        aria-controls={isOpen ? panelId : undefined}
                        onClick={() => toggle(a.slug)}
                        className="-ml-1 inline-flex items-center gap-1 rounded-md px-1 text-left font-medium text-foreground outline-none hover:text-primary focus-visible:ring-2 focus-visible:ring-ring/50 max-sm:min-h-11"
                      >
                        <ChevronRight aria-hidden className={cn("size-4 shrink-0 text-muted-foreground transition-transform motion-reduce:transition-none", isOpen && "rotate-90")} />
                        {a.name}
                      </button>
                      {a.hidden && <HiddenTag />}
                    </div>
                  </TableCell>
                  <TableCell className="min-w-40 whitespace-normal">{a.ownBrands.join(", ")}</TableCell>
                  <TableCell>{a.competitors.length}</TableCell>
                  {admin && <TableCell>{a.actions}</TableCell>}
                </TableRow>
                {isOpen && (
                  <TableRow ref={followCategoryRow} {...PANEL_ROW_PROPS} className="hover:bg-transparent">
                    <TableCell id={panelId} colSpan={columns} className="bg-muted/40 whitespace-normal">
                      <CompetitorList
                        businessSlug={businessSlug}
                        admin={admin}
                        category={a}
                        home={() => buttons.current.get(a.slug) ?? null}
                      />
                    </TableCell>
                  </TableRow>
                )}
              </Fragment>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
}

/** The id of the first competitor "Show N more" brings in (where focus goes), or null when it brings in none. */
export function firstNewlyShown(competitors: readonly { id: number }[], shownBefore: number): number | null {
  return competitors[shownBefore]?.id ?? null;
}

/**
 * An open category: our brand first, then its competitors, the first 5 and then "Show N more". `home`: the category's
 * button, which takes focus when a competitor row is deleted or merged away.
 */
export function CompetitorList({
  businessSlug, admin, category, home = () => null,
}: { businessSlug: string; admin: boolean; category: TvCategory; home?: () => HTMLElement | null }) {
  const [all, setAll] = useState(false);
  // The polite live region's line after a Hide or Show from a menu.
  const [said, setSaid] = useState("");
  const { competitors, skipped } = category;
  const shown = all ? competitors : competitors.slice(0, FIRST);
  const more = competitors.length - shown.length;
  // Show N more removes itself: focus moves to the first competitor it brought in (focusable from then on, by script only).
  const [firstNew, setFirstNew] = useState<number | null>(null);
  const focusPending = useRef(false);
  const firstNewRef = useRef<HTMLLIElement>(null);
  useEffect(() => {
    if (!focusPending.current) return;
    focusPending.current = false;
    firstNewRef.current?.focus();
  }, [firstNew]);
  const showMore = () => {
    focusPending.current = true;
    setFirstNew(firstNewlyShown(competitors, shown.length));
    setAll(true);
  };
  const siblings = [...competitors, ...skipped];

  return (
    <div className="grid justify-items-start gap-2">
      <ul className="w-full divide-y divide-border rounded-lg border border-border bg-card">
        <li className="flex flex-wrap items-center gap-2 px-3 py-2.5">
          <span className="font-medium text-foreground">{category.ownBrands.join(", ")}</span>
          <Badge variant="success">{category.ownBrands.length > 1 ? "Our brands" : "Our brand"}</Badge>
        </li>
        {competitors.length === 0 && <li className="px-3 py-2.5 text-muted-foreground">No competitors yet.</li>}
        {shown.map((c) => (
          <li
            key={c.id}
            ref={c.id === firstNew ? firstNewRef : undefined}
            tabIndex={c.id === firstNew ? -1 : undefined}
            className={cn("flex items-center gap-3 px-3 py-2 outline-none focus-visible:ring-2 focus-visible:ring-ring/50", c.hidden && "text-muted-foreground")}
          >
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <span className="font-medium text-foreground">{c.name}</span>
                {c.hidden && <HiddenTag />}
              </div>
              {c.names.length > 1 && <p className="text-xs text-muted-foreground">{`Also matches: ${c.names.slice(1).join(", ")}`}</p>}
            </div>
            {admin && (
              <CompetitorMenu
                competitor={c}
                siblings={siblings}
                atlSlug={category.slug}
                businessSlug={businessSlug}
                home={home}
                announce={setSaid}
              />
            )}
          </li>
        ))}
      </ul>
      {more > 0 && (
        <Button type="button" variant="link" size="sm" className="px-0" onClick={showMore}>{`Show ${more} more`}</Button>
      )}
      <p aria-live="polite" className="sr-only">{said}</p>
    </div>
  );
}
