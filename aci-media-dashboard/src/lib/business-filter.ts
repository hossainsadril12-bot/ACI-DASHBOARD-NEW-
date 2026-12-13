// The shared Business filter (spec: Business filter). A view control: it never changes saved data.
export const BUSINESS_COOKIE = "aci-business";
export const BUTTONS_MAX = 4; // more than this and buttons get crowded (Hick's law): use a dropdown

export type BusinessFilterView = {
  mode: "none" | "buttons" | "dropdown";
  /** Visible businesses in catalog order. "All businesses" is not in this list. */
  options: { slug: string; name: string }[];
  /** "" = All businesses, else a slug from options. */
  value: string;
};

/** The cookie is only a preference: a slug that is unknown, hidden or not the person's means All businesses.
 *  `allowed`: the businesses of a person limited to some (null = all). With only one of theirs the filter is hidden
 *  and that one is chosen. */
export function businessFilterView(
  businesses: { slug: string; name: string; hidden: boolean }[],
  saved: string | undefined,
  allowed: readonly string[] | null = null,
): BusinessFilterView {
  const options = businesses.filter((b) => !b.hidden && (allowed === null || allowed.includes(b.slug))).map(({ slug, name }) => ({ slug, name }));
  if (allowed !== null && options.length === 1) return { mode: "none", options, value: options[0].slug };
  const mode = options.length === 0 ? "none" : options.length <= BUTTONS_MAX ? "buttons" : "dropdown";
  const value = saved && options.some((o) => o.slug === saved) ? saved : "";
  return { mode, options, value };
}
