import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { buttonVariants } from "@/components/ui/button";
import { firstPage, getPerson } from "@/auth/access";

export const metadata: Metadata = { title: "No access" };

const LINK_TEXT = "Go to your pages";

// The proxy sends a person here from a page they were not given. Open to everyone, so Sign out works here.
export default function NoAccessPage() {
  return (
    <div className="mx-auto max-w-sm py-6 md:py-10">
      <Card>
        <CardHeader>
          <CardTitle as="h1" className="text-xl">No access</CardTitle>
          <CardDescription>This page is not open to you. Ask the admin if you need it.</CardDescription>
        </CardHeader>
        <CardContent>
          <Suspense fallback={<span className={buttonVariants({ variant: "secondary" })} aria-hidden>{LINK_TEXT}</span>}>
            <FirstPageLink />
          </Suspense>
        </CardContent>
      </Card>
    </div>
  );
}

async function FirstPageLink() {
  await connection();
  return <Link href={firstPage(await getPerson())} className={buttonVariants({ variant: "secondary" })}>{LINK_TEXT}</Link>;
}
