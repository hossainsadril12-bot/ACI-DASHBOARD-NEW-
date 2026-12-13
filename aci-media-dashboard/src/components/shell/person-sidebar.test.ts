import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { visibleHrefs } from "@/auth/access";
import { NAV_SECTIONS } from "./nav-items";
import { SIDEBAR_FALLBACK } from "./person-sidebar";

const layoutSource = fs.readFileSync(path.join(process.cwd(), "src/app/layout.tsx"), "utf8");

// Until the person is known the layout shows the links a visitor sees, so a visitor's menu never pops in, and
// nothing a visitor may not see (7.1 User Settings) shows before it is known.
describe("the sidebar before the person is known", () => {
  it("is the visitor's links: every page but 7.1 User Settings", () => {
    const visitor = visibleHrefs({ kind: "visitor" });
    expect(visitor).not.toBe("all");
    expect(SIDEBAR_FALLBACK).toEqual([...(visitor as Set<string>)]);
    expect(SIDEBAR_FALLBACK).not.toContain("/settings/users");
    expect(SIDEBAR_FALLBACK.length).toBe(NAV_SECTIONS.flatMap((s) => s.pages).length - 1);
  });

  it("is what the root layout shows while the person's own list loads, never an empty menu", () => {
    expect(layoutSource).toMatch(/fallback=\{<Sidebar visible=\{SIDEBAR_FALLBACK\}/);
    expect(layoutSource).not.toContain("visible={[]}");
  });
});
