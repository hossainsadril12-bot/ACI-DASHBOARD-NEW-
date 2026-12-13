"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { changePasswordAction, type ChangePasswordState } from "./actions";

const NOTE_ID = "change-password-note";

const FIELDS = [
  { name: "current", label: "Current password", autoComplete: "current-password" },
  { name: "next", label: "New password", autoComplete: "new-password" },
  { name: "repeat", label: "Repeat new password", autoComplete: "new-password" },
] as const;

export function ChangePasswordForm() {
  const [state, formAction, pending] = useActionState<ChangePasswordState, FormData>(changePasswordAction, { error: null });
  return (
    <form action={formAction} className="grid gap-4" aria-busy={pending}>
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
            aria-invalid={state.error ? true : undefined}
            aria-describedby={NOTE_ID}
          />
        </div>
      ))}
      <p id={NOTE_ID} aria-live="polite" className="text-sm text-red-700 empty:hidden dark:text-red-400">
        {state.error}
      </p>
      <Button type="submit" disabled={pending}>
        {pending ? "Saving…" : "Save password"}
      </Button>
    </form>
  );
}
