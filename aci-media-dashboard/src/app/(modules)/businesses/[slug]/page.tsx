import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { connection } from "next/server";
import { ChevronLeft } from "lucide-react";
import { isAdmin } from "@/auth/admin";
import { PageHeader } from "@/components/shell/page-header";
import { EmptyState } from "@/components/data/empty-state";
import { PageSkeleton } from "@/components/data/page-skeleton";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { categoryCompetitors } from "@/lib/pages/atl-competitors";
import { getCatalog } from "@/store/catalog";
import { getStore } from "@/store/client";
import {
  createBrandAction, renameBrandAction, setAtlCategoryAction, setAtlHiddenAction, setBrandHiddenAction, setBusinessHiddenAction,
} from "../actions";
import { FormDialog, HideToggle } from "../catalog-controls";
import { RestoreButton } from "../competitor-controls";
import { HiddenTag, NameField } from "../fields";
import { TvCategories } from "../tv-categories";
import { FormSelect } from "@/components/ui/form-select";

export const metadata: Metadata = { title: "Businesses & Brands" };

const deletedOn = (d: Date) => d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Dhaka" });

type Params = Promise<{ slug: string }>;

export default function BusinessPage({ params }: { params: Params }) {
  return (
    <>
      <Link href="/businesses" className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground max-sm:min-h-11">
        <ChevronLeft className="size-4" aria-hidden />
        Businesses & Brands
      </Link>
      <Suspense fallback={<PageSkeleton label="Loading business" />}>
        <BusinessContent params={params} />
      </Suspense>
    </>
  );
}

