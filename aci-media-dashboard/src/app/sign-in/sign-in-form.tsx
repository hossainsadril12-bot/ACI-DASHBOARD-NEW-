"use client";

import { useActionState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PasswordInput } from "@/components/ui/password-input";
import { signInAction, type SignInState } from "./actions";

export function SignInForm() {
  const [state, formAction, pending] = useActionState<SignInState, FormData>(signInAction, { error: null });
  return (
    <div className="grid gap-4">
    <form action={formAction} className="grid gap-4" aria-busy={pending}>
      <div className="grid gap-1.5">
        <Label htmlFor="user">Staff ID or user name</Label>
        <Input id="user" name="user" autoComplete="username" required />
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="password">Password</Label>
        <PasswordInput id="password" name="password" autoComplete="current-password" required />
      </div>
      {state.error && (
        <p role="alert" className="text-sm text-destructive">
          {state.error}
        </p>
      )}
      <Button type="submit" disabled={pending}>
        {pending ? "Signing in…" : "Sign in"}
      </Button>
    </form>
    <div className="grid gap-1 text-sm">
      <Link href="/sign-in/reset" className="inline-flex min-h-11 items-center font-medium text-primary underline-offset-4 hover:text-primary-hover hover:underline md:min-h-0">
        Forgot admin password?
      </Link>
      <p className="text-muted-foreground">Staff: ask your admin to reset your password.</p>
    </div>
    </div>
  );
}
