"use client";

import { useActionState, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { Eye, EyeOff, MoreHorizontal, Pencil, Trash2 } from "lucide-react";
import { normName } from "@/lib/names-normal";
import { cn } from "@/lib/utils";
import type { CatalogCompetitor } from "@/store/catalog";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import {
  deleteCompetitorAction, renameCompetitorAction, restoreCompetitorAction, setCompetitorHiddenAction, type CompetitorState,
} from "./actions";

// Admin only: the page renders these only for the admin, and every action checks the admin, the competitor's TV
// category and the category's business again.

type Competitor = Pick<CatalogCompetitor, "id" | "name" | "names" | "hidden" | "skippedAt">;
/** What every competitor action needs: the competitor id, its TV category and the business on the page. */
type Fields = { id: string; atlSlug: string; businessSlug: string };

export const MENU_HINTS = {
  rename: "Fix the spelling. Same names merge.",
  hide: "Off the ATL page. Numbers still count.",
  show: "Back on the ATL page.",
  delete: "Only for junk or misread rows.",
} as const;

/** The Hide menu item: Hide on a shown competitor, Show (with its own hint) on a hidden one. */
export const hideItem = (hidden: boolean) =>
  hidden ? { label: "Show", hint: MENU_HINTS.show } : { label: "Hide", hint: MENU_HINTS.hide };

/** What the list's polite live region says after a Hide or Show from the menu (no toast, as the spec asks). */
export const hiddenLine = (name: string, hidden: boolean) => `"${name}" ${hidden ? "hidden" : "shown"}.`;

/**
 * Where a Rename or Delete dialog sends focus when it closes: the row's menu button (Cancel, or a plain rename), or the
 * category's button once the row is gone (Delete, or a merge). `true` (Base UI's own default) when that one is missing.
 */
export function dialogReturnFocus<E>(gone: boolean, trigger: E | null, home: E | null): E | true {
  return (gone ? home : trigger) ?? true;
}

const fieldsOf = (c: Competitor, atlSlug: string, businessSlug: string): Fields => ({ id: String(c.id), atlSlug, businessSlug });

const HiddenFields = ({ fields }: { fields: Fields }) =>
  Object.entries(fields).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />);

function formOf(fields: Fields, extra: Record<string, string> = {}): FormData {
  const fd = new FormData();
  for (const [k, v] of Object.entries({ ...fields, ...extra })) fd.set(k, v);
  return fd;
}

/**
 * The other competitor of the category a typed name would land on (any of its spellings), or null. `siblings` holds
 * the category's skipped competitors too: a name of one of those is refused, not merged (see renameView).
 */
export function mergeTarget<T extends Competitor>(siblings: readonly T[], selfId: number, typed: string): T | null {
  const norm = normName(typed);
  if (!norm) return null;
  return siblings.find((c) => c.id !== selfId && c.names.some((n) => normName(n) === norm)) ?? null;
}

export const DELETED_NAME_HINT = "That name was deleted. Restore it first.";

/** The rename dialog for a typed name: its hint, its button, and whether Save is blocked (a deleted name; the store refuses it too). */
export function renameView(siblings: readonly Competitor[], selfId: number, typed: string): { hint: string; submit: string; blocked: boolean } {
  const target = mergeTarget(siblings, selfId, typed);
  if (target?.skippedAt) return { hint: DELETED_NAME_HINT, submit: "Save", blocked: true };
  if (target) return { hint: `Same name as ${target.name}. They will merge into one.`, submit: "Rename and merge", blocked: false };
  return { hint: MENU_HINTS.rename, submit: "Save", blocked: false };
}

type Mode = "rename" | "delete" | null;

/**
 * One competitor's menu: Rename, Hide or Show, Delete, each with its hint. `siblings`: the category's other competitors,
 * skipped ones included. `home`: the category's button, which takes focus once this row is gone. `announce`: the list's
 * polite live region.
 */
export function CompetitorMenu({
  competitor, siblings, atlSlug, businessSlug, home, announce,
}: {
  competitor: Competitor; siblings: readonly Competitor[]; atlSlug: string; businessSlug: string;
  home: () => HTMLElement | null; announce: (line: string) => void;
}) {
  const [mode, setMode] = useState<Mode>(null);
  const [pending, startTransition] = useTransition();
  const triggerRef = useRef<HTMLButtonElement>(null);
  // Set when a Delete or a merge went through: this row (and its menu button) is about to go.
  const gone = useRef(false);
  const fields = fieldsOf(competitor, atlSlug, businessSlug);
  const close = (wasGone = false) => {
    gone.current = wasGone;
    setMode(null);
  };
  const item = hideItem(competitor.hidden);
  const toggleHidden = () =>
    startTransition(async () => {
      const hidden = !competitor.hidden;
      const res = await setCompetitorHiddenAction({ error: null }, formOf(fields, { hidden: String(hidden) }));
      if (res.error) toast.error(res.error);
      else announce(hiddenLine(competitor.name, hidden));
    });

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          ref={triggerRef}
          aria-label={`Actions for ${competitor.name}`}
          disabled={pending}
          className="inline-grid size-8 place-items-center rounded-lg text-muted-foreground hover:bg-accent hover:text-accent-foreground focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none disabled:opacity-60 max-sm:size-11"
        >
          <MoreHorizontal className="size-4" aria-hidden />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-64">
          <MenuItem icon={<Pencil aria-hidden />} label="Rename" hint={MENU_HINTS.rename} onClick={() => setMode("rename")} />
          <MenuItem
            icon={competitor.hidden ? <Eye aria-hidden /> : <EyeOff aria-hidden />}
            label={item.label}
            hint={item.hint}
            onClick={toggleHidden}
          />
          <MenuItem icon={<Trash2 aria-hidden />} label="Delete" hint={MENU_HINTS.delete} onClick={() => setMode("delete")} destructive />
        </DropdownMenuContent>
      </DropdownMenu>
      <Dialog open={mode !== null} onOpenChange={(open) => { if (!open) close(); }}>
        {/* Read when the dialog closes or unmounts with its row, so a Delete or merge lands on the category's button. */}
        <DialogContent finalFocus={() => dialogReturnFocus<HTMLElement>(gone.current, triggerRef.current, home())}>
          {mode === "rename" && <RenameForm competitor={competitor} siblings={siblings} fields={fields} onDone={close} />}
          {mode === "delete" && <DeleteForm competitor={competitor} fields={fields} onDone={close} />}
        </DialogContent>
      </Dialog>
    </>
  );
}

