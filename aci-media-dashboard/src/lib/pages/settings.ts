import { z } from "zod";
import { digitalCardSlugs, type CardKey } from "@/lib/ingest/cards";
import { dayLabel } from "@/lib/month";
import { businessScopeFor, canEnterData, type Person } from "@/auth/access";
import { datasetBusiness, inScope, type BusinessScope } from "@/lib/business-scope";
import type { PrdPage } from "@/components/shell/nav-items";
import type { CatalogAtl, CatalogBusiness } from "@/store/catalog";
import type { ActiveVersion } from "@/store/datasets";

// Pure: 7.2 Data Sources rows, the 7.3 role text and the USD rate check.

export type DataSourceTag = "Uploaded" | "Manual edit" | "Empty";
export type DataSourceRow = {
  key: CardKey;
  name: string;
  feeds: string;
  nowShowing: string;
  /** The file (or label) named in nowShowing, so the page can let only it break anywhere; null when none is named. */
  file: string | null;
  tag: DataSourceTag;
  /** ATL and Digital only: "3 categories loaded", "2 businesses loaded"; null when nothing is loaded. */
  loaded: string | null;
  /** The upload card on 6.1; the page links it for whoever may enter data (the admin, an editor). */
  href: string;
};

/** The spec order. */
const ROWS: readonly { key: CardKey; name: string }[] = [
  { key: "atl", name: "ATL (TV)" },
  { key: "digital", name: "Digital" },
  { key: "fy", name: "FY spend" },
  { key: "channel", name: "Channel cost" },
  { key: "billing", name: "Media billing" },
  { key: "calendar", name: "Activity calendar" },
  { key: "billboard", name: "OOH bills" },
];

export const NOTHING_UPLOADED = "Nothing uploaded yet";

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many} loaded`;
const latest = (list: ActiveVersion[]) => list.reduce((a, x) => (x.createdAt > a.createdAt ? x : a));

/** The active versions behind one row: the ATL categories in the scope (all of them for all businesses; a category
 *  not on the list only then), the Digital files of the visible businesses in the scope, else the type's one dataset. */
function versionsFor(key: CardKey, active: ActiveVersion[], catalog: DataSourcesCatalog, scope: BusinessScope): ActiveVersion[] {
  const { businesses, atl = [] } = catalog;
  if (key === "atl") return active.filter((x) => x.datasetKey.startsWith("atl:") && inScope(scope, datasetBusiness(x.datasetKey, atl)));
  if (key === "digital") {
    const shown = digitalCardSlugs(active.map((x) => x.datasetKey), businesses);
    return active.filter((x) => {
      if (!x.datasetKey.startsWith("digital:")) return false;
      const slug = x.datasetKey.slice("digital:".length);
      return shown.has(slug) && inScope(scope, slug);
    });
  }
  return active.filter((x) => x.datasetKey === key);
}

/** What 7.2 reads from the list: the businesses, and the ATL categories with their business (none known: no ATL row for a limited person). */
type DataSourcesCatalog = { businesses: CatalogBusiness[]; atl?: readonly Pick<CatalogAtl, "slug" | "businessSlug">[] };

/** `scope`: the businesses this person sees. An ATL or Digital file of another business is never named or counted. */
export function dataSourceRows(
  active: ActiveVersion[], registry: readonly PrdPage[], catalog: DataSourcesCatalog, scope: BusinessScope = null,
): DataSourceRow[] {
  return ROWS.map(({ key, name }) => {
    // The file's own pages, then the pages that also read it (Home), in the order the 6.1 card's "Updates" names them.
    const pages = [...registry.filter((p) => p.card === key), ...registry.filter((p) => p.reads?.includes(key))].map((p) => `${p.code} ${p.label}`);
    const list = versionsFor(key, active, catalog, scope);
    const base = { key, name, feeds: `Feeds: ${pages.join(", ")}`, href: `/data-entry#card-${key}` };
    if (list.length === 0) return { ...base, nowShowing: NOTHING_UPLOADED, file: null, tag: "Empty", loaded: null };
    const last = latest(list);
    const day = dayLabel(last.createdAt);
    const manual = last.source === "manual";
    const file = manual ? null : last.fileName ?? last.label;
    // Several active files (ATL categories, Digital businesses): the count and the latest, not one file as if it were all.
    const shown = list.length > 1 ? `${list.length} files, latest ${file}` : file;
    return {
      ...base,
      nowShowing: manual ? `Manual edit · ${day}` : `Now showing: ${shown} · ${day}`,
      file,
      tag: manual ? "Manual edit" : "Uploaded",
      loaded: key === "atl" ? count(list.length, "category", "categories") : key === "digital" ? count(list.length, "business", "businesses") : null,
    };
  });
}

