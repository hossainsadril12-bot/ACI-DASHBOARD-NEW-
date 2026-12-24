import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { createTestStore } from "@/store/test-store";
import { staff } from "@/store/schema";
import { NAV_SECTIONS, PRD_PAGES } from "@/components/shell/nav-items";
import { YOUR_BUSINESSES } from "@/lib/business-scope";
import type { SectionKey } from "./sections";
import { createSession, SESSION_MS } from "./session";
import {
  businessScopeFor,
  canEnterData,
  canGetSourceFiles,
  firstPage,
  gate,
  personFromToken,
  ruleFor,
  visibleHrefs,
  type Person,
} from "./access";

const ADMIN: Person = { kind: "admin" };
const VISITOR: Person = { kind: "visitor" };
const person = (over: Partial<Extract<Person, { kind: "staff" }>> = {}): Person => ({
  kind: "staff",
  id: "ACI-1",
  name: "Rahim",
  role: "viewer",
  sections: [],
  businesses: null,
  brands: null,
  mustChange: false,
  ...over,
});
const t0 = new Date("2026-12-13T10:00:00Z");
const row = { id: "ACI-1", name: "Rahim", passwordHash: "h", role: "editor" as const, sections: ["home" as const], businesses: ["acme"] };
const ALL_SECTIONS: SectionKey[] = ["home", "campaign", "plan", "spend", "channel", "billing"];

const pathOf = (href: string) => href.split("?")[0];
const PRD_PATHS = [...new Set(PRD_PAGES.map((p) => pathOf(p.href)))];
/** Addresses of pages removed on 22 Dec: no page.tsx and no rule, like any made-up address. */
const REMOVED_PAGES = ["/old-home", "/performance", "/digital", "/competitors", "/spend", "/billing", "/uploads", "/old-settings"];
/** Pages anyone may open, signed in or not. */
const PUBLIC_PAGES = ["/sign-in", "/sign-in/reset", "/no-access"];

/** Every page.tsx under src/app as its route path: route groups dropped, a dynamic segment filled with "x". */
function appPagePaths(): string[] {
  const appDir = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "app");
  const found: string[] = [];
  const walk = (dir: string, segments: string[]) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.isDirectory()) walk(path.join(dir, entry.name), [...segments, entry.name]);
      else if (entry.name === "page.tsx") {
        const route = segments.filter((s) => !/^\(.*\)$/.test(s)).map((s) => (/^\[.*\]$/.test(s) ? "x" : s));
        found.push(`/${route.join("/")}`);
      }
    }
  };
  walk(appDir, []);
  return found;
}

const SECTION_OF: Record<string, SectionKey> = {
  "/": "home",
  "/atl": "campaign",
  "/digital-performance": "campaign",
  "/ooh": "campaign",
  "/influencer": "campaign",
  "/plan": "plan",
  "/calendar": "spend",
  "/fy-spend": "spend",
  "/channel/electronic": "channel",
  "/channel/digital": "channel",
  "/channel/press-radio": "channel",
  "/billing/overview": "billing",
  "/billing/vendors": "billing",
  "/billing/sheet": "billing",
  "/billing/ooh": "billing",
};

