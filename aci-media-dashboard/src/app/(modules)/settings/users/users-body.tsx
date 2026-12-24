"use client";

import { useId, useOptimistic, useState, useTransition } from "react";
import { toast } from "sonner";
import { KeyRound, MoreHorizontal, Pencil, Plus, Power, Users } from "lucide-react";
import { Switch } from "@base-ui/react/switch";
import type { SectionKey } from "@/auth/sections";
import { EmptyNote } from "@/components/data/empty-state";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";
import { setPersonActiveAction, setRequireSignInAction, type UsersState } from "./actions";
import type { BrandAccess } from "@/store/staff";
import { PasswordForm, PersonForm, type BrandOption, type CatalogOption } from "./person-form";
import { SECTION_LABELS, SIGN_IN_LOCKED } from "./person-input";

// The 7.1 body: the Require sign-in switch and the people. Admin only: the page renders it only for the admin, and
// every action checks the admin again.

/** One person as the page sends it: never the password hash. */
export type PersonRow = {
  id: string;
  name: string;
  role: "editor" | "viewer";
  active: boolean;
  mustChange: boolean;
  sections: SectionKey[];
  businesses: string[] | null;
  brands: BrandAccess;
};

type Mode = { kind: "add" } | { kind: "edit"; person: PersonRow } | { kind: "password"; person: PersonRow } | null;

export const LIMIT_NOTE =
  "While this is off, anyone who is not signed in can read every page, so business and brand limits only hold when Require sign-in is on.";

const ON_TAG = "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200";
const OFF_TAG = "bg-muted text-gray-700 dark:text-foreground";
const MUST_TAG = "bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-200";

const sectionsText = (p: PersonRow) => (p.sections.length === 0 ? "None" : p.sections.map((k) => SECTION_LABELS[k]).join(", "));
const businessesText = (p: PersonRow, catalog: readonly CatalogOption[]) => {
  const mine = p.businesses;
  return mine === null ? "All" : catalog.filter((b) => mine.includes(b.slug)).map((b) => b.name).join(", ") || "None";
};

/** "All brands", "1 brand", "3 brands", or "3 brands + 1 whole business" when some of their businesses have all brands. */
export function brandsText(p: Pick<PersonRow, "businesses" | "brands">): string {
  const lists = p.businesses !== null && p.brands ? p.brands : null;
  if (!lists || Object.keys(lists).length === 0) return "All brands";
  const n = Object.values(lists).reduce((t, ids) => t + ids.length, 0);
  const whole = p.businesses!.filter((s) => !Object.hasOwn(lists, s)).length;
  const brands = `${n} ${n === 1 ? "brand" : "brands"}`;
  return whole === 0 ? brands : `${brands} + ${whole} whole ${whole === 1 ? "business" : "businesses"}`;
}

/** `locked`: the server requires sign-in (signInForced), so the switch shows on and cannot be changed. */
function RequireSignInCard({ on, limited, locked }: { on: boolean; limited: boolean; locked: boolean }) {
  const titleId = useId();
  const aboutId = useId();
  const noteId = useId();
  const [shown, setShown] = useOptimistic(on);
  const [state, setState] = useState<UsersState>({ error: null });
  const [pending, startTransition] = useTransition();
  const change = (next: boolean) =>
    startTransition(async () => {
      setShown(next);
      const fd = new FormData();
      fd.set("on", String(next));
      setState(await setRequireSignInAction(state, fd));
    });

  return (
    <Card data-testid="users-require" className="min-w-0">
      <CardHeader>
        <CardTitle id={titleId}>Require sign-in</CardTitle>
        <CardDescription id={aboutId}>
          {locked ? SIGN_IN_LOCKED : "Off: anyone can read every page without signing in. On: everyone must sign in."}
        </CardDescription>
        <CardAction>
          <div className="flex min-h-10 items-center gap-3">
            <span aria-hidden className="text-sm font-medium text-gray-700 dark:text-foreground">{shown ? "On" : "Off"}</span>
            <Switch.Root
              checked={shown}
              onCheckedChange={change}
              disabled={pending || locked}
              aria-labelledby={titleId}
              aria-describedby={locked ? aboutId : noteId}
              className="relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border border-transparent bg-gray-300 p-0.5 transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50 data-[checked]:bg-primary data-[disabled]:cursor-not-allowed data-[disabled]:opacity-60 dark:bg-input dark:data-[checked]:bg-primary"
            >
              <Switch.Thumb className="block size-5 rounded-full bg-white shadow-sm transition-transform data-[checked]:translate-x-5 dark:bg-foreground dark:data-[checked]:bg-white" />
            </Switch.Root>
          </div>
        </CardAction>
      </CardHeader>
      <CardContent className="space-y-1.5">
        {!on && limited && <p className="text-sm text-amber-800 dark:text-amber-200">{LIMIT_NOTE}</p>}
        <p id={noteId} aria-live="polite" className={cn("text-sm", state.error ? "text-red-700 dark:text-red-400" : "text-emerald-700 dark:text-emerald-400")}>
          {state.error ?? (state.ok ? state.message : null)}
        </p>
      </CardContent>
    </Card>
  );
}

