import Link from "next/link";
import { Download, LogOut, UserRound } from "lucide-react";
import { connection } from "next/server";
import { getPerson } from "@/auth/access";
import { signOutAction } from "@/app/sign-in/actions";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "cn";

/** Outline style in the design system's red (owner, 13 Dec): signing out ends the session. */
function SignOutButton() {
  return (
    <button type="submit" className={cn(buttonVariants({ variant: "outline", size: "lg" }), "border-destructive/50 text-destructive hover:bg-destructive/10 hover:text-destructive dark:border-destructive/60 dark:hover:bg-destructive/20 max-sm:w-10 max-sm:px-0")}>
      <LogOut className="sm:hidden" aria-hidden />
      <span className="sr-only sm:not-sr-only">Sign out</span>
    </button>
  );
}

/** Far-right corner of the top bar: Login for visitors, a person's name and Sign out, the admin's backup and Sign out.
 *  Reads the session cookie, so the layout renders it inside <Suspense>. */
export async function AdminStatus() {
  await connection();
  const person = await getPerson();
  if (person.kind === "visitor") {
    return (
      <Link href="/sign-in" className={buttonVariants({ size: "lg", className: "w-26" })}>
        Login
      </Link>
    );
  }
  if (person.kind === "staff") {
    return (
      <form action={signOutAction} className="flex min-w-0 shrink-0 items-center gap-2">
        {/* Below sm the name would crowd the breadcrumb: the icon alone, the name in its title. */}
        <span title={person.name} className="flex min-w-0 items-center gap-1.5 text-sm font-medium text-gray-700 dark:text-foreground">
          <UserRound className="size-4 shrink-0 text-muted-foreground" aria-hidden />
          <span className="sr-only sm:not-sr-only sm:max-w-40 sm:truncate">{person.name}</span>
        </span>
        <SignOutButton />
      </form>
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
      <SignOutButton />
    </form>
  );
}
