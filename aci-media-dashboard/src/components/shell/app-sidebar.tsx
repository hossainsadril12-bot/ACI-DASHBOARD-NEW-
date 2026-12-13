"use client";

import { Suspense, useCallback, useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { Menu, PanelLeft } from "lucide-react";
import { AnimatedSidebarProvider, AnimatedSidebarTrigger, useAnimatedSidebar } from "@/components/ui/animated-sidebar";
import { onStreamSettled } from "@/components/ui/animated-sidebar-utils/stream-settled";
import { createEarlySidebar, foldedBeforeSettle } from "./early-sidebar";
import { writeSidebarState } from "./sidebar-state";

/** Calls `onChange` whenever the path or the `tab` param changes. Reads URL data, so it sits in Suspense. */
function RouteWatcher({ onChange }: { onChange: () => void }) {
  const pathname = usePathname();
  const tab = useSearchParams().get("tab");
  useEffect(() => {
    onChange();
  }, [pathname, tab, onChange]);
  return null;
}

/**
 * The sidebar's state for the whole page: folded or not (remembered per browser), and the phone drawer.
 *
 * The server always renders the full sidebar. Until the stored fold is synced, the first-paint rule
 * (`data-sidebar-boot` on <html>, set by the boot script) keeps a remembered fold on screen as the rail.
 * The sync waits until the page's streamed content has all been revealed and hydrated (it changes the provider's
 * context, which must not happen above a boundary that has not settled: see stream-settled.ts). It applies without
 * animating; once committed, the boot rule is removed on the next frame so the width is React's again.
 */
export function AppSidebarShell({ sidebar, children }: { sidebar: ReactNode; children: ReactNode }) {
  const [open, setOpen] = useState(true);
  const [instant, setInstant] = useState(false);
  const [booted, setBooted] = useState(false);
  const [openMobile, setOpenMobile] = useState(false);

  // Requests made before the stream settles are kept as intents and resolved against what is on screen at settle
  // (the remembered fold, a phone width): see early-sidebar.ts. With no request, a remembered fold is applied.
  const [early] = useState(createEarlySidebar);

  // Syncing with localStorage, which the server cannot read: the one render that must follow hydration.
  useEffect(
    () =>
      early.whenSettled((state) => {
        setInstant(state.instant);
        setOpen(state.open);
        setOpenMobile(state.openMobile);
        setBooted(true);
      }),
    [early],
  );

  useEffect(() => {
    if (!booted) return;
    const frame = requestAnimationFrame(() => {
      document.documentElement.removeAttribute("data-sidebar-boot");
      setInstant(false);
    });
    return () => cancelAnimationFrame(frame);
  }, [booted]);

  // Every fold, unfold and drawer change (top-bar buttons, the edge strip, Ctrl+B, a group icon) comes through here.
  // Before the stream has settled the context must not change (see stream-settled.ts), so the request is held and
  // resolved at settle; once settled it applies at once.
  const onToggle = useCallback(() => early.hold({ kind: "toggle" }), [early]);
  const onOpenChange = useCallback(
    (next: boolean) => {
      if (early.hold({ kind: "desktop", open: next })) return;
      setOpen(next);
      writeSidebarState(next ? "expanded" : "collapsed");
    },
    [early],
  );
  const onOpenMobileChange = useCallback(
    (next: boolean) => {
      if (early.hold({ kind: "mobile", open: next })) return;
      setOpenMobile(next);
    },
    [early],
  );
  const closeMobile = useCallback(() => setOpenMobile(false), []);

  return (
    <AnimatedSidebarProvider
      open={open}
      onOpenChange={onOpenChange}
      openMobile={openMobile}
      onOpenMobileChange={onOpenMobileChange}
      onToggle={onToggle}
      instant={instant}
      className="flex min-h-screen w-full min-w-0 flex-col md:flex-row"
    >
      {sidebar}
      {children}
      <Suspense fallback={null}>
        <RouteWatcher onChange={closeMobile} />
      </Suspense>
    </AnimatedSidebarProvider>
  );
}

const noSnapshot = () => false;

/** The top bar's sidebar buttons: fold and unfold on desktop and tablet, the Menu drawer on phones. */
export function SidebarToggles() {
  // Before settle the provider still says expanded; a remembered fold is what is on screen (the rail), so say that.
  const bootFolded = useSyncExternalStore(onStreamSettled, foldedBeforeSettle, noSnapshot);
  const sidebar = useAnimatedSidebar();
  const open = sidebar.open && !bootFolded;
  const name = open ? "Collapse sidebar" : "Expand sidebar";
  return (
    <>
      <AnimatedSidebarTrigger
        focusReturn={false}
        aria-label={name}
        aria-expanded={open}
        title={`${name} (Ctrl+B)`}
        className="hidden -ml-2 text-muted-foreground hover:bg-accent hover:text-foreground md:inline-flex"
      >
        <PanelLeft className="size-[18px]" aria-hidden />
      </AnimatedSidebarTrigger>
      <span aria-hidden className="hidden h-5 w-px bg-border md:block" />
      {/* Shown on phones only, so it reports the drawer (before settle the provider is not on a phone yet and would
          report the desktop sidebar instead). */}
      <AnimatedSidebarTrigger
        aria-label="Menu"
        aria-expanded={sidebar.openMobile}
        className="-ml-2 h-10 max-sm:h-11 w-auto gap-2 px-2 text-sm font-medium text-foreground hover:bg-accent md:hidden"
      >
        <Menu className="size-[18px]" aria-hidden />
        Menu
      </AnimatedSidebarTrigger>
    </>
  );
}
