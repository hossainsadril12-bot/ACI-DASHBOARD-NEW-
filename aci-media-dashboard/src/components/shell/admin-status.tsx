import Link from "next/link";
import { Download, LogOut } from "lucide-react";
import { connection } from "next/server";
import { isAdmin } from "@/auth/admin";
import { signOutAction } from "@/app/sign-in/actions";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "cn";

/** Far-right corner of the top bar: Login for viewers, backup and Sign out for the admin. Reads the session cookie, so the layout renders it inside <Suspense>. */
export async function AdminStatus() {
  await connection();
  if (!(await isAdmin())) {
    return (
      <Link href="/sign-in" className={buttonVariants({ size: "lg", className: "w-26" })}>
        Login
      </Link>
    );
  }
  return (
    <form action={signOutAction} className="flex shrink-0 items-center gap-2">
      {/* Below xl an icon button, so the breadcrumb beside the sidebar keeps room for the page name. */}
      <a
        href="/api/backup"
        aria-label="Download backup"
        className={cn(buttonVariants({ variant: "outline", size: "lg" }), "hidden sm:inline-flex max-xl:w-10 max-xl:px-0")}
        title="Backup of the Media Mind store. Data still on the old pages is not included yet."
      >
        <Download className="xl:hidden" aria-hidden />
        <span className="hidden xl:inline">Download backup</span>
      </a>
      {/* Outline style in the design system's red (owner, 13 Dec): signing out ends the admin session. */}
      <button type="submit" className={cn(buttonVariants({ variant: "outline", size: "lg" }), "border-destructive/50 text-destructive hover:bg-destructive/10 hover:text-destructive dark:border-destructive/60 dark:hover:bg-destructive/20 max-sm:w-10 max-sm:px-0")}>
        <LogOut className="sm:hidden" aria-hidden />
        <span className="sr-only sm:not-sr-only">Sign out</span>
      </button>
    </form>
  );
}
