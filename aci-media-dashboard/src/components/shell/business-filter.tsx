import { cache } from "react";
import { cookies } from "next/headers";
import { connection } from "next/server";
import { businessScopeFor, getPerson } from "@/auth/access";
import { getCatalog } from "@/store/catalog";
import { getStore } from "@/store/client";
import { BUSINESS_COOKIE, businessFilterView } from "@/lib/business-filter";
import type { BusinessScope } from "@/lib/business-scope";
import { BusinessFilterControl } from "./business-filter-control";

/** The cookie is a view preference, never a permission: it is checked against the visible catalog, and the person's
 *  own businesses, every time. */
const view = cache(async () => {
  await connection();
  const [saved, catalog, person] = await Promise.all([
    cookies().then((jar) => jar.get(BUSINESS_COOKIE)?.value),
    getStore().then(getCatalog),
    getPerson(),
  ]);
  const allowed = person.kind === "staff" ? person.businesses : null;
  return businessFilterView(catalog.businesses, saved, allowed);
});

/** The business the person chose (only one of theirs), or null for All businesses. Pages use getBusinessScope. */
export async function getBusinessChoice(): Promise<{ slug: string; name: string } | null> {
  const v = await view();
  return v.options.find((o) => o.slug === v.value) ?? null;
}

/** What a page shows: the chosen business, else all of the person's own (all businesses when they are not limited). */
export async function getBusinessScope(): Promise<BusinessScope> {
  const [person, choice] = await Promise.all([getPerson(), getBusinessChoice()]);
  return businessScopeFor(person, choice);
}

/** The shared Business filter for the page header. Render it inside <Suspense>: it reads cookies. `label` shows
 *  "Business" above it, for a header bar whose other fields carry labels (Digital, Billing). Hidden when there is
 *  nothing to choose (no business, or a person with only one). */
export async function BusinessFilter({ label = false }: { label?: boolean } = {}) {
  const v = await view();
  return v.mode === "none" ? null : <BusinessFilterControl view={v} label={label} />;
}
