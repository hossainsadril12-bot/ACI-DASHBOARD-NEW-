import type { Catalog } from "@/store/catalog";
import { normName } from "@/lib/names-normal";

// A site's business: the business of the first brand in its brand text that the Brands list knows (same-as names too).
// Nothing is guessed: no known brand means no business.

export function brandParts(brandText: string): string[] {
  return brandText.split(/[/\r\n]+/).map((s) => s.replace(/\s+/g, " ").trim()).filter(Boolean);
}

/** The brand that gives a site its business: the first brand in its text the Brands list knows (same-as names too) whose
 *  business exists. A person limited to some brands sees the site when this brand is theirs. */
export function siteBrand(brandText: string, catalog: Pick<Catalog, "brandOf" | "businesses">): { id: number; business: { slug: string; name: string } } | null {
  for (const part of brandParts(brandText)) {
    const brand = catalog.brandOf(part);
    if (!brand) continue;
    const biz = catalog.businesses.find((b) => b.slug === brand.businessSlug);
    if (biz) return { id: brand.id, business: { slug: biz.slug, name: biz.name } };
  }
  return null;
}

export function siteBusiness(brandText: string, catalog: Pick<Catalog, "brandOf" | "businesses">): { slug: string; name: string } | null {
  return siteBrand(brandText, catalog)?.business ?? null;
}

/** For the admin's form in the browser, which has no catalog: every name of every brand (normalised) with its business's
 *  name. A brand whose business is missing is left out, as siteBusiness skips it. */
export function brandBusinessPairs(catalog: {
  brands: Pick<Catalog["brands"][number], "businessSlug" | "names">[]; businesses: Pick<Catalog["businesses"][number], "slug" | "name">[];
}): [string, string][] {
  const bizName = new Map(catalog.businesses.map((b) => [b.slug, b.name]));
  return catalog.brands.flatMap((b) => {
    const name = bizName.get(b.businessSlug);
    return name === undefined ? [] : b.names.map((n): [string, string] => [normName(n), name]);
  });
}

/** siteBusiness's rule over brandBusinessPairs: the first brand in the text that has a business, else null. */
export function businessFromPairs(brandText: string, pairs: ReadonlyMap<string, string>): string | null {
  for (const part of brandParts(brandText)) {
    const name = pairs.get(normName(part));
    if (name !== undefined) return name;
  }
  return null;
}
