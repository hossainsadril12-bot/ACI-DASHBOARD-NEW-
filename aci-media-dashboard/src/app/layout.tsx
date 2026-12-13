import type { Metadata } from "next";
import { Suspense } from "react";
import { DM_Sans } from "next/font/google";
import { AgentationDev } from "@/components/dev/agentation-dev";
import { AdminOnly } from "@/components/shell/admin-only";
import { AdminStatus } from "@/components/shell/admin-status";
import { AppSidebarShell } from "@/components/shell/app-sidebar";
import { DataUpdatedLine } from "@/components/shell/data-updated-line";
import { PAGE_ENTER_SCRIPT } from "@/components/shell/page-enter-script";
import { PersonSidebar, SIDEBAR_FALLBACK } from "@/components/shell/person-sidebar";
import { Sidebar, SidebarQuickActions } from "@/components/shell/sidebar";
import { SIDEBAR_BOOT_SCRIPT } from "@/components/shell/sidebar-state";
import { ThemeProvider } from "@/components/shell/theme-provider";
import { TopBar } from "@/components/shell/top-bar";
import { Toaster } from "@/components/ui/sonner";
import "./globals.css";

const dmSans = DM_Sans({ subsets: ["latin"], variable: "--font-sans" });

export const metadata: Metadata = {
  title: { default: "ACI Media Dashboard", template: "%s · ACI Media" },
  description: "Plan, spend, performance, digital, competitors and billing in one place",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  // The sidebar renders once: the desktop aside, or the phone Menu drawer (chosen on the client).
  const sidebarQuickActions = (
    <Suspense fallback={null}>
      <AdminOnly><SidebarQuickActions /></AdminOnly>
    </Suspense>
  );
  const sidebarFooter = <Suspense fallback={null}><DataUpdatedLine /></Suspense>;
  // The menu links depend on who is signed in. Until that is known the sidebar shows a visitor's links, so a visitor's
  // menu never pops in; the person's own list replaces it.
  const sidebar = (
    <Suspense fallback={<Sidebar visible={SIDEBAR_FALLBACK} quickActionsSlot={sidebarQuickActions} footerSlot={sidebarFooter} />}>
      <PersonSidebar quickActionsSlot={sidebarQuickActions} footerSlot={sidebarFooter} />
    </Suspense>
  );

  return (
    // suppressHydrationWarning: next-themes sets the theme class on <html> before React hydrates, and the sidebar boot
    // script may set data-sidebar-boot (one level deep only).
    <html lang="en" className={`${dmSans.variable} h-full antialiased`} suppressHydrationWarning>
      <head>
        {/* A remembered folded sidebar paints as the icon rail before React hydrates (see globals.css). */}
        <script dangerouslySetInnerHTML={{ __html: SIDEBAR_BOOT_SCRIPT }} />
      </head>
      <body className="min-h-full bg-background text-foreground">
        <ThemeProvider>
          <AppSidebarShell sidebar={sidebar}>
            <main className="min-w-0 flex-1">
              <TopBar adminSlot={<Suspense fallback={null}><AdminStatus /></Suspense>} />
              {/* data-page-enter: the page-appear motion (globals.css). This div is the direct parent of each page's
                  header and body div; a new route segment mounts a new subtree, so the motion replays without a key.
                  The script after it keeps a loading fallback's swap from fading the header twice (page-enter-script.ts). */}
              <div className="mx-auto max-w-[1440px] px-4 py-6 md:px-10 md:py-8" data-page-enter="">{children}</div>
              <script dangerouslySetInnerHTML={{ __html: PAGE_ENTER_SCRIPT }} />
            </main>
          </AppSidebarShell>
          <Toaster />
          {process.env.NODE_ENV === "development" && <AgentationDev />}
        </ThemeProvider>
      </body>
    </html>
  );
}
