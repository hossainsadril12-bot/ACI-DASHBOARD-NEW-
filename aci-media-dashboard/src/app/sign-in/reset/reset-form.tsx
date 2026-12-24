"use client";

import { useActionState, useState } from "react";
import Link from "next/link";
import { CircleAlert, Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PasswordInput } from "@/components/ui/password-input";
import { RecoveryCodeBox } from "@/components/auth/recovery-code-box";
import { resetAction, type ResetState } from "./actions";

const ERROR_ID = "reset-error";

const FIELDS = [
  { name: "user", label: "Admin user name", Box: Input, autoComplete: "username", about: "code", help: null },
  { name: "code", label: "Recovery code", Box: Input, autoComplete: "off", about: "code", help: "16 letters and numbers. Dashes are optional." },
  { name: "next", label: "New password", Box: PasswordInput, autoComplete: "new-password", about: "new", help: "At least 12 characters." },
  { name: "repeat", label: "Repeat new password", Box: PasswordInput, autoComplete: "new-password", about: "new", help: null },
] as const;

export function ResetForm() {
  const [state, formAction, pending] = useActionState<ResetState, FormData>(resetAction, { error: null });
  return <ResetView state={state} pending={pending} formAction={formAction} />;
}

/** The form, or, once a reset worked, the Password changed view. */
export function ResetView({ state, pending, formAction }: { state: ResetState; pending: boolean; formAction?: (fd: FormData) => void }) {
  if (state.code) return <PasswordChanged code={state.code} />;
  return (
    <div className="grid gap-5">
      <div className="grid gap-1.5">
        <h1 className="text-xl font-semibold leading-tight">Reset admin password</h1>
        <p className="text-sm text-muted-foreground">Use the recovery code you saved. You get a new code when you finish.</p>
      </div>
      {state.error && (
        <p id={ERROR_ID} role="alert" className="flex items-start gap-2.5 rounded-lg border border-destructive/30 bg-destructive/10 px-3.5 py-3 text-sm text-destructive">
          <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
          <span>{state.error}</span>
        </p>
      )}
      <form action={formAction} className="grid gap-4" aria-busy={pending}>
        {FIELDS.map((f) => {
          const invalid = state.invalid !== undefined && (f.about === state.invalid);
          const helpId = f.help ? `rs-${f.name}-help` : undefined;
          return (
            <div key={f.name} className="grid gap-1.5">
              <Label htmlFor={`rs-${f.name}`}>{f.label}</Label>
              <f.Box
                id={`rs-${f.name}`}
                name={f.name}
                autoComplete={f.autoComplete}
                required
                spellCheck={false}
                autoCapitalize="off"
                className={f.name === "code" ? "font-mono tracking-wide" : undefined}
                aria-invalid={invalid || undefined}
                aria-describedby={[helpId, invalid ? ERROR_ID : undefined].filter(Boolean).join(" ") || undefined}
              />
              {f.help && <p id={helpId} className="text-sm text-muted-foreground">{f.help}</p>}
            </div>
          );
        })}
        <Button type="submit" disabled={pending}>
          {pending ? "Resetting…" : "Reset password"}
        </Button>
      </form>
      <Link href="/sign-in" className="inline-flex min-h-11 items-center text-sm font-medium text-primary underline-offset-4 hover:text-primary-hover hover:underline md:min-h-0">
        Back to sign in
      </Link>
    </div>
  );
}

/** Shown once, in place of the form. Continue stays off until the person says they saved the code. */
function PasswordChanged({ code }: { code: string }) {
  const [saved, setSaved] = useState(false);
  return (
    <div className="grid gap-5">
      <div className="grid gap-2">
        <div className="flex items-center gap-3">
          <span aria-hidden className="flex size-9 items-center justify-center rounded-full bg-primary/10 text-primary">
            <Check className="size-5" />
          </span>
          <h1 className="text-xl font-semibold leading-tight">Password changed</h1>
        </div>
        <p className="text-sm text-muted-foreground">You&apos;re signed in here. Every other device was signed out.</p>
      </div>
      <div className="grid gap-2">
        <h2 className="text-sm font-semibold">Your new recovery code</h2>
        <RecoveryCodeBox code={code} />
      </div>
      <label className="flex min-h-11 cursor-pointer items-center gap-2.5 text-sm md:min-h-0">
        <input type="checkbox" checked={saved} onChange={(e) => setSaved(e.target.checked)} className="size-[18px] accent-primary" />
        I&apos;ve saved my new code
      </label>
      {saved ? (
        <Link
          href="/"
          className="inline-flex h-9 max-sm:h-11 items-center justify-center rounded-lg bg-primary px-3.5 text-sm font-semibold whitespace-nowrap text-primary-foreground shadow-xs hover:bg-primary-hover focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
        >
          Continue
        </Link>
      ) : (
        <span
          role="link"
          aria-disabled="true"
          className="inline-flex h-9 max-sm:h-11 items-center justify-center rounded-lg bg-muted px-3.5 text-sm font-semibold whitespace-nowrap text-muted-foreground"
        >
          Continue
        </span>
      )}
    </div>
  );
}
