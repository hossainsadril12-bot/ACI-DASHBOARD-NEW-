"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { saveUsdRateAction, type RateState } from "./actions";

const NOTE_ID = "usd-rate-note";

/** The message under the field: the refusal or the saved line. Always in the markup, so screen readers hear it change. */
export function RateNote({ state }: { state: RateState }) {
  return (
    <p id={NOTE_ID} aria-live="polite" className={cn("w-full text-sm", state.error ? "text-red-700" : "text-emerald-700")}>
      {state.error ?? (state.ok ? state.message : null)}
    </p>
  );
}

/** 7.2, admin only: BDT per 1 USD. The page renders this only for the admin, so a viewer gets no form at all. */
export function RateForm({ rate }: { rate: number }) {
  const [state, formAction, pending] = useActionState<RateState, FormData>(saveUsdRateAction, { error: null });
  return (
    <form action={formAction} data-testid="ds-rate-form" className="flex flex-wrap items-end gap-3" aria-busy={pending}>
      <div className="grid gap-1.5">
        <Label htmlFor="usd-rate">BDT per 1 USD</Label>
        <Input
          id="usd-rate"
          name="rate"
          type="number"
          inputMode="decimal"
          step="0.01"
          defaultValue={String(rate)}
          required
          aria-invalid={state.error ? true : undefined}
          aria-describedby={NOTE_ID}
          className="h-10 w-40"
        />
      </div>
      <Button type="submit" size="lg" disabled={pending}>Save rate</Button>
      <RateNote state={state} />
    </form>
  );
}