/** What 7.2 draws for this person: the rate form for the admin only, the upload card links for whoever may enter
 *  data, and the businesses whose Digital files are named. Every action checks again. */
export function dataSourcesRights(person: Person): { admin: boolean; links: boolean; scope: BusinessScope } {
  return { admin: person.kind === "admin", links: canEnterData(person), scope: businessScopeFor(person, null) };
}

export type RoleView = {
  role: "Admin" | "Editor" | "Viewer";
  text: string;
  signIn: string | null;
  changePassword: string | null;
  /** A person's businesses: "All businesses" or their names in catalog order. Null for the admin and visitors. */
  businesses: string | null;
  /** A brand-limited person: each of their businesses with its brands ("All brands" where not limited). Absent otherwise. */
  brands?: { business: string; brands: string }[];
};

/** 7.3: who this is and what they may do. `catalog`: the businesses, in catalog order, to name a person's own.
 *  `brandCatalog`: the brands, to name a brand-limited person's own. */
export function roleView(
  person: Person, catalog: readonly { slug: string; name: string }[],
  brandCatalog: readonly { id: number; name: string; businessSlug: string }[] = [],
): RoleView {
  if (person.kind === "admin") {
    return { role: "Admin", text: "You can see every page, upload Excel files and edit data in 6 Data Entry, and set the USD rate.", signIn: null, changePassword: null, businesses: null };
  }
  if (person.kind === "visitor") {
    return { role: "Viewer", text: "You can see every page. Only the admin uploads or edits data.", signIn: "/sign-in", changePassword: null, businesses: null };
  }
  const mine = person.businesses;
  const view: RoleView = {
    role: person.role === "editor" ? "Editor" : "Viewer",
    text: person.role === "editor"
      ? "You can see the sections below, and upload Excel files and enter data in 6 Data Entry."
      : "You can see the sections below. You cannot upload or edit data.",
    signIn: null,
    changePassword: "/change-password",
    businesses: mine === null ? "All businesses" : catalog.filter((b) => mine.includes(b.slug)).map((b) => b.name).join(", "),
  };
  const limit = mine === null ? null : person.brands;
  if (mine === null || !limit || Object.keys(limit).length === 0) return view;
  const namesOf = (slug: string) =>
    brandCatalog.filter((x) => x.businessSlug === slug && limit[slug].includes(x.id)).map((x) => x.name).join(", ") || "None";
  return {
    ...view,
    brands: catalog.filter((b) => mine.includes(b.slug)).map((b) => ({ business: b.name, brands: Object.hasOwn(limit, b.slug) ? namesOf(b.slug) : "All brands" })),
  };
}

export const RATE_MESSAGE = "Enter a rate between 50 and 500.";

/** Exactly one "rate" value: plain digits with at most 2 decimals, above 50 and below 500. */
const RateForm = z
  .tuple([z.string().trim().regex(/^\d{1,3}(\.\d{1,2})?$/)])
  .transform(([raw]) => Number(raw))
  .refine((rate) => rate > 50 && rate < 500);

export function parseRate(form: FormData): { ok: true; rate: number } | { ok: false; error: string } {
  const parsed = RateForm.safeParse(form.getAll("rate"));
  return parsed.success ? { ok: true, rate: parsed.data } : { ok: false, error: RATE_MESSAGE };
}
