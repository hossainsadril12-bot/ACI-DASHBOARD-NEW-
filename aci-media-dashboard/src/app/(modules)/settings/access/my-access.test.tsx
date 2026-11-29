import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { PRD_PAGES } from "@/components/shell/nav-items";
import { roleView } from "@/lib/pages/settings";
import { MyAccessBody } from "./my-access";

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
const render = (admin: boolean) => renderToStaticMarkup(<MyAccessBody role={roleView(admin)} pages={PRD_PAGES} />);

describe("MyAccessBody (7.3)", () => {
  it("shows the admin role with no sign-in link", () => {
    const html = render(true);
    expect(text(block(html, "ma-role")!)).toBe(
      "Your role Admin You can see every page, upload Excel files and edit data in 6 Data Entry, and set the USD rate.",
    );
    expect(html).not.toContain('href="/sign-in"');
  });

  it("shows a viewer the Viewer role and a 40px Sign in link", () => {
    const role = block(render(false), "ma-role")!;
    expect(text(role)).toBe("Your role Viewer You can see every page. Only the admin uploads or edits data. Sign in");
    const link = role.match(/<a [^>]*>/g)!;
    expect(link).toHaveLength(1);
    expect(link[0]).toContain('href="/sign-in"');
    expect(link[0]).toMatch(/\bh-10\b/);
  });

  it("tags every PRD page from the registry, all open", () => {
    for (const admin of [true, false]) {
      const sections = block(render(admin), "ma-sections")!;
      expect(text(sections)).toMatch(/^Sections you can open /);
      const tags = [...sections.matchAll(/data-testid="ma-section"[^>]*>([^<]+)</g)].map((m) => m[1].replace(/&amp;/g, "&"));
      expect(tags).toEqual(PRD_PAGES.map((p) => `${p.code} ${p.label}`));
    }
  });

  it("adds the note on per-person access", () => {
    expect(text(render(true))).toContain("Per-person access (who sees which businesses and pages) is built but switched off for the first release.");
  });
});
