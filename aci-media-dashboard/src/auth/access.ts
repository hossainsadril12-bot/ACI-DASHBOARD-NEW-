import { cache } from "react";
import { cookies } from "next/headers";
import { getStore, type Store } from "@/store/client";
import { getStaff, type StaffRole } from "@/store/staff";
import { NAV_SECTIONS } from "@/components/shell/nav-items";
import { YOUR_BUSINESSES, type BusinessScope } from "@/lib/business-scope";
import type { SectionKey } from "./sections";
import { SESSION_COOKIE, getSession } from "./session";

// The one access seam: who is asking, which pages they may open, may they enter data, which businesses they see.

export type Person =
  | { kind: "admin" }
  | { kind: "visitor" }
  | { kind: "staff"; id: string; name: string; role: StaffRole; sections: SectionKey[]; businesses: string[] | null; mustChange: boolean };

type StaffPerson = Extract<Person, { kind: "staff" }>;

const VISITOR: Person = { kind: "visitor" };

/** Whose session this token is. No session, an unknown person or a switched-off person = visitor. */
export async function personFromToken(store: Store, token: string | undefined, now: Date = new Date()): Promise<Person> {
  const session = await getSession(store, token, now);
  if (!session) return VISITOR;
  if (session.staffId === null) return { kind: "admin" };
  const s = await getStaff(store, session.staffId);
  if (!s || s.active !== true) return VISITOR;
  return { kind: "staff", id: s.id, name: s.name, role: s.role, sections: s.sections, businesses: s.businesses, mustChange: s.mustChange };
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
  | { kind: "admin" }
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

/** Exact paths only. */
const EXACT: ReadonlyArray<[string, PageRule]> = [
  ["/sign-in", { kind: "public" }],
  ["/no-access", { kind: "public" }],
  ["/change-password", { kind: "signed-in" }],
  ["/settings", { kind: "signed-in" }],
  ["/settings/access", { kind: "signed-in" }],
  ["/", { kind: "section", section: "home" }],
];

/** The path itself or any path below it ("/billing/overview/x"), never a look-alike ("/billing", "/atl-old"). */
const TREES: ReadonlyArray<[string, PageRule]> = [
  ["/settings/users", { kind: "admin" }],
  ["/businesses", { kind: "admin" }],
  ["/data-entry", { kind: "data-entry" }],
  ...(Object.entries(SECTION_PAGES) as [SectionKey, readonly string[]][]).flatMap(([section, paths]) =>
    paths.filter((p) => p !== "/").map((p): [string, PageRule] => [p, { kind: "section", section }]),
  ),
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
      return false;
  }
}

export type Gate = { do: "next" } | { do: "sign-in" } | { do: "change-password" } | { do: "no-access" };

const NEXT: Gate = { do: "next" };

export function gate(person: Person, requireSignIn: boolean, pathname: string): Gate {
  const rule = ruleFor(pathname);
  if (rule?.kind === "public") return NEXT;
  if (person.kind === "visitor") return requireSignIn ? { do: "sign-in" } : NEXT;
  if (person.kind === "admin") return NEXT;
  if (person.mustChange) return pathname === "/change-password" ? NEXT : { do: "change-password" };
  return staffMayOpen(person, rule) ? NEXT : { do: "no-access" };
}

/** Uploads and manual entries: the admin, or an editor who has set their own password. */
export function canEnterData(p: Person): boolean {
  if (p.kind === "admin") return true;
  return p.kind === "staff" && p.role === "editor" && !p.mustChange;
}

/** The original Excel files. Never for a person limited to some businesses. Visitors only reach this when sign-in is not required. */
export function canGetSourceFiles(p: Person): boolean {
  if (p.kind !== "staff") return true;
  return p.businesses === null && !p.mustChange;
}

/** The businesses a page shows: the chosen one if it is allowed, else all of the person's own. */
export function businessScopeFor(p: Person, choice: { slug: string; name: string } | null): BusinessScope {
  if (p.kind !== "staff" || p.businesses === null) return choice;
  if (choice && p.businesses.includes(choice.slug)) return choice;
  return { slugs: p.businesses, name: YOUR_BUSINESSES };
}

/** Where a person lands after sign-in. */
export function firstPage(p: Person): string {
  if (p.kind !== "staff") return "/";
  for (const section of Object.keys(SECTION_PAGES) as SectionKey[])
    if (p.sections.includes(section)) return SECTION_PAGES[section][0];
  return p.role === "editor" ? "/data-entry" : "/settings/access";
}

/** The sidebar links this person may see: exactly the ones the gate opens. */
export function visibleHrefs(p: Person): Set<string> | "all" {
  if (p.kind !== "staff") return "all";
  const hrefs = NAV_SECTIONS.flatMap((s) => s.pages.map((page) => page.href));
  return new Set(hrefs.filter((href) => staffMayOpen(p, ruleFor(href.split("?")[0]))));
}