function MenuItem({
  icon, label, hint, onClick, destructive = false,
}: { icon: React.ReactNode; label: string; hint: string; onClick: () => void; destructive?: boolean }) {
  return (
    <DropdownMenuItem onClick={onClick} variant={destructive ? "destructive" : "default"} className="items-start py-2 [&>svg]:mt-0.5">
      {icon}
      <span className="flex flex-col gap-0.5">
        <span className="font-medium">{label}</span>
        <span className="text-xs font-normal text-muted-foreground">{hint}</span>
      </span>
    </DropdownMenuItem>
  );
}

/** Calls a competitor action from a form; toasts its message and closes on success, shows the refusal in the form. */
function useCompetitorForm(action: (prev: CompetitorState, fd: FormData) => Promise<CompetitorState>, onDone: (fd: FormData) => void) {
  return useActionState(async (prev: CompetitorState, fd: FormData) => {
    const res = await action(prev, fd);
    if (res.ok) {
      if (res.message) toast.success(res.message);
      onDone(fd);
    }
    return res;
  }, { error: null });
}

const FormError = ({ error }: { error: string | null }) =>
  error ? <p role="alert" className="text-sm text-red-700 dark:text-red-400">{error}</p> : null;

/** `onDone(gone)`: gone when the rename merged this competitor into another, so its row is about to go. */
export function RenameForm({
  competitor, siblings, fields, onDone,
}: { competitor: Competitor; siblings: readonly Competitor[]; fields: Fields; onDone: (gone: boolean) => void }) {
  const [name, setName] = useState(competitor.name);
  const [state, formAction, pending] = useCompetitorForm(renameCompetitorAction, (fd) => {
    const typed = fd.get("name");
    onDone(typeof typed === "string" && mergeTarget(siblings, competitor.id, typed) !== null);
  });
  const view = renameView(siblings, competitor.id, name);
  return (
    <form action={formAction} aria-busy={pending} className="grid gap-5">
      <DialogHeader><DialogTitle>{`Rename ${competitor.name}`}</DialogTitle></DialogHeader>
      <HiddenFields fields={fields} />
      <label className="flex flex-col gap-1.5 font-medium">
        Competitor name
        <Input name="name" value={name} onChange={(e) => setName(e.currentTarget.value)} required maxLength={120} autoComplete="off" />
        <span aria-live="polite" className={cn("text-xs font-normal", view.blocked ? "text-red-700 dark:text-red-400" : "text-muted-foreground")}>
          {view.hint}
        </span>
      </label>
      <FormError error={state.error} />
      <DialogFooter>
        <DialogClose render={<Button type="button" variant="outline" />}>Cancel</DialogClose>
        <Button type="submit" disabled={pending || view.blocked}>{view.submit}</Button>
      </DialogFooter>
    </form>
  );
}

/** `onDone(gone)`: gone after a Delete, so the row is about to go. */
export function DeleteForm({ competitor, fields, onDone }: { competitor: Competitor; fields: Fields; onDone: (gone: boolean) => void }) {
  const [state, formAction, pending] = useCompetitorForm(deleteCompetitorAction, () => onDone(true));
  return (
    <form action={formAction} aria-busy={pending} className="grid gap-5">
      <DialogHeader>
        <DialogTitle>{`Delete the "${competitor.name}" row?`}</DialogTitle>
        <DialogDescription>Use this only for junk or misread rows. Only want it off the ATL page? Use Hide instead.</DialogDescription>
      </DialogHeader>
      <HiddenFields fields={fields} />
      <FormError error={state.error} />
      <DialogFooter>
        <DialogClose render={<Button type="button" variant="outline" />}>Cancel</DialogClose>
        <Button type="submit" variant="destructive" disabled={pending}>Delete</Button>
      </DialogFooter>
    </form>
  );
}

/** Restore on the Skipped names card: brings the name and its numbers back straight away. */
export function RestoreButton({ competitor, atlSlug, businessSlug }: { competitor: Competitor; atlSlug: string; businessSlug: string }) {
  const [pending, startTransition] = useTransition();
  const restore = () =>
    startTransition(async () => {
      const res = await restoreCompetitorAction({ error: null }, formOf(fieldsOf(competitor, atlSlug, businessSlug)));
      if (res.error) toast.error(res.error);
      else if (res.message) toast.success(res.message);
    });
  return (
    <Button type="button" size="sm" variant="outline" disabled={pending} onClick={restore} aria-label={`Restore ${competitor.name}`}>
      Restore
    </Button>
  );
}
