import { readFileSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  AnimatedSidebar,
  AnimatedSidebarContent,
  AnimatedSidebarMenu,
  AnimatedSidebarMenuButton,
  AnimatedSidebarMenuItem,
  AnimatedSidebarMenuSub,
  AnimatedSidebarMenuSubButton,
  AnimatedSidebarMenuSubItem,
  AnimatedSidebarProvider,
  AnimatedSidebarTrigger,
  isSidebarShortcut,
  useAnimatedSidebar,
} from "./animated-sidebar";

const root = join(process.cwd(), "src/components/ui");
const files = [
  "animated-sidebar.tsx",
  "animated-sidebar-utils/ease.ts",
  "animated-sidebar-utils/shared-layout-bg.tsx",
];

function tree(props: { open?: boolean }) {
  return (
    <AnimatedSidebarProvider defaultOpen {...props}>
      <AnimatedSidebar>
        <AnimatedSidebarContent>
          <AnimatedSidebarMenu>
            <AnimatedSidebarMenuItem>
              <AnimatedSidebarMenuButton href="/" isActive icon={<svg />} label="Home">
                <span>Home</span>
              </AnimatedSidebarMenuButton>
            </AnimatedSidebarMenuItem>
            <AnimatedSidebarMenuItem>
              <AnimatedSidebarMenuButton ariaExpanded={false} icon={<svg />}>
                Group
              </AnimatedSidebarMenuButton>
            </AnimatedSidebarMenuItem>
          </AnimatedSidebarMenu>
        </AnimatedSidebarContent>
      </AnimatedSidebar>
    </AnimatedSidebarProvider>
  );
}

describe("animated sidebar", () => {
  it("source has no off-brand shapes or tokens", () => {
    for (const f of files) {
      const src = readFileSync(join(root, f), "utf8");
      for (const bad of ["rounded-xl", "rounded-2xl", "bg-background", "bg-muted", "bg-black"]) {
        expect(src.includes(bad), `${f} contains ${bad}`).toBe(false);
      }
    }
  });

  it("renders sidebar tokens, active highlight and sizes", () => {
    const html = renderToStaticMarkup(tree({}));
    expect(html).toContain("bg-sidebar");
    expect(html).toContain("text-sidebar-foreground");
    expect(html).toContain("border-sidebar-border");
    expect(html).toContain('aria-current="page"');
    expect(html).toContain('href="/"');
    expect(html).toContain("bg-sidebar-accent");
    expect(html).toContain("before:bg-sidebar-primary");
    expect(html).toContain("min-h-10");
    expect(html).toContain("rounded-lg");
    expect(html).toContain('aria-expanded="false"');
  });

  it("inside a menu the rows paint no hover background of their own (the gliding highlight does); outside one they do", () => {
    const sub = (
      <AnimatedSidebarMenuSubItem>
        <AnimatedSidebarMenuSubButton href="/x">Sub</AnimatedSidebarMenuSubButton>
      </AnimatedSidebarMenuSubItem>
    );
    const row = (
      <AnimatedSidebarMenuButton href="/y" icon={<svg />}>
        Row
      </AnimatedSidebarMenuButton>
    );
    const inMenu = renderToStaticMarkup(
      <AnimatedSidebarProvider defaultOpen>
        <AnimatedSidebar>
          <AnimatedSidebarContent>
            <AnimatedSidebarMenu>
              <AnimatedSidebarMenuItem>
                {row}
                <AnimatedSidebarMenuSub open>{sub}</AnimatedSidebarMenuSub>
              </AnimatedSidebarMenuItem>
            </AnimatedSidebarMenu>
          </AnimatedSidebarContent>
        </AnimatedSidebar>
      </AnimatedSidebarProvider>,
    );
    expect(inMenu).toContain('href="/x"');
    expect(inMenu).not.toContain("hover:bg-white/5");
    expect(inMenu).toContain("hover:text-white");
    const outside = renderToStaticMarkup(
      <AnimatedSidebarProvider defaultOpen>
        <AnimatedSidebar>
          <AnimatedSidebarContent>
            <ul>{sub}</ul>
            {row}
          </AnimatedSidebarContent>
        </AnimatedSidebar>
      </AnimatedSidebarProvider>,
    );
    expect(outside.match(/hover:bg-white\/5/g)?.length, "both rows keep a hover background").toBe(2);
  });

  it("collapsed state labels the link", () => {
    const html = renderToStaticMarkup(tree({ open: false }));
    expect(html).toContain('data-state="collapsed"');
    expect(html).toContain('aria-label="Home"');
    expect(html).toContain('title="Home"');
  });

  it("hands a toggle to onToggle first and skips the built-in flip when it is taken", () => {
    let toggle = () => {};
    function Capture() {
      toggle = useAnimatedSidebar().toggleSidebar;
      return null;
    }
    const changes: boolean[] = [];
    const render = (taken: boolean) =>
      renderToStaticMarkup(
        <AnimatedSidebarProvider open onOpenChange={(o) => changes.push(o)} onToggle={() => taken}>
          <Capture />
        </AnimatedSidebarProvider>,
      );
    render(true);
    toggle();
    expect(changes, "taken: the provider does nothing").toEqual([]);
    render(false);
    toggle();
    expect(changes, "not taken: the usual flip").toEqual([false]);
  });

  describe("Ctrl+B shortcut", () => {
    const key = (over: Partial<Parameters<typeof isSidebarShortcut>[0]>) =>
      isSidebarShortcut({
        key: "b",
        code: "KeyB",
        ctrlKey: true,
        metaKey: false,
        shiftKey: false,
        altKey: false,
        repeat: false,
        defaultPrevented: false,
        ...over,
      });

    it("matches Ctrl+B and Meta+B (Mac), either case", () => {
      expect(key({})).toBe(true);
      expect(key({ key: "B" })).toBe(true);
      expect(key({ ctrlKey: false, metaKey: true })).toBe(true);
    });

    it("matches the B key on a non-Latin layout (Bangla) by its physical code", () => {
      expect(key({ key: "ব" })).toBe(true);
    });

    it("needs Ctrl or Meta", () => {
      expect(key({ ctrlKey: false })).toBe(false);
    });

    it("ignores Shift, Alt, a held key and an event already handled", () => {
      expect(key({ shiftKey: true })).toBe(false);
      expect(key({ altKey: true })).toBe(false);
      expect(key({ repeat: true })).toBe(false);
      expect(key({ defaultPrevented: true })).toBe(false);
    });

    it("ignores other keys", () => {
      expect(key({ key: "n", code: "KeyN" })).toBe(false);
    });
  });

  it("a trigger keeps an aria-expanded given by its owner", () => {
    const html = renderToStaticMarkup(
      <AnimatedSidebarProvider open>
        <AnimatedSidebarTrigger aria-expanded={false} />
      </AnimatedSidebarProvider>,
    );
    expect(html).toContain('aria-expanded="false"');
  });
});
