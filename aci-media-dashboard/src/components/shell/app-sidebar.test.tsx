import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { AnimatedSidebarProvider } from "@/components/ui/animated-sidebar";
import { SidebarToggles } from "./app-sidebar";
import { QuickActions } from "./quick-actions";
import { Sidebar } from "./sidebar";

vi.mock("next/navigation", () => ({
  usePathname: () => "/calendar",
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ push: () => {} }),
}));

const render = (open: boolean, footer = true) =>
  renderToStaticMarkup(
    <AnimatedSidebarProvider open={open}>
      <Sidebar visible="all" footerSlot={footer ? <p data-testid="footer-probe">Data updated</p> : undefined} />
    </AnimatedSidebarProvider>,
  );

/** The phone drawer's menu, open. */
const renderMobileNav = () =>
  renderToStaticMarkup(
    <AnimatedSidebarProvider open={false} openMobile>
      <Sidebar visible="all" />
    </AnimatedSidebarProvider>,
  );

/** The Home row: the link to "/" inside the Main nav (the brand link to "/" sits above the nav). */
const homeRow = (html: string) => html.slice(html.indexOf('aria-label="Main"')).match(/<a[^>]*href="\/"[^>]*>[\s\S]*?<\/a>/)?.[0];

describe("app sidebar (expanded)", () => {
  const html = render(true);

  it("keeps the Main nav and the home link names", () => {
    expect(html).toMatch(/<nav[^>]*aria-label="Main"/);
    expect(html).toContain('aria-label="ACI Media home"');
    expect(html).toContain("Consumer Brands");
  });

  it("the Home row links to / and shows the label only", () => {
    const home = homeRow(html);
    expect(home).toBeDefined();
    expect(home).not.toContain("aria-label=");
    expect(home).toContain(">Home<");
    expect(home).not.toMatch(/>1</);
  });

  it("has a Plan row linking to /plan right after Campaign Performance (owner, 13 Dec)", () => {
    const nav = html.slice(html.indexOf('aria-label="Main"'), html.indexOf("</nav>"));
    expect(nav).toMatch(/<a[^>]*href="\/plan"[^>]*>(?:(?!<\/a>)[\s\S])*>Plan<(?:(?!<\/a>)[\s\S])*<\/a>/);
    const at = (t: string) => nav.indexOf(t);
    expect(at(">Campaign Performance<")).toBeLessThan(at(">Plan<"));
    expect(at(">Plan<")).toBeLessThan(at(">Media Spend<"));
  });

  it("shows no PRD code before any label (sections, groups, sub-pages)", () => {
    const nav = html.slice(html.indexOf('aria-label="Main"'), html.indexOf("</nav>"));
    const texts = [...nav.matchAll(/>([^<>]+)</g)].map((m) => m[1].trim()).filter(Boolean);
    expect(texts).toContain("Monthly Activity Calendar");
    expect(texts).toContain("Campaign Performance");
    expect(texts.filter((t) => /^\d+(\.\d+)?$/.test(t))).toEqual([]);
    expect(renderMobileNav()).not.toMatch(/>\d+(\.\d+)?</);
  });

  it("opens the group holding the active page and points it at its sub list", () => {
    const button = html.match(/<button[^>]*aria-expanded="true"[^>]*>(?:(?!<\/button>)[\s\S])*Media Spend(?:(?!<\/button>)[\s\S])*<\/button>/)?.[0];
    expect(button, "the Media Spend group button").toBeDefined();
    const controls = button!.match(/aria-controls="([^"]+)"/)?.[1];
    expect(controls).toBeTruthy();
    expect(html).toContain(`id="${controls}"`);
    expect(html.slice(html.indexOf(`id="${controls}"`))).toContain('href="/calendar"');
  });

  it("marks the active page, named by its plain label", () => {
    const link = html.match(/<a[^>]*href="\/calendar"[^>]*>[\s\S]*?<\/a>/)?.[0];
    expect(link).toContain('aria-current="page"');
    expect(link).toContain("Monthly Activity Calendar");
    expect(link).not.toMatch(/3\.1/);
  });

  it("shows the footer and no theme switch outside a phone", () => {
    expect(html).toContain('data-testid="footer-probe"');
    expect(html).not.toMatch(/Dark mode|Light mode/);
  });
});

