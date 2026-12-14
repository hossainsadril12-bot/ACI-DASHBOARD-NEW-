import Link from "next/link";
import { KeyRound } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { PRD_PAGES, type PrdPage } from "@/components/shell/nav-items";
import type { RoleView } from "@/lib/pages/settings";

// The 7.3 body: the role (with a person's businesses and brands and Change password) and a tag for every page they can open.

/** The PRD pages a person sees in the menu (visibleHrefs), in menu order. */
export function myAccessPages(visible: ReadonlySet<string> | "all"): readonly PrdPage[] {
  return visible === "all" ? PRD_PAGES : PRD_PAGES.filter((p) => visible.has(p.href));
}

export function MyAccessBody({ role, pages }: { role: RoleView; pages: readonly PrdPage[] }) {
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
