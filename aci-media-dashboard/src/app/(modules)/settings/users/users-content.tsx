import Link from "next/link";
import { connection } from "next/server";
import { Lock } from "lucide-react";
import { isAdmin } from "@/auth/admin";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getCatalog } from "@/store/catalog";
import { getStore } from "@/store/client";
import { getRequireSignIn, listStaff, signInForced } from "@/store/staff";
import { UsersBody, type PersonRow } from "./users-body";

/** 7.1's content. The proxy already keeps everyone but the admin out; this checks again, before reading anything. */
export async function UsersContent() {
  await connection();
  if (!(await isAdmin())) return <NotAdmin />;
  const store = await getStore();
  const [people, requireSignIn, catalog] = await Promise.all([listStaff(store), getRequireSignIn(store), getCatalog(store)]);
  // Only what the screen needs crosses to the client: never the hash (the store never returns it), no dates.
  const rows: PersonRow[] = people.map(({ id, name, role, active, mustChange, sections, businesses, brands }) => ({ id, name, role, active, mustChange, sections, businesses, brands }));
  return (
    <UsersBody
      people={rows}
      requireSignIn={requireSignIn}
      signInLocked={signInForced()}
      catalog={catalog.businesses.map(({ slug, name, hidden }) => ({ slug, name, hidden }))}
      brandCatalog={catalog.brands.map(({ id, name, businessSlug, hidden }) => ({ id, name, businessSlug, hidden }))}
    />
  );
}

function NotAdmin() {
  return (
    <Card className="mx-auto max-w-md">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Lock className="size-4 text-muted-foreground" aria-hidden />
          Only the admin can open User Settings.
        </CardTitle>
        <CardDescription>Sign in as the admin to add people or change their access.</CardDescription>
      </CardHeader>
      <CardContent>
        <Link href="/sign-in" className={buttonVariants({ size: "lg" })}>Sign in</Link>
      </CardContent>
    </Card>
  );
}
