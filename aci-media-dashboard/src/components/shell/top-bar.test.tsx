import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AnimatedSidebarProvider } from "@/components/ui/animated-sidebar";
import { TopBar } from "./top-bar";

const h = vi.hoisted(() => ({ path: "/billing/sheet" }));
beforeEach(() => { h.path = "/billing/sheet"; });
vi.mock("next/navigation", () => ({
  usePathname: () => h.path,
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ push: () => {} }),
}));

const html = () => renderToStaticMarkup(<AnimatedSidebarProvider open><TopBar /></AnimatedSidebarProvider>);
const crumbs = () => html().match(/<nav[^>]*aria-label="Breadcrumb"[^>]*>[\s\S]*?<\/nav>/)![0];
const classesOf = (tag: string) => /class="([^"]*)"/.exec(tag)![1].split(" ");

describe("top bar breadcrumb", () => {
  it("names Plan, which is not a PRD page", () => {
    h.path = "/plan";
    expect(crumbs()).toMatch(/data-testid="topbar-page"[^>]*>Plan</);
  });
  it.each(["/old-home", "/old-settings", "/spend", "/performance", "/digital", "/competitors", "/uploads", "/billing"])("gives the removed address %s no name", (path) => {
    h.path = path;
    expect(crumbs()).not.toContain("topbar-page");
  });
});

describe("top bar breadcrumb on a phone", () => {
  it("hides the ACI Media root crumb below 640 px and keeps it from 640 px", () => {
    const link = crumbs().match(/<a[^>]*href="\/"[^>]*>/)![0];
    expect(classesOf(link)).toEqual(expect.arrayContaining(["max-sm:hidden", "md:max-xl:hidden"]));
    // Hidden there, so nothing may display it again on a phone.
    expect(classesOf(link).filter((c) => c.startsWith("max-sm:") && c !== "max-sm:hidden")).toEqual([]);
  });
  it("hides the separator below 640 px", () => {
    const sep = crumbs().match(/<svg[^>]*>/)![0];
    expect(classesOf(sep)).toContain("max-sm:hidden");
  });
  it("shows the page name in full below 640 px: no truncation there, truncation from 640 px only", () => {
    const page = crumbs().match(/<span[^>]*data-testid="topbar-page"[^>]*>([^<]*)</)!;
    expect(page[1]).toBe("Media Billing Data Sheet");
    const cls = classesOf(page[0]);
    expect(cls).not.toContain("truncate");
    expect(cls).toContain("sm:truncate");
  });
});
