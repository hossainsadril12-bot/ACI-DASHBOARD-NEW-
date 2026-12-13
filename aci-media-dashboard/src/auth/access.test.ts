import { describe, expect, it } from "vitest";
import { createTestStore } from "@/store/test-store";
import { staff } from "@/store/schema";
import { PRD_PAGES } from "@/components/shell/nav-items";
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
  mustChange: false,
  ...over,
});
const ALL_SECTIONS: SectionKey[] = ["home", "campaign", "plan", "spend", "channel", "billing"];

const pathOf = (href: string) => href.split("?")[0];
const PRD_PATHS = [...new Set(PRD_PAGES.map((p) => pathOf(p.href)))];
const OLD_PAGES = ["/old-home", "/performance", "/digital", "/competitors", "/spend", "/billing", "/uploads", "/old-settings"];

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
    for (const p of ["/change-password", "/settings", "/settings/access"]) expect(ruleFor(p), p).toEqual({ kind: "signed-in" });
    for (const p of ["/settings/users", "/businesses", "/businesses/abc"]) expect(ruleFor(p), p).toEqual({ kind: "admin" });
    expect(ruleFor("/data-entry")).toEqual({ kind: "data-entry" });
  });

  it("matches sub-paths of a page, never a bare parent or a look-alike prefix", () => {
    expect(ruleFor("/billing/overview/x")).toEqual({ kind: "section", section: "billing" });
    expect(ruleFor("/plan/2026")).toEqual({ kind: "section", section: "plan" });
    expect(ruleFor("/billing")).toBeNull();
    expect(ruleFor("/channel")).toBeNull();
    expect(ruleFor("/atl-old")).toBeNull();
    expect(ruleFor("/businesses-x")).toBeNull();
    expect(ruleFor("/settings/other")).toBeNull();
  });

  it("leaves the old pages off the map", () => {
    for (const p of OLD_PAGES) expect(ruleFor(p), p).toBeNull();
  });
});

describe("gate", () => {
  it("lets public pages through for everyone", () => {
    for (const who of [VISITOR, ADMIN, person(), person({ mustChange: true })])
      for (const p of ["/sign-in", "/no-access"]) expect(gate(who, true, p)).toEqual({ do: "next" });
  });

  it("visitors read every page with Require sign-in off and are sent to sign in with it on", () => {
    for (const p of [...PRD_PATHS, "/plan", ...OLD_PAGES, "/settings/users"]) {
      expect(gate(VISITOR, false, p), p).toEqual({ do: "next" });
      expect(gate(VISITOR, true, p), p).toEqual({ do: "sign-in" });
    }
  });

  it("the admin opens every page, mapped or not", () => {
    for (const p of [...PRD_PATHS, "/plan", ...OLD_PAGES, "/settings/users", "/businesses/abc", "/made-up"])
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
      const adminOnly = path === "/businesses";
      const dataEntry = path === "/data-entry";
      expect(gate(viewer, false, path), path).toEqual({ do: adminOnly || dataEntry ? "no-access" : "next" });
      expect(gate(editor, false, path), path).toEqual({ do: adminOnly ? "no-access" : "next" });
    }
  });

  it("Data Entry is for editors only; admin pages never for a person", () => {
    expect(gate(person({ role: "editor" }), false, "/data-entry")).toEqual({ do: "next" });
    expect(gate(person({ role: "viewer" }), false, "/data-entry")).toEqual({ do: "no-access" });
    for (const path of ["/settings/users", "/businesses", "/businesses/abc"])
      expect(gate(person({ role: "editor", sections: ALL_SECTIONS }), false, path), path).toEqual({ do: "no-access" });
  });

  it("settings and My Access are open to every person, even one with no section", () => {
    for (const path of ["/settings", "/settings/access", "/change-password"]) expect(gate(person(), true, path), path).toEqual({ do: "next" });
  });

  it("old pages and unmapped pages are no-access for a person (default deny)", () => {
    const p = person({ role: "editor", sections: ALL_SECTIONS });
    for (const path of [...OLD_PAGES, "/made-up", "/billing"]) expect(gate(p, false, path), path).toEqual({ do: "no-access" });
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

  it("visibleHrefs: all for the admin and visitors; a person sees only what the gate opens", () => {
    expect(visibleHrefs(ADMIN)).toBe("all");
    expect(visibleHrefs(VISITOR)).toBe("all");
    const viewer = visibleHrefs(person({ sections: ["spend"] }));
    expect(viewer).toEqual(new Set(["/calendar", "/fy-spend", "/settings", "/settings/access"]));
    const editor = visibleHrefs(person({ role: "editor", sections: ["plan"] }));
    expect(editor).toEqual(
      new Set(["/plan", "/data-entry", "/data-entry?tab=manual", "/data-entry?tab=history", "/settings", "/settings/access"]),
    );
  });
});

describe("personFromToken", () => {
  const t0 = new Date("2026-12-13T10:00:00Z");
  const row = { id: "ACI-1", name: "Rahim", passwordHash: "h", role: "editor" as const, sections: ["home" as const], businesses: ["acme"] };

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