async function BusinessContent({ params }: { params: Params }) {
  await connection();
  const { slug } = await params;
  const admin = await isAdmin(); // one cookie read; viewers get no buttons and no dialogs
  const catalog = await getCatalog(await getStore());
  const biz = catalog.businesses.find((b) => b.slug === slug);
  if (!biz) notFound();

  const brands = catalog.brands.filter((b) => b.businessSlug === slug);
  const atl = catalog.atl.filter((a) => a.businessSlug === slug);
  // Where an ATL category can move: the visible businesses, plus this one even when hidden
  // (the store refuses a move onto a hidden business, but staying put is fine).
  const targets = catalog.businesses.filter((b) => !b.hidden || b.slug === slug);
  const others = biz.names.slice(1);
  // Deleted (skipped) competitors of this business's TV categories only.
  const atlName = new Map(atl.map((a) => [a.slug, a.name]));
  const skipped = catalog.competitors.filter((c) => c.skippedAt && atlName.has(c.atlSlug));

  return (
    <>
      <PageHeader title={biz.name} subtitle={others.length ? `Also matches: ${others.join(", ")}` : undefined}>
        {biz.hidden && <HiddenTag />}
        {/* A hidden business takes no new brands (the store refuses them), so offer Show instead of Add brand. */}
        {admin && biz.hidden && (
          <div className="flex items-center gap-2">
            <p className="text-sm text-muted-foreground">This business is hidden. Show it to add brands.</p>
            <HideToggle action={setBusinessHiddenAction} fields={{ slug }} hidden name={biz.name} />
          </div>
        )}
        {admin && !biz.hidden && (
          <FormDialog trigger="Add brand" primary title="Add brand" submit="Add" action={createBrandAction} fields={{ businessSlug: slug }}>
            <NameField label="Brand name" />
          </FormDialog>
        )}
      </PageHeader>

      <div className="grid gap-6">
        <Card>
          <CardHeader><CardTitle>Brands</CardTitle></CardHeader>
          <CardContent>
            {brands.length === 0 ? (
              <EmptyState title="No brands yet." />
            ) : (
              <div className="overflow-x-auto">
                {/* Phone cards: also matches and the admin's actions under the brand. */}
                <Table data-testid="brands-table" searchLabel="Search brands" phone={{ keys: [1, 2] }}>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Brand</TableHead>
                      <TableHead>Also matches</TableHead>
                      {admin && <TableHead><span className="sr-only">Actions</span></TableHead>}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {brands.map((b) => (
                      <TableRow key={b.id} className={b.hidden ? "text-muted-foreground" : undefined}>
                        <TableCell className="min-w-40">
                          <div className="flex items-center gap-2">
                            <span className="font-medium text-foreground">{b.name}</span>
                            {b.hidden && <HiddenTag />}
                          </div>
                        </TableCell>
                        <TableCell className="min-w-40 whitespace-normal">{b.names.slice(1).join(", ")}</TableCell>
                        {admin && (
                          <TableCell>
                            <div className="flex items-start justify-end gap-2 max-sm:flex-wrap max-sm:justify-start">
                              <FormDialog
                                trigger="Rename"
                                triggerLabel={`Rename ${b.name}`}
                                title={`Rename ${b.name}`}
                                submit="Save"
                                action={renameBrandAction}
                                fields={{ id: String(b.id) }}
                              >
                                <NameField label="Brand name" defaultValue={b.name} />
                              </FormDialog>
                              <HideToggle action={setBrandHiddenAction} fields={{ id: String(b.id) }} hidden={b.hidden} name={b.name} />
                            </div>
                          </TableCell>
                        )}
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>TV categories</CardTitle></CardHeader>
          <CardContent>
            {atl.length === 0 ? (
              <EmptyState title="No TV categories yet." />
            ) : (
              <TvCategories
                businessSlug={slug}
                admin={admin}
                categories={atl.map((a) => ({
                  slug: a.slug,
                  name: a.name,
                  hidden: a.hidden,
                  ownBrands: a.ownBrands,
                  // A name since made one of our brands is ours, not a competitor, in the list and the count.
                  competitors: categoryCompetitors(catalog.competitors, a.slug, a.ownBrands),
                  // Only the admin's rename dialog reads these: it warns before a rename onto a deleted name (the store refuses it).
                  skipped: admin ? skipped.filter((c) => c.atlSlug === a.slug) : [],
                  actions: admin ? (
                    <div className="flex items-start justify-end gap-2 max-sm:flex-wrap max-sm:justify-start">
                      <FormDialog
                        trigger="Change"
                        triggerLabel={`Change ${a.name}`}
                        title={`Change ${a.name}`}
                        submit="Save"
                        action={setAtlCategoryAction}
                        fields={{ slug: a.slug }}
                      >
                        <label className="flex flex-col gap-1.5 font-medium">
                          Business
                          <FormSelect name="businessSlug" aria-label="Business" defaultValue={a.businessSlug} className="w-full font-normal"
                            options={targets.map((t) => ({ value: t.slug, label: t.name }))} />
                        </label>
                        <label className="flex flex-col gap-1.5 font-medium">
                          Our brands
                          <Textarea name="ownBrands" defaultValue={a.ownBrands.join("\n")} rows={4} required className="font-normal" />
                          <span className="text-xs font-normal text-muted-foreground">One name per line.</span>
                        </label>
                      </FormDialog>
                      <HideToggle action={setAtlHiddenAction} fields={{ slug: a.slug }} hidden={a.hidden} name={a.name} />
                    </div>
                  ) : undefined,
                }))}
              />
            )}
          </CardContent>
        </Card>

        {atl.length > 0 && (
          <Card>
            <CardHeader><CardTitle>{`Skipped names (${skipped.length})`}</CardTitle></CardHeader>
            <CardContent>
              {skipped.length === 0 ? (
                <EmptyState title="No skipped names." message="A deleted competitor shows here, with Restore." />
              ) : (
                <div className="overflow-x-auto">
                  {/* Phone cards: the TV category, the date and the admin's Restore under the name. */}
                  <Table data-testid="skipped-table" searchLabel="Search skipped names" phone={{ keys: admin ? [1, 2, 3] : [1, 2] }}>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Name</TableHead>
                        <TableHead>TV category</TableHead>
                        <TableHead>Deleted</TableHead>
                        {admin && <TableHead><span className="sr-only">Actions</span></TableHead>}
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {skipped.map((c) => (
                        <TableRow key={c.id}>
                          <TableCell className="min-w-40 font-medium text-foreground">{c.name}</TableCell>
                          <TableCell className="min-w-40 whitespace-normal">{atlName.get(c.atlSlug)}</TableCell>
                          <TableCell>{c.skippedAt && deletedOn(c.skippedAt)}</TableCell>
                          {admin && (
                            <TableCell className="text-right">
                              <RestoreButton competitor={c} atlSlug={c.atlSlug} businessSlug={slug} />
                            </TableCell>
                          )}
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}
            </CardContent>
          </Card>
        )}
      </div>
    </>
  );
}
