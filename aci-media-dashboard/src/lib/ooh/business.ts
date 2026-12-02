import type { Catalog } from "@/store/catalog";

// A site's business: the business of the first brand in its brand text that the Brands list knows (same-as names too).
// Nothing is guessed: no known brand means no business.

export function brandParts(brandText: string): string[] {
  return brandText.split(/[/\r\n]+/).map((s) => s.replace(/\s+/g, " ").trim()).filter(Boolean);
}

export function siteBusiness(brandText: string, catalog: Pick<Catalog, "brandOf" | "businesses">): { slug: string; name: string } | null {
  for (const part of brandParts(brandText)) {
    const brand = catalog.brandOf(part);
    if (!brand) continue;
    const biz = catalog.businesses.find((b) => b.slug === brand.businessSlug);
    if (biz) return { slug: biz.slug, name: biz.name };
  }
  return null;
}