describe("ruleFor: the access map", () => {
  it("has a rule for every PRD page and /plan, so a new page fails here until it is mapped", () => {
    for (const p of [...PRD_PATHS, "/plan"]) expect(ruleFor(p), p).not.toBeNull();
  });

  it("maps each section page to its section", () => {
    for (const [p, section] of Object.entries(SECTION_OF)) expect(ruleFor(p), p).toEqual({ kind: "section", section });
  });

  it("maps public, signed-in, admin and data-entry pages", () => {
    expect(ruleFor("/sign-in")).toEqual({ kind: "public" });
    expect(ruleFor("/no-access")).toEqual({ kind: "public" });
    expect(ruleFor("/sign-in/reset")).toEqual({ kind: "public" });
    for (const p of ["/sign-in/reset/x", "/sign-in/reset/", "/SIGN-IN/RESET"]) expect(ruleFor(p), p).toBeNull();
    for (const p of ["/change-password", "/settings", "/settings/access"]) expect(ruleFor(p), p).toEqual({ kind: "signed-in" });
    for (const p of ["/settings/users", "/settings/users/x"]) expect(ruleFor(p), p).toEqual({ kind: "admin" });
    for (const p of ["/businesses", "/businesses/abc"]) expect(ruleFor(p), p).toEqual({ kind: "admin-edit" });
    expect(ruleFor("/data-entry")).toEqual({ kind: "data-entry" });
  });

  it("section pages, Data Entry and Plan match exactly: a child path is off the map", () => {
    for (const p of ["/billing/overview/x", "/plan/2026", "/atl/x", "/data-entry/x", "/channel/digital/x", "/x"])
      expect(ruleFor(p), p).toBeNull();
  });

  it("fails closed on case, doubled slashes, encoded characters and trailing slashes", () => {
    for (const p of ["/ATL", "/Plan", "//atl", "/billing%2Foverview", "/%61tl", "/settings/access/", "/atl/", "/data-entry/", ""])
      expect(ruleFor(p), p).toBeNull();
  });

  it("never matches a bare parent or a look-alike prefix", () => {
    expect(ruleFor("/billing")).toBeNull();
    expect(ruleFor("/channel")).toBeNull();
    expect(ruleFor("/atl-old")).toBeNull();
    expect(ruleFor("/businesses-x")).toBeNull();
    expect(ruleFor("/settings/other")).toBeNull();
  });

  it("leaves the removed pages off the map, and none of them has a page.tsx", () => {
    const pages = appPagePaths();
    for (const p of REMOVED_PAGES) {
      expect(ruleFor(p), p).toBeNull();
      expect(pages, p).not.toContain(p);
    }
  });

  it("every page.tsx in src/app has a rule; a new page fails here until it is mapped", () => {
    const pages = appPagePaths();
    expect(pages.length).toBeGreaterThan(20);
    expect(pages).toContain("/");
    expect(pages).toContain("/businesses/x");
    for (const p of PUBLIC_PAGES) expect(ruleFor(p), p).toEqual({ kind: "public" });
    for (const p of pages) expect(ruleFor(p), `${p} has no access rule`).not.toBeNull();
  });
});

describe("gate", () => {
  it("lets public pages through for everyone", () => {
    for (const who of [VISITOR, ADMIN, person(), person({ mustChange: true })])
      for (const p of ["/sign-in", "/no-access"]) expect(gate(who, true, p)).toEqual({ do: "next" });
  });

  it("visitors read every page but 7.1 with Require sign-in off and are sent to sign in with it on", () => {
    for (const p of [...PRD_PATHS, "/plan", ...REMOVED_PAGES, "/businesses/abc"].filter((p) => p !== "/settings/users")) {
      expect(gate(VISITOR, false, p), p).toEqual({ do: "next" });
      expect(gate(VISITOR, true, p), p).toEqual({ do: "sign-in" });
    }
  });

  it("visitors are always sent to sign in on 7.1 User Settings, whatever Require sign-in says", () => {
    for (const p of ["/settings/users", "/settings/users/x"])
      for (const on of [true, false]) expect(gate(VISITOR, on, p), `${p} ${on}`).toEqual({ do: "sign-in" });
  });

  it("the admin opens every page, mapped or not", () => {
    for (const p of [...PRD_PATHS, "/plan", ...REMOVED_PAGES, "/settings/users", "/businesses/abc", "/made-up"])
      for (const on of [true, false]) expect(gate(ADMIN, on, p), p).toEqual({ do: "next" });
  });

  it("a person with a password to change can only open Set your own password", () => {
    const p = person({ role: "editor", sections: ALL_SECTIONS, mustChange: true });
    expect(gate(p, false, "/change-password")).toEqual({ do: "next" });
    for (const path of [...PRD_PATHS, "/plan", "/made-up"]) expect(gate(p, false, path), path).toEqual({ do: "change-password" });
  });

  it("a person opens only their sections; the rest is no-access", () => {
    for (const section of ALL_SECTIONS) {
      const p = person({ sections: [section] });
      for (const [path, s] of Object.entries(SECTION_OF))
        expect(gate(p, true, path), `${section} ${path}`).toEqual({ do: s === section ? "next" : "no-access" });
    }
  });

  it("every PRD page, for a viewer and an editor with every section", () => {
    const viewer = person({ sections: ALL_SECTIONS });
    const editor = person({ role: "editor", sections: ALL_SECTIONS });
    for (const path of [...PRD_PATHS, "/plan"]) {
      const adminOnly = path === "/businesses" || path === "/settings/users";
      const dataEntry = path === "/data-entry";
      expect(gate(viewer, false, path), path).toEqual({ do: adminOnly || dataEntry ? "no-access" : "next" });
      expect(gate(editor, false, path), path).toEqual({ do: adminOnly ? "no-access" : "next" });
    }
  });

  it("Data Entry is for editors only; admin pages never for a person", () => {
    expect(gate(person({ role: "editor" }), false, "/data-entry")).toEqual({ do: "next" });
    expect(gate(person({ role: "viewer" }), false, "/data-entry")).toEqual({ do: "no-access" });
    for (const path of ["/settings/users", "/settings/users/x", "/businesses", "/businesses/abc"])
      for (const on of [true, false])
        expect(gate(person({ role: "editor", sections: ALL_SECTIONS }), on, path), path).toEqual({ do: "no-access" });
  });

  it("settings and My Access are open to every person, even one with no section", () => {
    for (const path of ["/settings", "/settings/access", "/change-password"]) expect(gate(person(), true, path), path).toEqual({ do: "next" });
  });

  it("removed and unmapped addresses are no-access for a person (default deny)", () => {
    const p = person({ role: "editor", sections: ALL_SECTIONS });
    for (const path of [...REMOVED_PAGES, "/made-up", "/plan/2026", "/billing/overview/x", "/ATL", "//atl", "/%61tl"])
      expect(gate(p, false, path), path).toEqual({ do: "no-access" });
  });
});

