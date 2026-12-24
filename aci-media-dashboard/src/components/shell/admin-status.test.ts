import fs from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { Person } from "@/auth/access";

const h = vi.hoisted(() => ({ person: { kind: "visitor" } as Person }));
vi.mock("next/server", () => ({ connection: async () => {} }));
vi.mock("@/auth/access", () => ({ getPerson: async () => h.person }));
vi.mock("@/app/sign-in/actions", () => ({ signOutAction: async () => {} }));

const { AdminStatus } = await import("./admin-status");
const renderFor = async (person: Person) => {
  h.person = person;
  return renderToStaticMarkup(await AdminStatus());
};

// Owner feedback, 13 Dec: Sign out keeps its outline (stroke) style but in the design system's red (--destructive).

const src = fs.readFileSync("src/components/shell/admin-status.tsx", "utf8");
const signOut = src.match(/<button type="submit"[^>]*>/)?.[0] ?? "";

describe("Sign out button", () => {
  it("is the outline button in the destructive red: red stroke and text, a light red wash on hover", () => {
    expect(signOut).toMatch(/variant: "outline"/);
    for (const cls of ["border-destructive/50", "text-destructive", "hover:bg-destructive/10", "hover:text-destructive"]) {
      expect(signOut).toContain(cls);
    }
  });
  it("uses the token, never a raw red", () => {
    expect(signOut).not.toMatch(/#[0-9a-f]{3,6}|red-\d{3}/i);
  });
});

// Per-person access: a signed-in person sees their name and Sign out; the admin keeps the backup; visitors get Login.
describe("AdminStatus for each kind of person", () => {
  it("shows a person their name and Sign out, with no backup and no Login", async () => {
    const html = await renderFor({ kind: "staff", id: "ACI-1", name: "Rahim Uddin", role: "viewer", sections: [], businesses: null, brands: null, mustChange: false });
    expect(html).toContain("Rahim Uddin");
    expect(html).toContain("Sign out");
    expect(html).not.toContain("/api/backup");
    expect(html).not.toContain('href="/sign-in"');
  });
  it("keeps the admin's backup and Sign out (positive control)", async () => {
    const html = await renderFor({ kind: "admin" });
    expect(html).toContain("/api/backup");
    expect(html).toContain("Sign out");
    // The backup holds everything now: nothing is left on the old pages.
    expect(html).not.toMatch(/old pages|not included/);
  });
  it("gives a visitor Login only", async () => {
    const html = await renderFor({ kind: "visitor" });
    expect(html).toContain('href="/sign-in"');
    expect(html).not.toContain("Sign out");
  });
});
