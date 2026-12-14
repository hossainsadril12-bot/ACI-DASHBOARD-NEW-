import { connection } from "next/server";
import { redirect } from "next/navigation";
import { CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getPerson } from "@/auth/access";
import { ChangePasswordForm } from "./change-password-form";

/** The card's heading: a person sets their own password; the admin changes theirs. */
export function PasswordHeader({ admin }: { admin: boolean }) {
  return (
    <CardHeader>
      <CardTitle as="h1" className="text-xl">{admin ? "Change your password" : "Set your own password"}</CardTitle>
      <CardDescription>
        {admin ? "Use at least 12 characters." : "Use at least 12 characters, and not the password the admin gave you."}
      </CardDescription>
    </CardHeader>
  );
}

/** Only a signed-in person (or the admin) changes a password here. A visitor goes to Sign in. */
export async function OnlyForPeople() {
  await connection();
  const person = await getPerson();
  if (person.kind === "visitor") redirect("/sign-in");
  const admin = person.kind === "admin";
  return (
    <>
      <PasswordHeader admin={admin} />
      <CardContent>
        <ChangePasswordForm admin={admin} />
      </CardContent>
    </>
  );
}
