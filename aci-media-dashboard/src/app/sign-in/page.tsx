import type { Metadata } from "next";
import { Suspense } from "react";
import { connection } from "next/server";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getStore } from "@/store/client";
import { getRequireSignIn } from "@/store/staff";
import { SignInForm } from "./sign-in-form";

export const metadata: Metadata = { title: "Sign in" };

const OPEN = "Sign in to upload or to see the pages the admin gave you. Everyone else can read every page.";
const REQUIRED = "Sign in with the staff ID and password the admin gave you.";

export default function SignInPage() {
  return (
    <div className="mx-auto max-w-sm py-6 md:py-10">
      <Card>
        <CardHeader>
          <CardTitle as="h1" className="text-xl">Sign in</CardTitle>
          <CardDescription>
            <Suspense fallback={<span className="invisible">{OPEN}</span>}>
              <Description />
            </Suspense>
          </CardDescription>
        </CardHeader>
        <CardContent>
          <SignInForm />
        </CardContent>
      </Card>
    </div>
  );
}

/** The line under the title depends on the Require sign-in setting. */
async function Description() {
  await connection();
  return (await getRequireSignIn(await getStore())) ? REQUIRED : OPEN;
}
