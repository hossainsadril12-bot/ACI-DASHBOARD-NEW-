"use client";

import { useId, useState, useTransition, type FormEvent, type ReactNode } from "react";
import { toast } from "sonner";
import { SECTION_KEYS } from "@/auth/sections";
import { Button } from "@/components/ui/button";
import { DialogClose, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PasswordInput } from "@/components/ui/password-input";
import { cn } from "@/lib/utils";
import { addPersonAction, editPersonAction, givePasswordAction, type UsersState } from "./actions";
import { SECTION_LABELS, type PersonField } from "./person-input";
import type { PersonRow } from "./users-body";

// The 7.1 dialogs: add or edit a person, and give a new password. Each posts to its admin-only action, which checks
// every value again; a refusal shows under its field (or under the form), the form's live region announces it, focus
// moves to the refused field, and the typed values stay.

export type CatalogOption = { slug: string; name: string; hidden: boolean };

export type BrandOption = { id: number; name: string; businessSlug: string; hidden: boolean };

/** The brands a person can be given in one business: its visible ones, plus any hidden one they already have (kept on save). */
export function brandOptions(catalog: readonly BrandOption[], slug: string, mine: readonly number[]): BrandOption[] {
  return catalog.filter((b) => b.businessSlug === slug && (!b.hidden || mine.includes(b.id)));
}

/** A person's saved brand list for one business, or null for all its brands. */
const savedBrands = (person: PersonRow | null, slug: string): number[] | null =>
  person?.brands && Object.hasOwn(person.brands, slug) ? person.brands[slug] : null;

const ERROR_TEXT = "text-sm text-red-700 dark:text-red-400";
const HINT_TEXT = "text-sm text-muted-foreground";
const TICK = "size-4 shrink-0 accent-primary";
/** A tick box or radio row: the whole line is the target, at least 40px tall. */
const OPTION_ROW = "flex min-h-10 items-start gap-2.5 rounded-md px-2 py-2 text-sm text-foreground hover:bg-gray-50 dark:hover:bg-muted/60";

const ROLES = [
  { value: "viewer", label: "Viewer", line: "Reads the sections you give." },
  { value: "editor", label: "Editor", line: "Also uploads files and enters data in 6 Data Entry." },
] as const;

/** Moves focus to the first input of the refused field (each field's wrapper carries data-field). No field: stays put. */
export function focusField(form: { querySelector(selector: string): { focus(): void } | null }, field: PersonField | undefined) {
  if (!field) return;
  form.querySelector(`[data-field="${field}"] input:not([type="hidden"])`)?.focus();
}

/** Runs an action from a form without React's form reset, so what was typed stays after a refusal. */
function useFormAction(action: (prev: UsersState, fd: FormData) => Promise<UsersState>, onDone: () => void) {
  const [state, setState] = useState<UsersState>({ error: null });
  const [pending, startTransition] = useTransition();
  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    const fd = new FormData(form);
    startTransition(async () => {
      const res = await action(state, fd);
      setState(res);
      if (res.ok) {
        toast.success(res.message ?? "Saved.");
        onDone();
      } else {
        focusField(form, res.field);
      }
    });
  };
  return { state, pending, onSubmit };
}

/** The message under one field, or nothing. */
function FieldError({ id, state, field }: { id: string; state: UsersState; field: PersonField }) {
  if (!state.error || state.field !== field) return null;
  return <p id={id} className={ERROR_TEXT}>{state.error}</p>;
}

/** The form's live region, always in the markup so screen readers hear each refusal. A refusal with no field is seen
 *  here; a field's refusal is seen under the field and only heard here. */
function FormError({ state }: { state: UsersState }) {
  return (
    <p aria-live="polite" className={ERROR_TEXT}>
      {state.error && !state.field ? state.error : null}
      {state.error && state.field ? <span className="sr-only">{state.error}</span> : null}
    </p>
  );
}

function TextField({
  name, label, hint, state, field, password = false, defaultValue, maxLength, autoComplete,
}: {
  name: string; label: string; hint?: string; state: UsersState; field: PersonField; password?: boolean;
  defaultValue?: string; maxLength: number; autoComplete: string;
}) {
  const Box = password ? PasswordInput : Input;
  const id = useId();
  const bad = state.error !== null && state.field === field;
  return (
    <div className="grid gap-1.5" data-field={field}>
      <Label htmlFor={id}>{label}</Label>
      <Box
        id={id} name={name} defaultValue={defaultValue} maxLength={maxLength} autoComplete={autoComplete} required
        aria-invalid={bad || undefined} aria-describedby={cn(hint && `${id}-hint`, bad && `${id}-error`) || undefined}
        className="h-10"
      />
      {hint && <p id={`${id}-hint`} className={HINT_TEXT}>{hint}</p>}
      <FieldError id={`${id}-error`} state={state} field={field} />
    </div>
  );
}

