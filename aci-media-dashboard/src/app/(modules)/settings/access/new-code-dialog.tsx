"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { KeyRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { PasswordInput } from "@/components/ui/password-input";
import {
  Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger,
} from "@/components/ui/dialog";
import { RecoveryCodeBox } from "@/components/auth/recovery-code-box";
import { makeRecoveryCodeAction } from "./actions";

/** While the new code is on screen (the old one is already revoked) only Done may close: Escape, an outside click or focus loss must not lose it. */
export function shouldClose(codeShown: boolean, reason: string): boolean {
  return !codeShown || reason === "close-press";
}

/** "Make a new code": confirm first, then the new code once. Done refreshes the page so the card shows the new date. */
export function NewCodeDialog({ hasCode }: { hasCode: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  function change(next: boolean) {
    if (pending) return; // The code is being made; closing now would lose it.
    setOpen(next);
    if (next) return;
    const made = code !== null;
    setCode(null);
    setError(null);
    if (made) router.refresh();
  }

  function make(password: string) {
    setError(null);
    start(async () => {
      const res = await makeRecoveryCodeAction(password);
      if ("code" in res) setCode(res.code);
      else setError(res.error);
    });
  }

  return (
    <Dialog open={open} onOpenChange={(next, details) => { if (!next && !shouldClose(code !== null, details.reason)) return; change(next); }}>
      <DialogTrigger render={<Button type="button" variant="outline" size="lg" className="whitespace-nowrap" />}>
        <KeyRound aria-hidden />
        {hasCode ? "Make a new code" : "Make a code"}
      </DialogTrigger>
      <DialogContent showCloseButton={code === null}>
        {code === null ? (
          <ConfirmStep pending={pending} error={error} onMake={make} />
        ) : (
          <CodeStep code={code} onDone={() => change(false)} />
        )}
      </DialogContent>
    </Dialog>
  );
}

export function ConfirmStep({ pending, error, onMake }: { pending: boolean; error: string | null; onMake: (password: string) => void }) {
  // The password lives only in its box, which empties itself when the page is left. When the code shows or the dialog
  // closes, this step is gone and so is the password.
  return (
    <form
      className="grid gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (!pending) onMake(String(new FormData(e.currentTarget).get("password") ?? ""));
      }}
    >
      <DialogHeader>
        <DialogTitle>Make a new recovery code?</DialogTitle>
        <DialogDescription>Your current code will stop working.</DialogDescription>
      </DialogHeader>
      <div className="grid gap-1.5">
        <Label htmlFor="new-code-password">Current password</Label>
        <PasswordInput
          id="new-code-password"
          name="password"
          autoComplete="current-password"
          required
          aria-invalid={error ? true : undefined}
        />
      </div>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <DialogFooter>
        <DialogClose render={<Button type="button" variant="outline" className="whitespace-nowrap" disabled={pending} />}>Cancel</DialogClose>
        <Button type="submit" className="whitespace-nowrap" disabled={pending}>
          {pending ? "Making…" : "Make new code"}
        </Button>
      </DialogFooter>
    </form>
  );
}

export function CodeStep({ code, onDone }: { code: string; onDone: () => void }) {
  return (
    <>
      <DialogHeader>
        <DialogTitle>Your new recovery code</DialogTitle>
        <DialogDescription>Use it on the sign-in page if you forget your password.</DialogDescription>
      </DialogHeader>
      <RecoveryCodeBox code={code} />
      <p className="text-sm text-foreground">Your old code stopped working just now. Save this one somewhere safe.</p>
      <DialogFooter>
        <Button type="button" className="whitespace-nowrap" onClick={onDone}>Done</Button>
      </DialogFooter>
    </>
  );
}