describe("canEnterData and canGetSourceFiles", () => {
  it("data entry: admin and editors without a password to change", () => {
    expect(canEnterData(ADMIN)).toBe(true);
    expect(canEnterData(VISITOR)).toBe(false);
    expect(canEnterData(person({ role: "viewer" }))).toBe(false);
    expect(canEnterData(person({ role: "editor" }))).toBe(true);
    expect(canEnterData(person({ role: "editor", mustChange: true }))).toBe(false);
  });

  it("source files: never for a person limited to some businesses", () => {
    expect(canGetSourceFiles(ADMIN)).toBe(true);
    expect(canGetSourceFiles(VISITOR)).toBe(true);
    expect(canGetSourceFiles(person({ businesses: null }))).toBe(true);
    expect(canGetSourceFiles(person({ businesses: ["acme"] }))).toBe(false);
    expect(canGetSourceFiles(person({ businesses: null, mustChange: true }))).toBe(false);
  });
});

describe("businessScopeFor", () => {
  const acme = { slug: "acme", name: "Acme" };
  const other = { slug: "other", name: "Other" };

  it("the admin, visitors and all-business people get their choice", () => {
    for (const who of [ADMIN, VISITOR, person({ businesses: null })]) {
      expect(businessScopeFor(who, acme)).toEqual(acme);
      expect(businessScopeFor(who, null)).toBeNull();
    }
  });

  it("a limited person keeps a choice of their own, and a foreign or empty choice falls back to their set", () => {
    const p = person({ businesses: ["acme", "beta"] });
    expect(businessScopeFor(p, acme)).toEqual(acme);
    expect(businessScopeFor(p, other)).toEqual({ slugs: ["acme", "beta"], name: YOUR_BUSINESSES });
    expect(businessScopeFor(p, null)).toEqual({ slugs: ["acme", "beta"], name: YOUR_BUSINESSES });
  });

  it("isolation runs both ways: a person limited to other never gets acme", () => {
    const p = person({ businesses: ["other"] });
    expect(businessScopeFor(p, acme)).toEqual({ slugs: ["other"], name: YOUR_BUSINESSES });
    expect(businessScopeFor(p, other)).toEqual(other);
  });
});

describe("firstPage and visibleHrefs", () => {
  it("firstPage: Home when allowed, else the first allowed section, else Data Entry for an editor, else My Access", () => {
    expect(firstPage(ADMIN)).toBe("/");
    expect(firstPage(VISITOR)).toBe("/");
    expect(firstPage(person({ sections: ["billing", "home"] }))).toBe("/");
    expect(firstPage(person({ sections: ["billing", "spend"] }))).toBe("/calendar");
    expect(firstPage(person({ sections: ["campaign"] }))).toBe("/atl");
    expect(firstPage(person({ sections: ["plan"] }))).toBe("/plan");
    expect(firstPage(person({ sections: ["channel"] }))).toBe("/channel/electronic");
    expect(firstPage(person({ sections: ["billing"] }))).toBe("/billing/overview");
    expect(firstPage(person({ role: "editor" }))).toBe("/data-entry");
    expect(firstPage(person())).toBe("/settings/access");
  });

  it("visibleHrefs: all for the admin; visitors all but 7.1 User Settings; a person sees only what the gate opens", () => {
    expect(visibleHrefs(ADMIN)).toBe("all");
    const navHrefs = NAV_SECTIONS.flatMap((s) => s.pages.map((p) => p.href));
    expect(navHrefs).toContain("/settings/users");
    expect(visibleHrefs(VISITOR)).toEqual(new Set(navHrefs.filter((h) => h !== "/settings/users")));
    expect(visibleHrefs(person({ role: "editor", sections: ALL_SECTIONS }))).not.toContain("/settings/users");
    const viewer = visibleHrefs(person({ sections: ["spend"] }));
    expect(viewer).toEqual(new Set(["/calendar", "/fy-spend", "/settings", "/settings/access"]));
    const editor = visibleHrefs(person({ role: "editor", sections: ["plan"] }));
    expect(editor).toEqual(
      new Set(["/plan", "/data-entry", "/data-entry?tab=manual", "/data-entry?tab=history", "/settings", "/settings/access"]),
    );
  });

  it("visibleHrefs: none for a person with a password to change", () => {
    expect(visibleHrefs(person({ role: "editor", sections: ALL_SECTIONS, mustChange: true }))).toEqual(new Set());
  });
});

