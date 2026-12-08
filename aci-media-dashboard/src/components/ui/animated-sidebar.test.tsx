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
  AnimatedSidebarProvider,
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

  it("collapsed state labels the link", () => {
    const html = renderToStaticMarkup(tree({ open: false }));
    expect(html).toContain('data-state="collapsed"');
    expect(html).toContain('aria-label="Home"');
    expect(html).toContain('title="Home"');
  });
});
