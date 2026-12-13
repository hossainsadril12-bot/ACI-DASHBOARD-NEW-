"use client";

import { Suspense, useSyncExternalStore, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { CalendarDays, ChevronRight } from "lucide-react";
import { todayDhaka, weekdayDayLabel } from "@/lib/month";
import { SidebarToggles } from "./app-sidebar";
import { OLD_PAGE_TITLES, activeHref, prdPage } from "./nav-items";
import { ThemeToggle } from "./theme-toggle";

const noop = () => () => {};

/** A PRD page's label, else the title of an old page still in the app (longest matching path), else nothing. */
function pageTitle(pathname: string, tab: string | null): string | null {
  const prd = prdPage(activeHref(pathname, tab) ?? "")?.label;
  if (prd) return prd;
  const old = Object.keys(OLD_PAGE_TITLES)
    .filter((href) => pathname === href || pathname.startsWith(`${href}/`))
    .sort((a, b) => b.length - a.length)[0];
  return old ? OLD_PAGE_TITLES[old] : null;
}

/** The only part that reads the path and the tab, so pages with a slug can prerender the rest of the bar. */
function CurrentPageCrumb() {
  const pathname = usePathname();
  const title = pageTitle(pathname, useSearchParams().get("tab"));
  if (!title) return null;
  return (
    <>
      <ChevronRight className="size-4 text-muted-foreground/60 max-sm:hidden md:max-xl:hidden" aria-hidden />
      {/* On a phone the name never truncates: it may wrap to a second line (leading-tight fits two in the bar). */}
      <span data-testid="topbar-page" className="font-medium text-foreground max-sm:leading-tight sm:truncate">{title}</span>
    </>
  );
}

/** The Login / Sign out slot, except on the sign-in page itself, where a Login button would point at the page you are on. */
function NotOnSignIn({ children }: { children: ReactNode }) {
  return usePathname() === "/sign-in" ? null : children;
}

/**
 * Card-coloured bar above every page: the sidebar toggle (the Menu on phones) and where you are on the left; date, light and dark mode
 * and the Login / Sign out slot on the right, Login last.
 */
export function TopBar({ adminSlot }: { adminSlot?: ReactNode }) {
  // The layout is prerendered, so the date is read on the client only (null on the server).
  const today = useSyncExternalStore(noop, todayDhaka, () => null);

  return (
    <div className="sticky top-0 z-30 border-b border-border bg-card/90 backdrop-blur">
      <div className="mx-auto flex h-14 max-w-[1440px] items-center justify-between gap-3 px-4 md:px-10">
        <div className="flex min-w-0 items-center gap-2">
          <SidebarToggles />
          <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-1.5 text-sm">
            {/* Owner's call (9 Dec): from md to xl the open sidebar leaves too little room, so the root crumb hides and the
                page name reads in full. The sidebar's ACI Media logo still links home. On a phone (below sm, 12 Dec) it
                hides too, so only the page name shows and no crumb link is left to size for touch there. */}
            <Link href="/" className="truncate text-muted-foreground hover:text-foreground max-sm:hidden md:max-xl:hidden">ACI Media</Link>
            <Suspense fallback={null}>
              <CurrentPageCrumb />
            </Suspense>
          </nav>
        </div>
        <div data-testid="topbar-actions" className="flex shrink-0 items-center gap-2">
          {/* The theme hides below md so the Login / Sign out buttons fit on phones; the phone Menu has the theme.
              The date hides below lg: beside the sidebar on a tablet, the bar keeps room for the breadcrumb's page
              name and the buttons (Download backup is an icon there, see AdminStatus). The date is plain text, not a
              pill, so it does not read as a button (owner, 13 Dec). No money badge: each number shows its unit (PRD). */}
          {today && (
            <span data-testid="topbar-date" className="hidden items-center gap-1.5 text-xs text-muted-foreground lg:flex">
              <CalendarDays className="size-3.5" aria-hidden />
              {weekdayDayLabel(new Date(`${today}T12:00:00+06:00`))}
            </span>
          )}
          <span className="hidden md:inline-flex"><ThemeToggle /></span>
          {/* It reads the URL, so it sits in its own Suspense (the layout is prerendered); the slot's own fallback is null too. */}
          <Suspense fallback={null}><NotOnSignIn>{adminSlot}</NotOnSignIn></Suspense>
        </div>
      </div>
    </div>
  );
}
