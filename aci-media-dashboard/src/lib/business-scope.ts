// Which businesses' rows a page or a download shows: one business, a set of businesses (a person limited to some),
// or all (null). A row whose business is unknown shows only under "all".
export type BusinessScope = { slug: string; name: string } | { slugs: readonly string[]; name: string } | null;

export function inScope(scope: BusinessScope, slug: string | null | undefined): boolean {
  if (scope === null) return true;
  if ("slug" in scope) return slug === scope.slug;
  return !!slug && scope.slugs.includes(slug);
}

/** The name shown for a set scope. */
export const YOUR_BUSINESSES = "Your businesses";
