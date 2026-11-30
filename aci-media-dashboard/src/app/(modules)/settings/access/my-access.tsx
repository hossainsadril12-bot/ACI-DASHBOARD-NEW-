import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { PrdPage } from "@/components/shell/nav-items";
import type { RoleView } from "@/lib/pages/settings";

// The 7.3 body: the role, a tag for every PRD page (all open while per-person access is off) and the note.

export function MyAccessBody({ role, pages }: { role: RoleView; pages: readonly PrdPage[] }) {
  return (
    <div className="space-y-6">
      <div className="grid gap-6 lg:grid-cols-2">
        <Card data-testid="ma-role" className="min-w-0">
          <CardHeader>
            <CardTitle>Your role</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <p className="text-2xl font-bold tracking-tight text-foreground">{role.role}</p>
            <p className="text-gray-700 dark:text-foreground">{role.text}</p>
            {role.signIn && (
              <Link href={role.signIn} className={buttonVariants({ size: "lg" })}>Sign in</Link>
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
      <p className="text-sm text-muted-foreground">Per-person access (who sees which businesses and pages) is built but switched off for the first release.</p>
    </div>
  );
}