function RowActions({ person, onMode }: { person: PersonRow; onMode: (m: Mode) => void }) {
  const [pending, startTransition] = useTransition();
  const toggle = () =>
    startTransition(async () => {
      const fd = new FormData();
      fd.set("id", person.id);
      fd.set("active", String(!person.active));
      const res = await setPersonActiveAction({ error: null }, fd);
      if (res.error) toast.error(res.error);
      else toast.success(res.message ?? "Saved.");
    });
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={`Actions for ${person.name}`}
        disabled={pending}
        className="inline-grid size-10 place-items-center rounded-lg border border-border bg-card text-gray-600 hover:bg-gray-50 focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none disabled:opacity-60 dark:text-muted-foreground dark:hover:bg-muted"
      >
        <MoreHorizontal className="size-4" aria-hidden />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-52">
        <DropdownMenuItem onClick={() => onMode({ kind: "edit", person })}><Pencil aria-hidden />Edit</DropdownMenuItem>
        <DropdownMenuItem onClick={() => onMode({ kind: "password", person })}><KeyRound aria-hidden />Give a new password</DropdownMenuItem>
        <DropdownMenuItem onClick={toggle}><Power aria-hidden />{person.active ? "Switch off" : "Switch on"}</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

type BodyProps = { people: PersonRow[]; requireSignIn: boolean; signInLocked: boolean; catalog: CatalogOption[]; brandCatalog: BrandOption[] };

export function UsersBody({ people, requireSignIn, signInLocked, catalog, brandCatalog }: BodyProps) {
  const [mode, setMode] = useState<Mode>(null);
  const close = () => setMode(null);

  return (
    <div className="space-y-6">
      <RequireSignInCard on={requireSignIn} limited={people.some((p) => p.businesses !== null)} locked={signInLocked} />

      <Card data-testid="users-people" className="min-w-0">
        <CardHeader>
          <CardTitle>People <span className="font-normal text-gray-400 dark:text-muted-foreground">{people.length}</span></CardTitle>
          <CardDescription>Each person signs in with their staff ID and sees only what you give them.</CardDescription>
          <CardAction>
            <Button type="button" size="lg" onClick={() => setMode({ kind: "add" })}>
              <Plus aria-hidden />
              Add person
            </Button>
          </CardAction>
        </CardHeader>
        <CardContent>
          {people.length === 0 ? (
            <EmptyNote icon={Users}>No people yet. Add the first person.</EmptyNote>
          ) : (
            <div className="overflow-x-auto">
              {/* Phone cards: the name on top, then staff ID, role, sections, businesses, brands, status and the actions. */}
              <Table data-testid="users-table" searchLabel="Search people" phone={{ title: 1, keys: [0, 2, 3, 4, 5, 6, 7] }}>
                <TableHeader>
                  <TableRow>
                    <TableHead>Staff ID</TableHead>
                    <TableHead>Name</TableHead>
                    <TableHead>Role</TableHead>
                    <TableHead>Sections</TableHead>
                    <TableHead>Businesses</TableHead>
                    <TableHead>Brands</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead><span className="sr-only">Actions</span></TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {people.map((p) => (
                    <TableRow key={p.id} className={p.active ? undefined : "text-muted-foreground"}>
                      <TableCell className="font-mono text-xs whitespace-nowrap">{p.id}</TableCell>
                      <TableCell className="min-w-36 font-medium text-foreground">{p.name}</TableCell>
                      <TableCell>{p.role === "editor" ? "Editor" : "Viewer"}</TableCell>
                      <TableCell className="min-w-48 whitespace-normal">{sectionsText(p)}</TableCell>
                      <TableCell className="min-w-36 whitespace-normal">{businessesText(p, catalog)}</TableCell>
                      <TableCell className="min-w-28 whitespace-normal">{brandsText(p)}</TableCell>
                      <TableCell>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Badge className={p.active ? ON_TAG : OFF_TAG}>{p.active ? "On" : "Off"}</Badge>
                          {p.mustChange && <Badge className={MUST_TAG}>Must set password</Badge>}
                        </div>
                      </TableCell>
                      <TableCell className="text-right">
                        <RowActions person={p} onMode={setMode} />
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      <Dialog open={mode !== null} onOpenChange={(open) => { if (!open) close(); }}>
        <DialogContent className="sm:max-w-lg">
          {mode?.kind === "add" && <PersonForm person={null} catalog={catalog} brandCatalog={brandCatalog} onDone={close} />}
          {mode?.kind === "edit" && <PersonForm key={mode.person.id} person={mode.person} catalog={catalog} brandCatalog={brandCatalog} onDone={close} />}
          {mode?.kind === "password" && <PasswordForm person={mode.person} onDone={close} />}
        </DialogContent>
      </Dialog>
    </div>
  );
}
