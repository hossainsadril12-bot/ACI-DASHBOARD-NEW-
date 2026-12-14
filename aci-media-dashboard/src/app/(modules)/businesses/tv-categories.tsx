"use client";

import { Fragment, useId, useState, type ReactNode } from "react";
import { ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import type { CatalogCompetitor } from "@/store/catalog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { CompetitorMenu } from "./competitor-controls";
import { HiddenTag } from "./fields";

/** One TV (ATL) category of the business, with its competitors that are not skipped. `actions`: the admin's Change and Hide. */
export type TvCategory = {
  slug: string;
  name: string;
  hidden: boolean;
  ownBrands: string[];
  competitors: CatalogCompetitor[];
  actions?: ReactNode;
};

/** How many competitors an open category shows before "Show N more". */
const FIRST = 5;

/** The TV categories of one business. Each row opens to its competitors, under the row. */
export function TvCategories({ businessSlug, admin, categories }: { businessSlug: string; admin: boolean; categories: TvCategory[] }) {
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const baseId = useId();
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
                  <TableRow data-no-glide="" className="hover:bg-transparent">
                    <TableCell id={panelId} colSpan={columns} className="bg-muted/40 whitespace-normal">
                      <CompetitorList businessSlug={businessSlug} admin={admin} category={a} />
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

/** An open category: our brand first, then its competitors, the first 5 and then "Show N more". */
export function CompetitorList({ businessSlug, admin, category }: { businessSlug: string; admin: boolean; category: TvCategory }) {
  const [all, setAll] = useState(false);
  const { competitors } = category;
  const shown = all ? competitors : competitors.slice(0, FIRST);
  const more = competitors.length - shown.length;

  return (
    <div className="grid justify-items-start gap-2">
      <ul className="w-full divide-y divide-border rounded-lg border border-border bg-card">
        <li className="flex flex-wrap items-center gap-2 px-3 py-2.5">
          <span className="font-medium text-foreground">{category.ownBrands.join(", ")}</span>
          <Badge variant="success">{category.ownBrands.length > 1 ? "Our brands" : "Our brand"}</Badge>
        </li>
        {competitors.length === 0 && <li className="px-3 py-2.5 text-muted-foreground">No competitors yet.</li>}
        {shown.map((c) => (
          <li key={c.id} className={cn("flex items-center gap-3 px-3 py-2", c.hidden && "text-muted-foreground")}>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <span className="font-medium text-foreground">{c.name}</span>
                {c.hidden && <HiddenTag />}
              </div>
              {c.names.length > 1 && <p className="text-xs text-muted-foreground">{`Also matches: ${c.names.slice(1).join(", ")}`}</p>}
            </div>
            {admin && <CompetitorMenu competitor={c} siblings={competitors} atlSlug={category.slug} businessSlug={businessSlug} />}
          </li>
        ))}
      </ul>
      {more > 0 && (
        <Button type="button" variant="link" size="sm" className="px-0" onClick={() => setAll(true)}>{`Show ${more} more`}</Button>
      )}
    </div>
  );
}