describe("personFromToken", () => {
  it("no token, an unknown token or an expired one is a visitor", async () => {
    const store = await createTestStore();
    expect(await personFromToken(store, undefined, t0)).toEqual(VISITOR);
    expect(await personFromToken(store, "made-up", t0)).toEqual(VISITOR);
    const { token } = await createSession(store, t0);
    expect(await personFromToken(store, token, new Date(t0.getTime() + SESSION_MS + 1))).toEqual(VISITOR);
  });

  it("an admin session is the admin", async () => {
    const store = await createTestStore();
    const { token } = await createSession(store, t0);
    expect(await personFromToken(store, token, t0)).toEqual(ADMIN);
  });

  it("a staff session is that person, without the hash", async () => {
    const store = await createTestStore();
    await store.insert(staff).values({ ...row, mustChange: true });
    const { token } = await createSession(store, t0, "ACI-1");
    expect(await personFromToken(store, token, t0)).toEqual({
      kind: "staff",
      id: "ACI-1",
      name: "Rahim",
      role: "editor",
      sections: ["home"],
      businesses: ["acme"],
      brands: null,
      mustChange: true,
    });
  });

  it("a session whose person row is gone is a visitor", async () => {
    const store = await createTestStore();
    await store.insert(staff).values(row);
    const { token } = await createSession(store, t0, "ACI-1");
    await store.$client.execute("PRAGMA foreign_keys = OFF");
    await store.delete(staff);
    expect(await personFromToken(store, token, t0)).toEqual(VISITOR);
  });

  it("a switched-off person is a visitor", async () => {
    const store = await createTestStore();
    await store.insert(staff).values({ ...row, active: false });
    const { token } = await createSession(store, t0, "ACI-1");
    expect(await personFromToken(store, token, t0)).toEqual(VISITOR);
  });
});

describe("brand limits", () => {
  const acme = { slug: "acme", name: "Acme" };

  it("the scope carries a person's brand limit, for their set and for one business they pick", () => {
    const p = person({ businesses: ["acme", "beta"], brands: { acme: [1, 2] } });
    expect(businessScopeFor(p, null)).toEqual({ slugs: ["acme", "beta"], name: YOUR_BUSINESSES, brands: { acme: [1, 2] } });
    expect(businessScopeFor(p, acme)).toEqual({ ...acme, brands: { acme: [1, 2] } });
    expect(businessScopeFor(p, { slug: "other", name: "Other" })).toEqual({ slugs: ["acme", "beta"], name: YOUR_BUSINESSES, brands: { acme: [1, 2] } });
  });

  it("no limit, or an empty one, adds nothing (positive control)", () => {
    expect(businessScopeFor(person({ businesses: ["acme"], brands: null }), acme)).toEqual(acme);
    expect(businessScopeFor(person({ businesses: ["acme"], brands: {} }), acme)).toEqual(acme);
  });

  it("source files stay refused to a brand-limited person", () => {
    expect(canGetSourceFiles(person({ businesses: ["acme"], brands: { acme: [1] } }))).toBe(false);
  });

  it("a staff session carries the saved brand list", async () => {
    const store = await createTestStore();
    await store.insert(staff).values({ ...row, brands: { acme: [7] } });
    const { token } = await createSession(store, t0, "ACI-1");
    expect(await personFromToken(store, token, t0)).toMatchObject({ kind: "staff", businesses: ["acme"], brands: { acme: [7] } });
  });
});
