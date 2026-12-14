import Link from "next/link";
import { KeyRound } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { PRD_PAGES, type PrdPage } from "@/components/shell/nav-items";
import type { RoleView } from "@/lib/pages/settings";
import type { Person } from "@/auth/access";
import { getRecoveryStatus } from "@/auth/admin-credentials";
import { dhakaClock } from "@/app/change-password/messages";
import type { Store } from "@/store/client";
import { NewCodeDialog } from "./new-code-dialog";

// The 7.3 body: the role (with a person's businesses and brands and Change password) and a tag for every page they can open.

/** The PRD pages a person sees in the menu (visibleHrefs), in menu order. */
export function myAccessPages(visible: ReadonlySet<string> | "all"): readonly PrdPage[] {
  return visible === "all" ? PRD_PAGES : PRD_PAGES.filter((p) => visible.has(p.href));
}

/** The recovery status the admin's cards show: null when no code was made yet; undefined for anyone else (no cards, nothing read). */
export async function adminRecovery(person: Person, store: Store): Promise<{ madeAt: Date } | null | undefined> {
  return person.kind === "admin" ? getRecoveryStatus(store) : undefined;
}

const madeDate = (at: Date) => at.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Dhaka" });

/** `recovery` is given only to the admin (see adminRecovery): it switches on the Password and Recovery code cards. */
export function MyAccessBody({ role, pages, recovery }: { role: RoleView; pages: readonly PrdPage[]; recovery?: { madeAt: Date } | null }) {
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <Card data-testid="ma-role" className="min-w-0">
        <CardHeader>
          <CardTitle>Your role</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <p className="text-2xl font-bold tracking-tight text-foreground">{role.role}</p>
          <p className="text-gray-700 dark:text-foreground">{role.text}</p>
          {role.businesses !== null && (
            <div className="space-y-0.5">
              <p className="text-xs font-semibold text-muted-foreground">Businesses</p>
              <p className="text-gray-700 dark:text-foreground">{role.businesses}</p>
            </div>
          )}
          {role.brands && (
            <div data-testid="ma-brands" className="space-y-0.5">
              <p className="text-xs font-semibold text-muted-foreground">Brands</p>
              <ul className="space-y-0.5">
                {role.brands.map((x) => (
                  <li key={x.business} className="text-gray-700 dark:text-foreground">
                    <span className="font-medium">{x.business}:</span> {x.brands}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {role.signIn && (
            <Link href={role.signIn} className={buttonVariants({ size: "lg" })}>Sign in</Link>
          )}
          {role.changePassword && (
            <Link href={role.changePassword} className={buttonVariants({ variant: "outline", size: "lg" })}>
              <KeyRound aria-hidden />
              Change password
            </Link>
          )}
        </CardContent>
      </Card>
      {recovery !== undefined && (
        <>
          <Card data-testid="ma-password" className="min-w-0">
            <CardHeader>
              <CardTitle>Password</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <p className="text-gray-700 dark:text-foreground">Change the password you sign in with.</p>
              <Link href="/change-password" className={buttonVariants({ variant: "outline", size: "lg", className: "whitespace-nowrap" })}>
                <KeyRound aria-hidden />
                Change password
              </Link>
            </CardContent>
          </Card>
          <Card data-testid="ma-recovery" className="min-w-0 lg:col-span-2">
            <CardHeader>
              <CardTitle className="flex flex-wrap items-center gap-2.5">
                Recovery code
                {recovery && <Badge variant="success">Ready</Badge>}
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {recovery ? (
                <p className="text-gray-700 dark:text-foreground">
                  Made on {madeDate(recovery.madeAt)} at {dhakaClock(recovery.madeAt)} (Dhaka time).
                </p>
              ) : (
                <p role="status" className="rounded-lg border border-destructive/30 bg-destructive/10 px-3.5 py-3 text-sm text-destructive">
                  No recovery code yet. Make one now so you can reset a forgotten password.
                </p>
              )}
              <p className="max-w-2xl text-sm text-muted-foreground">
                If you forget your password, use this code on the sign-in page under &quot;Forgot admin password?&quot;. Only one code works at a time. Making a new one stops the old one.
              </p>
              <NewCodeDialog hasCode={recovery !== null} />
            </CardContent>
          </Card>
        </>
      )}
      <Card data-testid="ma-sections" className="min-w-0">
        <CardHeader>
          <CardTitle>Sections you can open</CardTitle>
        </CardHeader>
        <CardContent>
          <ul className="flex flex-wrap gap-2">
            {pages.map((p) => (
              <li key={p.href} className="max-w-full">
                <Badge data-testid="ma-section" variant="outline" className="h-auto min-h-6 max-w-full font-normal whitespace-normal text-gray-700 dark:text-foreground">
                  {`${p.code} ${p.label}`}
                </Badge>
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>
    </div>
  );
}
