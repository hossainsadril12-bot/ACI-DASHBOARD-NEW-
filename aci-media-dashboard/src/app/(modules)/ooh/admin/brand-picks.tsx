"use client";

import { useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { MAX_NAME_CHARS } from "@/lib/names-normal";
import type { NewBrand } from "@/server/ooh-sites";
import type { AdminBusiness } from "./admin-context";

// The shared "Not on your list" list (master sheet, paste, the site form): brands the Brands list doesn't know. They never
// block a save. Add it gives a business select; each picked business adds that brand to the list with the save.

const SELECT = "h-8 w-full min-w-0 rounded-lg border border-gray-300 bg-card px-2 text-sm disabled:opacity-50 sm:w-56 dark:border-input dark:bg-input/30";

export function BrandPicks({ names, businesses, picks, onChange, disabled }: {
  names: string[]; businesses: AdminBusiness[]; picks: NewBrand[]; onChange(p: NewBrand[]): void; disabled: boolean;
}) {
  const [adding, setAdding] = useState<string[]>([]);
  if (!names.length) return null;
  const pickOf = (n: string) => picks.find((p) => p.name === n)?.businessSlug ?? "";
  const set = (name: string, businessSlug: string) =>
    onChange([...picks.filter((p) => p.name !== name), ...(businessSlug ? [{ name, businessSlug }] : [])]);
  const stop = (name: string) => {
    setAdding((a) => a.filter((n) => n !== name));
    set(name, "");
  };
  return (
    <section className="space-y-2" aria-label="Brands not on your list">
      <div className="space-y-0.5">
        <h3 className="text-sm font-medium text-foreground">Not on your list</h3>
        <p className="text-xs text-muted-foreground">
          These brands aren&apos;t on the Brands list. You can save without them; a site with none of its brands on the list counts under No business.
        </p>
        {businesses.length === 0 && (
          <p className="text-xs text-muted-foreground">
            No businesses yet. Add one on <Link href="/businesses" className="text-primary underline underline-offset-2">Businesses &amp; Brands</Link> to use Add it.
          </p>
        )}
      </div>
      <ul className="divide-y divide-border overflow-hidden rounded-lg border border-border">
        {names.map((n) => {
          const open = adding.includes(n) || pickOf(n) !== "";
          return (
            <li key={n} className="flex flex-wrap items-center gap-x-3 gap-y-2 bg-card px-3 py-2">
              <span className="min-w-0 flex-1 break-words text-sm text-foreground">{n}</span>
              {n.length > MAX_NAME_CHARS ? (
                // The save still goes through; the brand just can't go on the list under this name.
                <span className="text-xs text-muted-foreground">{`Too long for the Brands list (${MAX_NAME_CHARS} characters at most).`}</span>
              ) : open ? (
                <span className="flex w-full items-center gap-2 sm:w-auto">
                  <select aria-label={`Business for ${n}`} className={SELECT} value={pickOf(n)} disabled={disabled}
                    onChange={(e) => set(n, e.target.value)}>
                    <option value="">Pick the business…</option>
                    {businesses.map((b) => <option key={b.slug} value={b.slug}>{b.name}</option>)}
                  </select>
                  <Button type="button" size="xs" variant="ghost" disabled={disabled} onClick={() => stop(n)}>Cancel</Button>
                </span>
              ) : (
                <Button type="button" size="xs" variant="outline" disabled={disabled || businesses.length === 0}
                  onClick={() => setAdding((a) => [...a, n])} aria-label={`Add it: ${n} to the Brands list`}>Add it</Button>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** The picks for names still in the list: a pick for a brand no longer pasted or typed is dropped before saving. */
export const picksFor = (picks: NewBrand[], names: string[]): NewBrand[] => picks.filter((p) => names.includes(p.name));
