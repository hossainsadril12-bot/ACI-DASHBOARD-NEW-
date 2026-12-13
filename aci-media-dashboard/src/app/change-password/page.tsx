import type { Metadata } from "next";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getPerson } from "@/auth/access";
import { ChangePasswordForm } from "./change-password-form";

export const metadata: Metadata = { title: "Set your own password" };

export default function ChangePasswordPage() {
  return (
    <div className="mx-auto max-w-sm py-6 md:py-10">
      <Card>
        <CardHeader>
          <CardTitle as="h1" className="text-xl">Set your own password</CardTitle>
          <CardDescription>Use at least 12 characters, and not the password the admin gave you.</CardDescription>
        </CardHeader>
        <CardContent>
          <Suspense fallback={null}>
            <OnlyForPeople />
          </Suspense>
        </CardContent>
      </Card>
    </div>
  );
}

/** Only a signed-in person sets a password here. A visitor goes to Sign in; the admin's password lives on the server. */
async function OnlyForPeople() {
  const person = await getPerson();
  if (person.kind === "visitor") redirect("/sign-in");
  if (person.kind === "admin") redirect("/");
  return <ChangePasswordForm />;
}
