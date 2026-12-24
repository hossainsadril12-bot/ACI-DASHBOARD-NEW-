"use client";

import Link from "next/link";
import { Suspense, useEffect, useId, useState, useSyncExternalStore, type ReactNode } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import {
  CalendarRange, ChartColumn, FileUp, House, RadioTower, ReceiptText, Settings, Wallet, type LucideIcon,
} from "lucide-react";
import {
  AnimatedSidebar,
  AnimatedSidebarContent,
  AnimatedSidebarFooter,
  AnimatedSidebarMenu,
  AnimatedSidebarMenuButton,
  AnimatedSidebarMenuItem,
  AnimatedSidebarMenuSub,
  AnimatedSidebarMenuSubButton,
  AnimatedSidebarMenuSubItem,
  AnimatedSidebarRail,
  useAnimatedSidebar,
  useAnimatedSidebarPanel,
} from "@/components/ui/animated-sidebar";
import { markMenuHydrated } from "@/components/ui/animated-sidebar-utils/stream-settled";
import { cn } from "@/lib/utils";
import { AciMark } from "./aci-mark";
import { NAV_SECTIONS, activeHref } from "./nav-items";
import { QuickActions } from "./quick-actions";
import { ThemeToggle } from "./theme-toggle";

const ICONS: Record<string, LucideIcon> = {
  "1": House,
  "2": ChartColumn,
  plan: CalendarRange,
  "3": Wallet,
  "4": RadioTower,
  "5": ReceiptText,
  "6": FileUp,
  "7": Settings,
};

/** In the 68px rail a row is a 40px square; 11px each side centres the 18px icon in it. */
const RAIL_ROW = "group-data-[state=collapsed]/sidebar:px-[11px]";
/** The folded rail marks the section holding the active page (its pages are hidden there). */
const RAIL_ACTIVE =
  "group-data-[state=collapsed]/sidebar:bg-sidebar-accent group-data-[state=collapsed]/sidebar:before:absolute group-data-[state=collapsed]/sidebar:before:inset-y-1.5 group-data-[state=collapsed]/sidebar:before:left-0 group-data-[state=collapsed]/sidebar:before:w-[3px] group-data-[state=collapsed]/sidebar:before:rounded-r-sm group-data-[state=collapsed]/sidebar:before:bg-sidebar-primary";

const sectionOf = (href: string | null) => (href ? NAV_SECTIONS.find((s) => s.pages.some((p) => p.href === href))?.code : undefined);

/** The menu links a person may see: every one, or a list (the server's visibleHrefs, as an array across the boundary). */
export type VisibleHrefs = readonly string[] | "all";

/** The sections with only their visible pages; a section with none is left out. Hiding is for clarity only: the
 *  proxy and every page, action and route check access on the server. */
function visibleSections(visible: VisibleHrefs) {
  if (visible === "all") return NAV_SECTIONS.map((s) => ({ section: s, pages: s.pages }));
  const shown = new Set(visible);
  return NAV_SECTIONS.map((s) => ({ section: s, pages: s.pages.filter((p) => shown.has(p.href)) })).filter((x) => x.pages.length > 0);
}

function SectionIcon({ code, active }: { code: string; active: boolean }) {
  const Icon = ICONS[code];
  return Icon ? <Icon className={cn("size-[18px]", active && "text-white")} aria-hidden /> : null;
}

/** The label alone, wrapping as long names need. */
function NavLabel({ label }: { label: string }) {
  return <span className="block min-w-0 whitespace-normal">{label}</span>;
}

/**
 * The PRD sections. A group starts open when it holds the active page; the person opens and
 * closes groups freely. When the active page moves into a closed group, that group opens.
 * In the folded rail a group's icon always opens it (the sidebar unfolds to show it).
 */
