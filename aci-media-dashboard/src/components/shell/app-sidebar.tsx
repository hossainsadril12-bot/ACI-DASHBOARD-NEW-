"use client";

import { Suspense, useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { Menu, PanelLeft } from "lucide-react";
import { AnimatedSidebarProvider, AnimatedSidebarTrigger, useAnimatedSidebar } from "@/components/ui/animated-sidebar";
import { isStreamSettled, onStreamSettled } from "@/components/ui/animated-sidebar-utils/stream-settled";
import { readSidebarState, writeSidebarState } from "./sidebar-state";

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

  // Requests made before the stream settles are not dropped: the latest of each is kept here and applied at settle.
  const queued = useRef<{ open?: boolean; mobile?: boolean }>({});

  // Syncing with localStorage, which the server cannot read: the one render that must follow hydration.
  useEffect(
    () =>
      onStreamSettled(() => {
        const { open: wantOpen, mobile: wantMobile } = queued.current;
        queued.current = {};
        if (wantOpen !== undefined) {
          setOpen(wantOpen);
          writeSidebarState(wantOpen ? "expanded" : "collapsed");
        } else if (readSidebarState() === "collapsed") {
          setInstant(true);
          setOpen(false);
        }
        if (wantMobile !== undefined) setOpenMobile(wantMobile);
        setBooted(true);
      }),
    [],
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
  // Before the stream has settled the context must not change (see stream-settled.ts), so the latest request is kept
  // and applied the moment it has; once settled it applies at once.
  const onOpenChange = useCallback((next: boolean) => {
    if (!isStreamSettled()) {
      queued.current.open = next;
      return;
    }
    setOpen(next);
    writeSidebarState(next ? "expanded" : "collapsed");
  }, []);
  const onOpenMobileChange = useCallback((next: boolean) => {
    if (!isStreamSettled()) {
      queued.current.mobile = next;
      return;
    }
    setOpenMobile(next);
  }, []);
  const closeMobile = useCallback(() => setOpenMobile(false), []);

  return (
    <AnimatedSidebarProvider
      open={open}
      onOpenChange={onOpenChange}
      openMobile={openMobile}
      onOpenMobileChange={onOpenMobileChange}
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

/** The top bar's sidebar buttons: fold and unfold on desktop and tablet, the Menu drawer on phones. */
export function SidebarToggles() {
  const { open } = useAnimatedSidebar();
  const name = open ? "Collapse sidebar" : "Expand sidebar";
  return (
    <>
      <AnimatedSidebarTrigger
        focusReturn={false}
        aria-label={name}
        title={`${name} (Ctrl+B)`}
        className="hidden -ml-2 text-muted-foreground hover:bg-accent hover:text-foreground md:inline-flex"
      >
        <PanelLeft className="size-[18px]" aria-hidden />
      </AnimatedSidebarTrigger>
      <span aria-hidden className="hidden h-5 w-px bg-border md:block" />
      <AnimatedSidebarTrigger
        aria-label="Menu"
        className="-ml-2 h-10 w-auto gap-2 px-2 text-sm font-medium text-foreground hover:bg-accent md:hidden"
      >
        <Menu className="size-[18px]" aria-hidden />
        Menu
      </AnimatedSidebarTrigger>
    </>
  );
}