describe("app sidebar (folded)", () => {
  const html = render(false);

  it("hides the brand text and the footer", () => {
    // The span wrapping the name and sub-name is the one right before the "ACI Media" text.
    const name = html.indexOf(">ACI Media</span>");
    const wrapper = html.lastIndexOf("<span", html.lastIndexOf("<span", name) - 1);
    expect(html.slice(wrapper, html.indexOf(">", wrapper))).toContain("group-data-[state=collapsed]/sidebar:hidden");
    expect(html.slice(wrapper, html.indexOf("Consumer Brands"))).not.toContain("</span></span>");
    const footer = html.lastIndexOf('data-slot="sidebar-footer"', html.indexOf('data-testid="footer-probe"'));
    const footerTag = html.slice(html.lastIndexOf("<div", footer), html.indexOf(">", footer));
    expect(footerTag).toContain("group-data-[state=collapsed]/sidebar:hidden");
  });

  it("names every section button after its section", () => {
    for (const label of ["Campaign Performance", "Media Spend", "Channel Wise Spend", "Billing &amp; Statement", "Data Entry", "Settings"]) {
      expect(html, label).toMatch(new RegExp(`<button[^>]*aria-label="${label}"[^>]*title="${label}"`));
    }
    const home = homeRow(html)!;
    expect(home).toContain('aria-label="Home"');
    expect(home).toContain('title="Home"');
  });

  it("does not announce a group as expanded while its list is unmounted", () => {
    // /calendar sits in the Media Spend group, so it is open in state but its list is not rendered in the rail.
    const group = html.match(/<button[^>]*aria-label="Media Spend"[^>]*>/)![0];
    expect(group).toContain('aria-expanded="false"');
    expect(group, "no aria-controls pointing at a list that is not there").not.toContain("aria-controls=");
  });

  it("the rail toggle is a mouse-only strip, hidden from assistive tech", () => {
    expect(html).toMatch(/<button[^>]*aria-hidden="true"[^>]*tabindex="-1"|<button[^>]*tabindex="-1"[^>]*aria-hidden="true"/);
  });
});

describe("top bar toggles", () => {
  const toggles = (open: boolean) =>
    renderToStaticMarkup(
      <AnimatedSidebarProvider open={open}>
        <SidebarToggles />
      </AnimatedSidebarProvider>,
    );

  it("names the desktop toggle by what it does and shows the shortcut", () => {
    const open = toggles(true);
    expect(open).toContain('aria-label="Collapse sidebar"');
    expect(open).toContain("Ctrl+B");
    expect(open).toContain('aria-expanded="true"');
    const folded = toggles(false);
    expect(folded).toContain('aria-label="Expand sidebar"');
    expect(folded).toContain('aria-expanded="false"');
  });

  it("keeps the phone Menu button", () => {
    expect(toggles(true)).toMatch(/<button[^>]*aria-label="Menu"[^>]*>[\s\S]*?Menu<\/button>/);
  });

  it("the phone Menu button is a 44 px touch target", () => {
    const tag = toggles(true).match(/<button[^>]*aria-label="Menu"[^>]*>/)![0];
    expect(/class="([^"]*)"/.exec(tag)![1].split(" ")).toContain("max-sm:h-11");
  });

  it("the Menu button reports the drawer, not the desktop fold", () => {
    const menuTag = (html: string) => html.match(/<button[^>]*aria-label="Menu"[^>]*>/)![0];
    // Before settle the provider is not on a phone yet and the desktop sidebar is open; the drawer is still closed.
    expect(menuTag(toggles(true))).toContain('aria-expanded="false"');
    const drawerOpen = renderToStaticMarkup(
      <AnimatedSidebarProvider open={false} openMobile>
        <SidebarToggles />
      </AnimatedSidebarProvider>,
    );
    expect(menuTag(drawerOpen)).toContain('aria-expanded="true"');
  });
});

describe("quick actions", () => {
  it("folds to a 40px Plus icon button with the same name", () => {
    const html = renderToStaticMarkup(<QuickActions compact />);
    expect(html).toContain('aria-label="Quick actions"');
    expect(html).toContain('title="Quick actions"');
    expect(html).toContain("size-10");
    expect(html).not.toMatch(/>Quick actions</);
  });

  it("keeps the full pill when expanded", () => {
    expect(renderToStaticMarkup(<QuickActions />)).toMatch(/>Quick actions</);
  });
});

// Per-person access: the menu shows only the pages a person may open (the server still checks every page).
describe("app sidebar for a person", () => {
  const renderFor = (visible: readonly string[] | "all") =>
    renderToStaticMarkup(
      <AnimatedSidebarProvider open>
        <Sidebar visible={visible} />
      </AnimatedSidebarProvider>,
    );
  const navOf = (html: string) => html.slice(html.indexOf('aria-label="Main"'), html.indexOf("</nav>"));
  const hrefs = (html: string) => [...navOf(html).matchAll(/<a[^>]*href="([^"]+)"/g)].map((m) => m[1].replace(/&amp;/g, "&"));

  // The path is /calendar, so only the Media Spend group is open: closed groups render no page links.
  const SECTIONS = [">Home<", ">Campaign Performance<", ">Plan<", ">Media Spend<", ">Channel Wise Spend<", ">Billing &amp; Statement<", ">Data Entry<", ">Settings<"];

  it("shows every section and page with all (positive control)", () => {
    const html = renderFor("all");
    for (const s of SECTIONS) expect(navOf(html), s).toContain(s);
    expect(hrefs(html)).toEqual(["/", "/plan", "/calendar", "/fy-spend"]);
  });

  it("hides the pages and the sections not given", () => {
    const html = renderFor(["/calendar", "/settings", "/settings/access"]);
    expect(hrefs(html)).toEqual(["/calendar"]);
    const nav = navOf(html);
    for (const s of SECTIONS) {
      if (s === ">Media Spend<" || s === ">Settings<") expect(nav, s).toContain(s);
      else expect(nav, s).not.toContain(s);
    }
  });

  it("shows no links for an empty list (a person who must set their own password)", () => {
    expect(hrefs(renderFor([]))).toEqual([]);
  });
});
