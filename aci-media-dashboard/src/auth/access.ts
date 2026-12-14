import { cache } from "react";
import { cookies } from "next/headers";
import { getStore, type Store } from "@/store/client";
import { getStaff, type StaffRole } from "@/store/staff";
import { NAV_SECTIONS } from "@/components/shell/nav-items";
import { YOUR_BUSINESSES, type BrandLimit, type BusinessScope } from "@/lib/business-scope";
import type { SectionKey } from "./sections";
import { SESSION_COOKIE, getSession } from "./session";

// The one access seam: who is asking, which pages they may open, may they enter data, which businesses they see.

export type Person =
  | { kind: "admin" }
  | { kind: "visitor" }
  | { kind: "staff"; id: string; name: string; role: StaffRole; sections: SectionKey[]; businesses: string[] | null; brands: BrandLimit | null; mustChange: boolean };

type StaffPerson = Extract<Person, { kind: "staff" }>;

const VISITOR: Person = { kind: "visitor" };

/** Whose session this token is. No session, an unknown person or a switched-off person = visitor. */
export async function personFromToken(store: Store, token: string | undefined, now: Date = new Date()): Promise<Person> {
  const session = await getSession(store, token, now);
  if (!session) return VISITOR;
  if (session.staffId === null) return { kind: "admin" };
  const s = await getStaff(store, session.staffId);
  if (!s || s.active !== true) return VISITOR;
  // A brand limit needs a business limit; the store refuses anything else, and this never reads one without the other.
  return { kind: "staff", id: s.id, name: s.name, role: s.role, sections: s.sections, businesses: s.businesses, brands: s.businesses === null ? null : s.brands, mustChange: s.mustChange };
}

/** Who is asking, once per request. Reads the session cookie. */
export const getPerson = cache(async (): Promise<Person> => {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  return personFromToken(await getStore(), token);
});

export type PageRule =
  | { kind: "section"; section: SectionKey }
  | { kind: "data-entry" }
  | { kind: "signed-in" }
  /** 7.1 User Settings: only the admin. A visitor is always sent to sign in, whatever Require sign-in says. */
  | { kind: "admin" }
  /** 6.4 Businesses & Brands: only the admin edits. A visitor reads it when sign-in is not required (no buttons). */
  | { kind: "admin-edit" }
  | { kind: "public" };

/** The pages of each section, in sidebar order. */
const SECTION_PAGES: Readonly<Record<SectionKey, readonly string[]>> = {
  home: ["/"],
  campaign: ["/atl", "/digital-performance", "/ooh", "/influencer"],
  plan: ["/plan"],
  spend: ["/calendar", "/fy-spend"],
  channel: ["/channel/electronic", "/channel/digital", "/channel/press-radio"],
  billing: ["/billing/overview", "/billing/vendors", "/billing/sheet", "/billing/ooh"],
};

/** Exact paths only: a child path ("/plan/2026"), a different case, an encoded or trailing-slash form is off the map. */
const EXACT: ReadonlyArray<[string, PageRule]> = [
  ["/sign-in", { kind: "public" }],
  ["/sign-in/reset", { kind: "public" }],
  ["/no-access", { kind: "public" }],
  ["/change-password", { kind: "signed-in" }],
  ["/settings", { kind: "signed-in" }],
  ["/settings/access", { kind: "signed-in" }],
  ["/data-entry", { kind: "data-entry" }],
  ...(Object.entries(SECTION_PAGES) as [SectionKey, readonly string[]][]).flatMap(([section, paths]) =>
    paths.map((p): [string, PageRule] => [p, { kind: "section", section }]),
  ),
];

/** Admin-only subtrees: the path itself or any path below it ("/businesses/acme"), never a look-alike ("/businesses-x"). */
const TREES: ReadonlyArray<[string, PageRule]> = [
  ["/settings/users", { kind: "admin" }],
  ["/businesses", { kind: "admin-edit" }],
];

/** The rule for a page path. null = not on the map: default deny for a person. */
export function ruleFor(pathname: string): PageRule | null {
  for (const [p, rule] of EXACT) if (pathname === p) return rule;
  for (const [p, rule] of TREES) if (pathname === p || pathname.startsWith(`${p}/`)) return rule;
  return null;
}

/** May this person (password already set) open a page with this rule. */
function staffMayOpen(p: StaffPerson, rule: PageRule | null): boolean {
  if (!rule) return false;
  switch (rule.kind) {
    case "public":
    case "signed-in":
      return true;
    case "section":
      return p.sections.includes(rule.section);
    case "data-entry":
      return p.role === "editor";
    case "admin":
    case "admin-edit":
      return false;
  }
}

export type Gate = { do: "next" } | { do: "sign-in" } | { do: "change-password" } | { do: "no-access" };

const NEXT: Gate = { do: "next" };

export function gate(person: Person, requireSignIn: boolean, pathname: string): Gate {
  const rule = ruleFor(pathname);
  if (rule?.kind === "public") return NEXT;
  if (person.kind === "visitor") return requireSignIn || rule?.kind === "admin" ? { do: "sign-in" } : NEXT;
  if (person.kind === "admin") return NEXT;
  if (person.mustChange) return pathname === "/change-password" ? NEXT : { do: "change-password" };
  return staffMayOpen(person, rule) ? NEXT : { do: "no-access" };
}

/** Uploads and manual entries: the admin, or an editor who has set their own password. */
export function canEnterData(p: Person): boolean {
  if (p.kind === "admin") return true;
  return p.kind === "staff" && p.role === "editor" && !p.mustChange;
}

/** The original Excel files. Never for a person limited to some businesses (a brand limit always comes with one).
 *  Visitors only reach this when sign-in is not required. */
export function canGetSourceFiles(p: Person): boolean {
  if (p.kind !== "staff") return true;
  return p.businesses === null && p.brands === null && !p.mustChange;
}

/** The businesses a page shows: the chosen one if it is allowed, else all of the person's own. A brand limit goes with
 *  both, so a person who picks one of their businesses still sees only their brands in it. */
export function businessScopeFor(p: Person, choice: { slug: string; name: string } | null): BusinessScope {
  if (p.kind !== "staff" || p.businesses === null) return choice;
  const limit = p.brands && Object.keys(p.brands).length > 0 ? { brands: p.brands } : {};
  if (choice && p.businesses.includes(choice.slug)) return { slug: choice.slug, name: choice.name, ...limit };
  return { slugs: p.businesses, name: YOUR_BUSINESSES, ...limit };
}

/** Where a person lands after sign-in. */
export function firstPage(p: Person): string {
  if (p.kind !== "staff") return "/";
  for (const section of Object.keys(SECTION_PAGES) as SectionKey[])
    if (p.sections.includes(section)) return SECTION_PAGES[section][0];
  return p.role === "editor" ? "/data-entry" : "/settings/access";
}

/**
 * The sidebar links this person may see. The admin: all. A visitor: all but 7.1 User Settings (they still read
 * 6.4 Businesses & Brands, with no buttons). A person with a password to change: none, the gate only opens
 * Set your own password. Any other person: exactly the pages the gate opens.
 */
export function visibleHrefs(p: Person): Set<string> | "all" {
  if (p.kind === "admin") return "all";
  const hrefs = NAV_SECTIONS.flatMap((s) => s.pages.map((page) => page.href));
  const ruleOf = (href: string) => ruleFor(href.split("?")[0]);
  if (p.kind === "visitor") return new Set(hrefs.filter((href) => ruleOf(href)?.kind !== "admin"));
  if (p.mustChange) return new Set();
  return new Set(hrefs.filter((href) => staffMayOpen(p, ruleOf(href))));
}
