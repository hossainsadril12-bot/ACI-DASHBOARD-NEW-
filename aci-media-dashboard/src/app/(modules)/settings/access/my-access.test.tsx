import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { PRD_PAGES } from "@/components/shell/nav-items";
import { roleView } from "@/lib/pages/settings";
import type { Person } from "@/auth/access";
import { MyAccessBody, myAccessPages } from "./my-access";

vi.mock("next/link", () => ({
  default: ({ href, prefetch, children, ...p }: { href: string; prefetch?: boolean; children?: ReactNode }) =>
    <a href={href} data-prefetch={String(prefetch)} {...p}>{children}</a>,
}));

const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
const block = (html: string, id: string) => {
  const m = html.match(new RegExp(`<(\\w+)[^>]*data-testid="${id}"[^>]*>`));
  if (!m) return null;
  const re = new RegExp(`<(/?)${m[1]}\\b[^>]*>`, "g");
  re.lastIndex = m.index!;
  let depth = 0;
  for (let x = re.exec(html); x; x = re.exec(html)) {
    depth += x[1] ? -1 : 1;
    if (!depth) return html.slice(m.index!, x.index + x[0].length);
  }
  return null;
};
const ADMIN: Person = { kind: "admin" };
const VISITOR: Person = { kind: "visitor" };
const staff = (role: "editor" | "viewer", businesses: string[] | null): Person =>
  ({ kind: "staff", id: "ACI-1", name: "Rahim", role, sections: ["spend"], businesses, brands: null, mustChange: false });
const CATALOG = [{ slug: "salt", name: "Salt" }, { slug: "foods", name: "Foods" }];
const render = (person: Person, pages = PRD_PAGES) => renderToStaticMarkup(<MyAccessBody role={roleView(person, CATALOG)} pages={pages} />);

describe("MyAccessBody (7.3)", () => {
  it("shows the admin role with no sign-in or password link", () => {
    const html = render(ADMIN);
    expect(text(block(html, "ma-role")!)).toBe(
      "Your role Admin You can see every page, upload Excel files and edit data in 6 Data Entry, and set the USD rate.",
    );
    expect(html).not.toContain('href="/sign-in"');
    expect(html).not.toContain('href="/change-password"');
  });

  it("shows a visitor the Viewer role and a 40px Sign in link", () => {
    const role = block(render(VISITOR), "ma-role")!;
    expect(text(role)).toBe("Your role Viewer You can see every page. Only the admin uploads or edits data. Sign in");
    const link = role.match(/<a [^>]*>/g)!;
    expect(link).toHaveLength(1);
    expect(link[0]).toContain('href="/sign-in"');
    expect(link[0]).toMatch(/\bh-10\b/);
  });

  it("shows a person their real role, their businesses and a Change password link", () => {
    const role = block(render(staff("viewer", ["salt"])), "ma-role")!;
    expect(text(role)).toBe("Your role Viewer You can see the sections below. You cannot upload or edit data. Businesses Salt Change password");
    const link = role.match(/<a [^>]*>/g)!;
    expect(link).toHaveLength(1);
    expect(link[0]).toContain('href="/change-password"');
    expect(text(block(render(staff("editor", null)), "ma-role")!)).toContain("Your role Editor");
    expect(text(block(render(staff("editor", null)), "ma-role")!)).toContain("Businesses All businesses");
  });

  it("lists a brand-limited person's brands under Brands", () => {
    const p: Person = { kind: "staff", id: "ACI-1", name: "Rahim", role: "viewer", sections: ["spend"], businesses: ["salt", "foods"], brands: { salt: [1] }, mustChange: false };
    const html = renderToStaticMarkup(<MyAccessBody role={roleView(p, CATALOG, [{ id: 1, name: "Pure Salt", businessSlug: "salt" }])} pages={PRD_PAGES} />);
    expect(text(block(html, "ma-brands")!)).toBe("Brands Salt: Pure Salt Foods: All brands");
    expect(render(staff("viewer", ["salt"]))).not.toContain('data-testid="ma-brands"');
  });

  it("tags the pages it is given", () => {
    for (const pages of [PRD_PAGES, PRD_PAGES.filter((p) => p.href === "/calendar" || p.href === "/settings/access")]) {
      const sections = block(render(ADMIN, pages), "ma-sections")!;
      expect(text(sections)).toMatch(/^Sections you can open /);
      const tags = [...sections.matchAll(/data-testid="ma-section"[^>]*>([^<]+)</g)].map((m) => m[1].replace(/&amp;/g, "&"));
      expect(tags).toEqual(pages.map((p) => `${p.code} ${p.label}`));
    }
  });

  it("no longer says per-person access is switched off", () => {
    expect(text(render(ADMIN))).not.toContain("switched off");
  });
});

describe("myAccessPages", () => {
  it("is the PRD pages the person may see in the menu", () => {
    expect(myAccessPages("all").map((p) => p.href)).toEqual(PRD_PAGES.map((p) => p.href));
    expect(myAccessPages(new Set(["/calendar", "/plan", "/settings/access"])).map((p) => p.href)).toEqual(["/calendar", "/settings/access"]);
  });
});
