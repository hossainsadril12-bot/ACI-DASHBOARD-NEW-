import type { Metadata } from "next";
import { Suspense } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { OnlyForPeople, PasswordHeader } from "./password-card";
import { FIELDS } from "./fields";

export const metadata: Metadata = { title: "Set your own password" };

export default function ChangePasswordPage() {
  return (
    <div className="mx-auto max-w-sm py-6 md:py-10">
      <Card>
        <Suspense fallback={<CardPlaceholder />}>
          <OnlyForPeople />
        </Suspense>
      </Card>
    </div>
  );
}

/** Holds the card's height while the person is read, so it does not jump. Hidden from everyone. */
function CardPlaceholder() {
  return (
    <>
      <div aria-hidden className="invisible" inert>
        <PasswordHeader admin={false} />
      </div>
      <CardContent>
        <FormPlaceholder />
      </CardContent>
    </>
  );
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