function Group({ legend, hint, state, field, children }: { legend: string; hint?: string; state: UsersState; field: PersonField; children: ReactNode }) {
  const id = useId();
  const bad = state.error !== null && state.field === field;
  return (
    <fieldset className="grid gap-1.5" data-field={field} aria-describedby={cn(hint && `${id}-hint`, bad && `${id}-error`) || undefined}>
      <legend className="mb-1.5 text-sm leading-none font-medium text-foreground">{legend}</legend>
      {hint && <p id={`${id}-hint`} className={cn(HINT_TEXT, "-mt-0.5 mb-1")}>{hint}</p>}
      {children}
      <FieldError id={`${id}-error`} state={state} field={field} />
    </fieldset>
  );
}

/** The businesses a person can be given: the visible ones, plus any hidden one they already have (kept on save). */
function businessOptions(catalog: readonly CatalogOption[], mine: readonly string[] | null) {
  return catalog.filter((b) => !b.hidden || (mine ?? []).includes(b.slug));
}

/** Under one ticked business: All brands, or tick boxes of its brands. Nothing when the business has no brands yet
 *  (then it has all its brands). */
function BrandPicker({ business, options, saved, errorId }: { business: CatalogOption; options: readonly BrandOption[]; saved: readonly number[] | null; errorId?: string }) {
  const [some, setSome] = useState(saved !== null);
  if (options.length === 0) return null;
  return (
    <div role="group" aria-label={`Brands for ${business.name}`} aria-describedby={errorId} data-field="brands" className="mb-1 ml-8 grid gap-0.5 border-l border-border pl-3 dark:border-input">
      <div className="flex flex-wrap gap-x-2">
        {(["all", "some"] as const).map((v) => (
          <label key={v} className={cn(OPTION_ROW, "items-center")}>
            <input type="radio" name={`brands-${business.slug}`} value={v} checked={(v === "some") === some} onChange={() => setSome(v === "some")} className={TICK} />
            <span>{v === "all" ? "All brands" : "Some brands"}</span>
          </label>
        ))}
      </div>
      {some && (
        <div className="grid gap-x-2 sm:grid-cols-2">
          {options.map((o) => (
            <label key={o.id} className={cn(OPTION_ROW, "items-center")}>
              <input type="checkbox" name="brand" value={`${business.slug}:${o.id}`} defaultChecked={saved?.includes(o.id) ?? false} className={TICK} />
              <span className="min-w-0 break-words">{o.name}{o.hidden && <span className="text-muted-foreground"> (hidden)</span>}</span>
            </label>
          ))}
        </div>
      )}
    </div>
  );
}

/** Add (staff ID and first password too) or edit (the staff ID is fixed) one person. */
export function PersonForm({ person, catalog, brandCatalog, onDone }: { person: PersonRow | null; catalog: readonly CatalogOption[]; brandCatalog: readonly BrandOption[]; onDone: () => void }) {
  const adding = person === null;
  const { state, pending, onSubmit } = useFormAction(adding ? addPersonAction : editPersonAction, onDone);

  return (
    <form onSubmit={onSubmit} aria-busy={pending} className="grid gap-5" noValidate>
      <DialogHeader>
        <DialogTitle>{adding ? "Add person" : `Edit ${person.name}`}</DialogTitle>
        <DialogDescription>
          {adding ? "They sign in with this staff ID and set their own password the first time." : `Staff ID ${person.id}`}
        </DialogDescription>
      </DialogHeader>
      {!adding && <input type="hidden" name="id" value={person.id} />}
      <PersonFields person={person} catalog={catalog} brandCatalog={brandCatalog} state={state} />
      <DialogFooter>
        <DialogClose render={<Button type="button" variant="outline" size="lg" />}>Cancel</DialogClose>
        <Button type="submit" size="lg" disabled={pending}>{adding ? "Add person" : "Save"}</Button>
      </DialogFooter>
    </form>
  );
}

