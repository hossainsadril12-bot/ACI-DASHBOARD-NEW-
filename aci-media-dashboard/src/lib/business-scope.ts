// Which businesses' rows a page or a download shows: one business, a set of businesses (a person limited to some),
// or all (null). A row whose business is unknown shows only under "all".
export type BusinessScope = { slug: string; name: string } | { slugs: readonly string[]; name: string } | null;

export function inScope(scope: BusinessScope, slug: string | null | undefined): boolean {
  if (scope === null) return true;
  if ("slug" in scope) return slug === scope.slug;
  return !!slug && scope.slugs.includes(slug);
}

/** The name shown for a set scope: a label ("Business: Your businesses"), never mid-sentence (use scopeText). */
export const YOUR_BUSINESSES = "Your businesses";

/** True when the scope is exactly one business (not a set, not all). */
export function isOneBusiness(scope: BusinessScope): scope is { slug: string; name: string } {
  return scope !== null && "slug" in scope;
}

/** The scope as it reads mid-sentence: "all businesses", the one business's name, or "your businesses". */
export function scopeText(scope: BusinessScope): string {
  if (scope === null) return "all businesses";
  return isOneBusiness(scope) ? scope.name : "your businesses";
}
