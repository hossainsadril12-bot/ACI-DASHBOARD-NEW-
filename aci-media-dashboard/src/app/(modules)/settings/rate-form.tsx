"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { saveUsdRateAction, type RateState } from "./actions";

const NOTE_ID = "usd-rate-note";

/** The action's state plus what was typed and a count of saves, kept on the client only. */
export type RateFormState = RateState & { typed: string; n: number };

/** Wraps the save so the field can show what the admin typed after a refusal. React resets a form after its action
 *  runs, which would put the stored rate back in the field; the count gives the field a new key per save, so it is
 *  drawn again with the right default. The action itself is unchanged. */
export const withTyped = (save: (prev: RateState, fd: FormData) => Promise<RateState>) =>
  async (prev: RateFormState, fd: FormData): Promise<RateFormState> => ({
    ...(await save(prev, fd)),
    typed: String(fd.get("rate") ?? ""),
    n: prev.n + 1,
  });

/** The field after a save: what he typed when it was refused, else the stored rate (the page passes the new one). */
export const rateFieldValue = (state: RateFormState, rate: number) => (state.error ? state.typed : String(rate));

const saveKeepingTyped = withTyped(saveUsdRateAction);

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
  const [state, formAction, pending] = useActionState<RateFormState, FormData>(saveKeepingTyped, { error: null, typed: "", n: 0 });
  return (
    <form action={formAction} data-testid="ds-rate-form" className="flex flex-wrap items-end gap-3" aria-busy={pending}>
      <div className="grid gap-1.5">
        <Label htmlFor="usd-rate">BDT per 1 USD</Label>
        <Input
          key={state.n}
          id="usd-rate"
          name="rate"
          type="number"
          inputMode="decimal"
          step="0.01"
          defaultValue={rateFieldValue(state, rate)}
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