/** The person form's fields and its live region, for one refusal state. */
export function PersonFields({ person, catalog, brandCatalog, state }: { person: PersonRow | null; catalog: readonly CatalogOption[]; brandCatalog: readonly BrandOption[]; state: UsersState }) {
  const adding = person === null;
  const [some, setSome] = useState(person?.businesses != null);
  const [ticked, setTicked] = useState<readonly string[]>(person?.businesses ?? []);
  const tick = (slug: string, on: boolean) => setTicked((t) => (on ? [...t, slug] : t.filter((x) => x !== slug)));
  const brandsErrorId = useId();
  const brandsBad = state.error !== null && state.field === "brands";
  const options = businessOptions(catalog, person?.businesses ?? null);

  return (
    <>
      <div className="-mx-6 grid max-h-[min(60vh,36rem)] gap-5 overflow-y-auto px-6">
        {adding && (
          <TextField name="id" label="Staff ID" hint="2 to 40 letters, digits, dots, dashes or underscores." state={state} field="id" maxLength={40} autoComplete="off" />
        )}
        <TextField name="name" label="Name" state={state} field="name" defaultValue={person?.name} maxLength={80} autoComplete="off" />
        {adding && (
          <TextField name="password" label="First password" password hint="At least 12 characters. Give it to them in person." state={state} field="password" maxLength={200} autoComplete="new-password" />
        )}

        <Group legend="Role" hint="Editors upload whole files, for every business." state={state} field="role">
          <div className="grid gap-1 sm:grid-cols-2">
            {ROLES.map((r) => (
              <label key={r.value} className={OPTION_ROW}>
                <input type="radio" name="role" value={r.value} defaultChecked={(person?.role ?? "viewer") === r.value} className={cn(TICK, "mt-0.5")} />
                <span className="min-w-0">
                  <span className="block font-medium">{r.label}</span>
                  <span className="block text-muted-foreground">{r.line}</span>
                </span>
              </label>
            ))}
          </div>
        </Group>

        <Group legend="Sections" hint="Channel Wise Spend and Plan are not split by business or brand." state={state} field="sections">
          <div className="grid gap-x-2 sm:grid-cols-2">
            {SECTION_KEYS.map((k) => (
              <label key={k} className={cn(OPTION_ROW, "items-center")}>
                <input type="checkbox" name="sections" value={k} defaultChecked={person?.sections.includes(k) ?? false} className={TICK} />
                <span className="min-w-0">{SECTION_LABELS[k]}</span>
              </label>
            ))}
          </div>
        </Group>

        <Group legend="Businesses" hint={some ? "Under each business you tick, keep All brands or pick some." : undefined} state={state} field="businesses">
          <div className="grid gap-1 sm:grid-cols-2">
            {[{ value: "all", label: "All businesses" }, { value: "some", label: "Some businesses" }].map((o) => (
              <label key={o.value} className={cn(OPTION_ROW, "items-center")}>
                <input type="radio" name="access" value={o.value} checked={(o.value === "some") === some} onChange={() => setSome(o.value === "some")} className={TICK} />
                <span>{o.label}</span>
              </label>
            ))}
          </div>
          {some && (
            options.length === 0 ? (
              <p className={HINT_TEXT}>No businesses yet. Add them in 6.4 Businesses &amp; Brands.</p>
            ) : (
              <div className="grid gap-0.5 rounded-md border border-border p-1 dark:border-input">
                {options.map((b) => {
                  const on = ticked.includes(b.slug);
                  const saved = savedBrands(person, b.slug);
                  return (
                    <div key={b.slug} className="grid">
                      <label className={cn(OPTION_ROW, "items-center")}>
                        <input type="checkbox" name="businesses" value={b.slug} checked={on} onChange={(e) => tick(b.slug, e.currentTarget.checked)} className={TICK} />
                        <span className="min-w-0 break-words">{b.name}{b.hidden && <span className="text-muted-foreground"> (hidden)</span>}</span>
                      </label>
                      {on && <BrandPicker business={b} options={brandOptions(brandCatalog, b.slug, saved ?? [])} saved={saved} errorId={brandsBad ? brandsErrorId : undefined} />}
                    </div>
                  );
                })}
              </div>
            )
          )}
          <FieldError id={brandsErrorId} state={state} field="brands" />
        </Group>
      </div>
      <FormError state={state} />
    </>
  );
}

/** Give a new password: the person must set their own at next sign-in, and is signed out now. */
export function PasswordForm({ person, onDone }: { person: PersonRow; onDone: () => void }) {
  const { state, pending, onSubmit } = useFormAction(givePasswordAction, onDone);
  return (
    <form onSubmit={onSubmit} aria-busy={pending} className="grid gap-5" noValidate>
      <DialogHeader>
        <DialogTitle>Give a new password</DialogTitle>
        <DialogDescription>{`For ${person.name} (${person.id}). They are signed out and set their own at next sign-in.`}</DialogDescription>
      </DialogHeader>
      <input type="hidden" name="id" value={person.id} />
      <PasswordFields state={state} />
      <DialogFooter>
        <DialogClose render={<Button type="button" variant="outline" size="lg" />}>Cancel</DialogClose>
        <Button type="submit" size="lg" disabled={pending}>Give password</Button>
      </DialogFooter>
    </form>
  );
}

/** The new password field and the form's live region. */
export function PasswordFields({ state }: { state: UsersState }) {
  return (
    <>
      <TextField name="password" label="New password" password hint="At least 12 characters." state={state} field="password" maxLength={200} autoComplete="new-password" />
      <FormError state={state} />
    </>
  );
}
