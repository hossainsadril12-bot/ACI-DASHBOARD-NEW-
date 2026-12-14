"use client";

import { useActionState, useState, useTransition } from "react";
import { toast } from "sonner";
import { Eye, EyeOff, MoreHorizontal, Pencil, Trash2 } from "lucide-react";
import { normName } from "@/lib/names-normal";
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

type Competitor = Pick<CatalogCompetitor, "id" | "name" | "names" | "hidden">;
/** What every competitor action needs: the competitor id, its TV category and the business on the page. */
type Fields = { id: string; atlSlug: string; businessSlug: string };

export const MENU_HINTS = {
  rename: "Fix the spelling. Same names merge.",
  hide: "Off the ATL page. Numbers still count.",
  delete: "Only for junk or misread rows.",
} as const;

const fieldsOf = (c: Competitor, atlSlug: string, businessSlug: string): Fields => ({ id: String(c.id), atlSlug, businessSlug });

const HiddenFields = ({ fields }: { fields: Fields }) =>
  Object.entries(fields).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />);

function formOf(fields: Fields, extra: Record<string, string> = {}): FormData {
  const fd = new FormData();
  for (const [k, v] of Object.entries({ ...fields, ...extra })) fd.set(k, v);
  return fd;
}

/** The other competitor of the category a typed name would merge into (any of its spellings), or null. */
export function mergeTarget<T extends Competitor>(siblings: readonly T[], selfId: number, typed: string): T | null {
  const norm = normName(typed);
  if (!norm) return null;
  return siblings.find((c) => c.id !== selfId && c.names.some((n) => normName(n) === norm)) ?? null;
}

type Mode = "rename" | "delete" | null;

/** One competitor's menu: Rename, Hide or Show, Delete, each with its hint. */
export function CompetitorMenu({
  competitor, siblings, atlSlug, businessSlug,
}: { competitor: Competitor; siblings: readonly Competitor[]; atlSlug: string; businessSlug: string }) {
  const [mode, setMode] = useState<Mode>(null);
  const [pending, startTransition] = useTransition();
  const fields = fieldsOf(competitor, atlSlug, businessSlug);
  const close = () => setMode(null);
  const toggleHidden = () =>
    startTransition(async () => {
      const res = await setCompetitorHiddenAction({ error: null }, formOf(fields, { hidden: String(!competitor.hidden) }));
      if (res.error) toast.error(res.error);
    });

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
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
            label={competitor.hidden ? "Show" : "Hide"}
            hint={MENU_HINTS.hide}
            onClick={toggleHidden}
          />
          <MenuItem icon={<Trash2 aria-hidden />} label="Delete" hint={MENU_HINTS.delete} onClick={() => setMode("delete")} destructive />
        </DropdownMenuContent>
      </DropdownMenu>
      <Dialog open={mode !== null} onOpenChange={(open) => { if (!open) close(); }}>
        <DialogContent>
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
function useCompetitorForm(action: (prev: CompetitorState, fd: FormData) => Promise<CompetitorState>, onDone: () => void) {
  return useActionState(async (prev: CompetitorState, fd: FormData) => {
    const res = await action(prev, fd);
    if (res.ok) {
      if (res.message) toast.success(res.message);
      onDone();
    }
    return res;
  }, { error: null });
}

const FormError = ({ error }: { error: string | null }) =>
  error ? <p role="alert" className="text-sm text-red-700 dark:text-red-400">{error}</p> : null;

export function RenameForm({
  competitor, siblings, fields, onDone, initialName,
}: { competitor: Competitor; siblings: readonly Competitor[]; fields: Fields; onDone: () => void; initialName?: string }) {
  const [name, setName] = useState(initialName ?? competitor.name);
  const [state, formAction, pending] = useCompetitorForm(renameCompetitorAction, onDone);
  const target = mergeTarget(siblings, competitor.id, name);
  return (
    <form action={formAction} aria-busy={pending} className="grid gap-5">
      <DialogHeader><DialogTitle>{`Rename ${competitor.name}`}</DialogTitle></DialogHeader>
      <HiddenFields fields={fields} />
      <label className="flex flex-col gap-1.5 font-medium">
        Competitor name
        <Input name="name" value={name} onChange={(e) => setName(e.currentTarget.value)} required maxLength={120} autoComplete="off" />
        <span className="text-xs font-normal text-muted-foreground">
          {target ? `Same name as ${target.name}. They will merge into one.` : MENU_HINTS.rename}
        </span>
      </label>
      <FormError error={state.error} />
      <DialogFooter>
        <DialogClose render={<Button type="button" variant="outline" />}>Cancel</DialogClose>
        <Button type="submit" disabled={pending}>{target ? "Rename and merge" : "Save"}</Button>
      </DialogFooter>
    </form>
  );
}

export function DeleteForm({ competitor, fields, onDone }: { competitor: Competitor; fields: Fields; onDone: () => void }) {
  const [state, formAction, pending] = useCompetitorForm(deleteCompetitorAction, onDone);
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
