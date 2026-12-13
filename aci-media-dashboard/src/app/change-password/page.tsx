import type { Metadata } from "next";
import { Suspense } from "react";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { getPerson } from "@/auth/access";
import { ChangePasswordForm } from "./change-password-form";
import { FIELDS } from "./fields";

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
          <Suspense fallback={<FormPlaceholder />}>
            <OnlyForPeople />
          </Suspense>
        </CardContent>
      </Card>
    </div>
  );
}

/** Only a signed-in person sets a password here. A visitor goes to Sign in; the admin's password lives on the server. */
async function OnlyForPeople() {
  await connection();
  const person = await getPerson();
  if (person.kind === "visitor") redirect("/sign-in");
  if (person.kind === "admin") redirect("/");
  return <ChangePasswordForm />;
}

/** Holds the form's height while the person is read, as Sign in does, so the card does not jump. Not seen or reachable. */
export function FormPlaceholder() {
  return (
    <div aria-hidden className="invisible grid gap-4" inert>
      {FIELDS.map((f) => (
        <div key={f.name} className="grid gap-1.5">
          <Label>{f.label}</Label>
          <Input type="password" disabled tabIndex={-1} />
        </div>
      ))}
      <Button type="button" disabled tabIndex={-1}>Save password</Button>
    </div>
  );
}
