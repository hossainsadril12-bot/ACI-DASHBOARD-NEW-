/** Per business slug, the brand ids a person may see. A business missing here has all its brands. */
export type BrandLimit = Readonly<Record<string, readonly number[]>>;

// Which businesses' rows a page or a download shows: one business, a set of businesses (a person limited to some),
// or all (null). A row whose business is unknown shows only under "all". `brands`: a person's brand limit, carried by
// the one-business scope and the set scope alike (never by null: a brand limit needs a business limit).
export type BusinessScope =
  | { slug: string; name: string; brands?: BrandLimit }
  | { slugs: readonly string[]; name: string; brands?: BrandLimit }
  | null;

/** Business only: for whole datasets and lists (an ATL category, a Digital file, a list of businesses). A row that
 *  carries a brand uses rowInScope. brand-scope-guard.test.ts lists every file allowed to import this. */
export function inScope(scope: BusinessScope, slug: string | null | undefined): boolean {
  if (scope === null) return true;
  if ("slug" in scope) return slug === scope.slug;
  return !!slug && scope.slugs.includes(slug);
}

/** The brand ids a business is limited to under this scope; null when it has all its brands. */
function brandLimitOf(scope: BusinessScope, businessSlug: string | null | undefined): readonly number[] | null {
  if (scope === null || !scope.brands || !businessSlug || !Object.hasOwn(scope.brands, businessSlug)) return null;
  return scope.brands[businessSlug];
}

/** True when this business has a brand list under the scope. */
export function hasBrandLimit(scope: BusinessScope, businessSlug: string | null | undefined): boolean {
  return brandLimitOf(scope, businessSlug) !== null;
}

/** True when the business has no brand list under the scope, or the brand is on it. An unknown brand (no id) under a
 *  list is hidden. */
export function brandInScope(scope: BusinessScope, businessSlug: string | null | undefined, brandId: number | null | undefined): boolean {
  const ids = brandLimitOf(scope, businessSlug);
  return ids === null || (typeof brandId === "number" && ids.includes(brandId));
}

/** A row with a business and a brand: its business is in the scope and, where that business has a brand list, its
 *  brand is on it. Every builder filters its brand rows with this. */
export function rowInScope(scope: BusinessScope, businessSlug: string | null | undefined, brandId: number | null | undefined): boolean {
  return inScope(scope, businessSlug) && brandInScope(scope, businessSlug, brandId);
}

/** The one business a dataset belongs to: a Digital file's business, or an ATL category's business from the list.
 *  Null for the files that cover many businesses or none (FY, channel, billing, calendar, OOH bills) and for a
 *  category not on the list; such a dataset shows only under "all". */
export function datasetBusiness(datasetKey: string, atl: readonly { slug: string; businessSlug: string }[]): string | null {
  if (datasetKey.startsWith("digital:")) return datasetKey.slice("digital:".length) || null;
  if (datasetKey.startsWith("atl:")) return atl.find((a) => a.slug === datasetKey.slice("atl:".length))?.businessSlug ?? null;
  return null;
}

/** The name shown for a set scope: a label ("Business: Your businesses"), never mid-sentence (use scopeText). */
export const YOUR_BUSINESSES = "Your businesses";

/** True when the scope is exactly one business (not a set, not all). */
export function isOneBusiness(scope: BusinessScope): scope is Extract<NonNullable<BusinessScope>, { slug: string }> {
  return scope !== null && "slug" in scope;
}

/** The scope as it reads mid-sentence: "all businesses", the one business's name, or "your businesses". */
export function scopeText(scope: BusinessScope): string {
  if (scope === null) return "all businesses";
  return isOneBusiness(scope) ? scope.name : "your businesses";
}