function NavList({ active, visible }: { active: string | null; visible: VisibleHrefs }) {
  const baseId = useId();
  const { collapsed } = useAnimatedSidebarPanel();
  const [open, setOpen] = useState<ReadonlySet<string>>(() => new Set(sectionOf(active) ? [sectionOf(active)!] : []));
  const [seenActive, setSeenActive] = useState(active);
  if (active !== seenActive) {
    // Adjust state during render (no effect): open the group the active page moved into.
    setSeenActive(active);
    const s = sectionOf(active);
    if (s && !open.has(s)) setOpen(new Set(open).add(s));
  }

  const select = (code: string) =>
    setOpen((prev) => {
      const next = new Set(prev);
      if (next.has(code) && !collapsed) next.delete(code);
      else next.add(code);
      return next;
    });

  return (
    <AnimatedSidebarMenu>
      {visibleSections(visible).map(({ section, pages }) => {
        if (section.pages.length === 1) {
          const page = pages[0];
          const isActive = active === page.href;
          return (
            <AnimatedSidebarMenuItem key={section.code}>
              <AnimatedSidebarMenuButton
                href={page.href}
                isActive={isActive}
                icon={<SectionIcon code={section.code} active={isActive} />}
                label={page.label}
                className={RAIL_ROW}
              >
                <NavLabel label={page.label} />
              </AnimatedSidebarMenuButton>
            </AnimatedSidebarMenuItem>
          );
        }
        const isOpen = open.has(section.code);
        const holdsActive = pages.some((p) => p.href === active);
        const listId = `${baseId}-section-${section.code}`;
        return (
          <AnimatedSidebarMenuItem key={section.code}>
            <AnimatedSidebarMenuButton
              ariaExpanded={isOpen && !collapsed}
              ariaControls={collapsed ? undefined : listId}
              onSelect={() => select(section.code)}
              icon={<SectionIcon code={section.code} active={holdsActive} />}
              label={section.label}
              className={cn(RAIL_ROW, holdsActive && cn("text-white", RAIL_ACTIVE))}
            >
              <NavLabel label={section.label} />
            </AnimatedSidebarMenuButton>
            <AnimatedSidebarMenuSub id={listId} open={isOpen}>
              {pages.map((page) => {
                const isActive = active === page.href;
                return (
                  <AnimatedSidebarMenuSubItem key={page.href}>
                    <AnimatedSidebarMenuSubButton href={page.href} isActive={isActive} label={page.label} className="py-2">
                      <NavLabel label={page.label} />
                    </AnimatedSidebarMenuSubButton>
                  </AnimatedSidebarMenuSubItem>
                );
              })}
            </AnimatedSidebarMenuSub>
          </AnimatedSidebarMenuItem>
        );
      })}
    </AnimatedSidebarMenu>
  );
}

/** The only part that reads the path and the tab, so the layout around it still prerenders. */
function CurrentNavList({ visible }: { visible: VisibleHrefs }) {
  const pathname = usePathname();
  const tab = useSearchParams().get("tab");
  // The innermost streamed part of the sidebar: once it has hydrated, the sidebar's state may change.
  useEffect(markMenuHydrated, []);
  return <NavList active={activeHref(pathname, tab)} visible={visible} />;
}

/** The admin's Quick actions: the white pill, or a 40px "+" in the folded rail. The layout gates it to the admin. */
const noopSubscribe = () => () => {};

export function SidebarQuickActions() {
  const { collapsed } = useAnimatedSidebarPanel();
  // This boundary can hydrate after the fold was applied; the server's HTML is the expanded form and React does not patch
  // attributes, so it hydrates as expanded (the server snapshot) and switches to the rail form in the next render.
  const hydrated = useSyncExternalStore(noopSubscribe, () => true, () => false);
  const compact = hydrated && collapsed;
  return (
    <div data-slot="sidebar-quick-actions" className={compact ? "px-3.5 pb-4" : "px-4 pb-4"}>
      <QuickActions compact={compact} />
    </div>
  );
}

/** Wix-style dark navigation: brand, the admin's quick actions, the PRD sections, a footer. Folds to an icon rail.
 *  `visible`: the menu links this person may see ("all", or a list; an empty list shows no links). */
export function Sidebar({ visible, quickActionsSlot, footerSlot }: { visible: VisibleHrefs; quickActionsSlot?: ReactNode; footerSlot?: ReactNode }) {
  const { isMobile, setOpenMobile } = useAnimatedSidebar();
  return (
    <AnimatedSidebar ariaLabel="Menu" collapsible="icon">
      <Link
        href="/"
        aria-label="ACI Media home"
        onClick={() => { if (isMobile) setOpenMobile(false); }}
        className="flex shrink-0 items-center gap-2.5 rounded-lg px-4 pt-5 pb-4 outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring"
      >
        <AciMark className="size-9 shrink-0" />
        <span data-slot="sidebar-brand-text" className="leading-tight whitespace-nowrap group-data-[state=collapsed]/sidebar:hidden">
          <span className="block text-[15px] font-semibold text-white">ACI Media</span>
          <span className="block text-xs text-sidebar-foreground/70">Consumer Brands</span>
        </span>
      </Link>

      {quickActionsSlot}

      <AnimatedSidebarContent className="px-1.5 pt-0 pb-3 group-data-[state=collapsed]/sidebar:px-3.5">
        <nav aria-label="Main">
          <Suspense fallback={<NavList active={null} visible={visible} />}>
            <CurrentNavList visible={visible} />
          </Suspense>
        </nav>
      </AnimatedSidebarContent>

      {footerSlot && (
        <AnimatedSidebarFooter className="border-t-0 p-0 group-data-[state=collapsed]/sidebar:hidden">{footerSlot}</AnimatedSidebarFooter>
      )}
      {/* The top bar's own toggle shows on phones; the drawer has no other place for the theme switch. */}
      {isMobile && (
        <div className="border-t border-sidebar-border px-1.5 py-2">
          <ThemeToggle variant="menu" />
        </div>
      )}
      {/* A mouse-only strip on the edge (not focusable); keyboard and screen readers use the top-bar toggle or Ctrl+B. */}
      <AnimatedSidebarRail aria-hidden="true" />
    </AnimatedSidebar>
  );
}
