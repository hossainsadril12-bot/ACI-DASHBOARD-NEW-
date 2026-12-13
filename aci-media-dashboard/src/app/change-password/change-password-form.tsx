"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { changePasswordAction } from "./actions";
import { FIELDS, isInvalid, type ChangePasswordState } from "./fields";

const NOTE_ID = "change-password-note";

export function ChangePasswordForm() {
  const [state, formAction, pending] = useActionState<ChangePasswordState, FormData>(changePasswordAction, { error: null });
  return (
    <form action={formAction} className="grid gap-4" aria-busy={pending}>
      <ChangePasswordFields state={state} pending={pending} />
    </form>
  );
}

/** The fields, the note and the button. Only the fields an error is about are marked invalid. */
export function ChangePasswordFields({ state, pending }: { state: ChangePasswordState; pending: boolean }) {
  return (
    <>
      {FIELDS.map((f) => (
        <div key={f.name} className="grid gap-1.5">
          <Label htmlFor={`cp-${f.name}`}>{f.label}</Label>
          <Input
            id={`cp-${f.name}`}
            name={f.name}
            type="password"
            autoComplete={f.autoComplete}
            minLength={f.name === "current" ? undefined : 12}
            required
            aria-invalid={isInvalid(state, f.name) || undefined}
            aria-describedby={NOTE_ID}
          />
        </div>
      ))}
      <p id={NOTE_ID} aria-live="polite" className="text-sm text-destructive empty:hidden">
        {state.error}
      </p>
      <Button type="submit" disabled={pending}>
        {pending ? "Saving…" : "Save password"}
      </Button>
    </>
  );
}
