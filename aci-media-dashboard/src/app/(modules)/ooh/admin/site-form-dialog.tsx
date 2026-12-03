"use client";

import { useEffect, useRef, useState, type ComponentProps } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ImagePlus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ValidationError } from "@/lib/errors";
import { TRY_AGAIN } from "@/lib/messages";
import { brandParts } from "@/lib/ooh/business";
import { MAX_PHOTOS, NO_SUCH_SITE, TOO_MANY_PHOTOS } from "@/lib/ooh/edits";
import type { OohSite } from "@/lib/ooh/site";
import { normName } from "@/lib/names-normal";
import { cn } from "@/lib/utils";
import type { NewBrand } from "@/server/ooh-sites";
import { saveOohSiteAction } from "../actions";
import { shrinkPhoto } from "../photo-shrink";
import { photoUrl } from "../site-dialog";
import { useOohAdmin, type OohAdmin } from "./admin-context";
import { BrandPicks, picksFor } from "./brand-picks";
import { postForm, safeAction } from "./requests";
import { SaveError } from "./save-error";
import {
  EMPTY_FORM, clearedErrors, fieldOfMessage, firstInvalid, formFromSite, formView, readForm, reloadStep, splitLatLng, versionAhead,
  type FieldErrors, type FieldKey, type FormValues, type ReloadState,
} from "./site-form-values";

// Add billboard and Edit: every field of one site. A saved Add turns into Edit for the new site, so its photos can go on
// straight away. Edit shows the photos (upload, remove) and Delete site, which asks first. Every write sends the version
// the page showed; after a stale refusal, Reload refills the form from the refreshed site.

type Busy = "save" | "delete" | "photo" | null;

export function SiteFormDialog({ siteId, focusPhotos = false, awaitVersion, onClose }: {
  siteId: string | null; focusPhotos?: boolean; awaitVersion?: number; onClose(): void;
}) {
  const admin = useOohAdmin();
  const page = admin?.pageVersionId ?? null;
  // Captured once, at open: a write this page made just before (a pin, an earlier save) whose refresh has not landed. The
  // form waits for it. Only at open, so a photo upload inside the open form never swaps the form for the skeleton.
  const [ahead] = useState(() => versionAhead(admin?.baseVersionId ?? null, page));
  const [reload, setReload] = useState<ReloadState>({ gen: 0, awaiting: null });
  const next = reloadStep(reload, page);
  if (next !== reload) setReload(next); // the refreshed sites are here: remount the form from them
  const site = admin && siteId ? admin.sites.find((s) => s.id === siteId) ?? null : null;
  const view = formView({ siteId, found: !!site, pageVersion: page, awaitVersion: awaitVersion ?? ahead });

  useEffect(() => {
    if (view !== "gone") return;
    toast.error(NO_SUCH_SITE); // deleted elsewhere, found on open or after Reload
    onClose();
  }, [view, onClose]);

  if (!admin || view === "gone") return null;
  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-2xl">
        {view === "loading" ? <FormSkeleton /> : (
          <SiteForm key={`${siteId ?? "new"}:${reload.gen}`} admin={admin} site={site} focusPhotos={focusPhotos} onClose={onClose}
            onReload={() => setReload((r) => ({ ...r, awaiting: page }))} />
        )}
      </DialogContent>
    </Dialog>
  );
}

/** While the page's refresh brings the latest version of the site (or a just-added one): the form's shape, no spinner. */
function FormSkeleton() {
  return (
    <div className="grid gap-4" aria-busy="true">
      <DialogHeader>
        <DialogTitle>Edit billboard</DialogTitle>
        <DialogDescription>Loading the latest…</DialogDescription>
      </DialogHeader>
      <div className="grid grid-cols-6 gap-4">
        {[2, 4, 3, 3, 3, 3].map((span, i) => (
          <div key={i} className={cn("col-span-6 grid gap-1.5", span === 2 ? "sm:col-span-2" : span === 4 ? "sm:col-span-4" : "sm:col-span-3")}>
            <div className="h-3.5 w-20 animate-pulse rounded bg-muted" />
            <div className="h-9 animate-pulse rounded-lg bg-muted" />
          </div>
        ))}
      </div>
    </div>
  );
}

export function SiteForm({ admin, site, focusPhotos, onClose, onReload }: {
  admin: OohAdmin; site: OohSite | null; focusPhotos: boolean; onClose(): void; onReload(): void;
}) {
  const router = useRouter();
  const [values, setValues] = useState<FormValues>(() => (site ? formFromSite(site) : EMPTY_FORM));
  const [errors, setErrors] = useState<FieldErrors>({});
  const [error, setError] = useState<string | null>(null);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [picks, setPicks] = useState<NewBrand[]>([]);
  const [busy, setBusy] = useState<Busy>(null);
  const [confirming, setConfirming] = useState(false);

  const hasBrand = values.brand.trim() !== "";
  const business = hasBrand ? admin.businessOf(values.brand) : null;
  const unknown = brandParts(values.brand).filter((p, i, all) => !admin.brands.has(normName(p)) && all.findIndex((q) => normName(q) === normName(p)) === i);
  const set = (k: FieldKey) => (e: { target: { value: string } }) => {
    setValues((v) => ({ ...v, [k]: e.target.value }));
    setErrors((x) => clearedErrors(x, k));
  };
  const showErrors = (x: FieldErrors) => {
    setErrors(x);
    const k = firstInvalid(x);
    if (k) requestAnimationFrame(() => document.getElementById(`ooh-site-${k}`)?.focus());
  };
  /** A refused write: under its field when it names one, else for the whole form. A new message replaces the photo one. */
  const refused = (message: string) => {
    setPhotoError(null);
    const field = fieldOfMessage(message);
    if (field) showErrors({ [field]: message });
    else setError(message);
  };
  const reloadNow = () => {
    setError(null);
    setPhotoError(null);
    onReload();
  };

  async function save() {
    setError(null);
    const r = readForm(values);
    if (!r.ok) return showErrors(r.errors);
    setErrors({});
    setBusy("save");
    const newBrands = picksFor(picks, unknown);
    const base = admin.baseVersionId;
    try {
      const res = await safeAction(() => saveOohSiteAction(site
        ? { op: "edit", baseVersionId: base, siteId: site.id, fields: r.fields, newBrands }
        : { op: "add", baseVersionId: base, fields: r.fields, newBrands }));
      if (res.error !== null) return refused(res.error);
      if (res.versionId) admin.noteVersion(res.versionId);
      router.refresh();
      if (!site && res.siteId) {
        toast.success(`Added ${r.fields.location}.`);
        admin.open({ kind: "edit", siteId: res.siteId, photos: true, awaitVersion: res.versionId }); // photos straight away
        return;
      }
      toast.success(site ? `Saved ${r.fields.location}.` : `Added ${r.fields.location}.`);
      onClose();
    } finally {
      setBusy(null);
    }
  }

  async function remove() {
    if (!site) return;
    setBusy("delete");
    try {
      const res = await safeAction(() => saveOohSiteAction({ op: "delete", baseVersionId: admin.baseVersionId, siteId: site.id }));
      setConfirming(false);
      if (res.error !== null) return refused(res.error);
      if (res.versionId) admin.noteVersion(res.versionId);
      toast.success(`Deleted ${site.location}.`);
      router.refresh();
      onClose();
    } finally {
      setBusy(null);
    }
  }

  const field = (k: FieldKey, label: string, className: string, props: ComponentProps<"input"> = {}) => (
    <Field id={`ooh-site-${k}`} label={label} error={errors[k]} className={className}
      input={{ value: values[k], onChange: set(k), disabled: !!busy, autoComplete: "off", ...props }} />
  );

  return (
    <>
      <DialogHeader>
        <DialogTitle>{site ? "Edit billboard" : "Add billboard"}</DialogTitle>
        <DialogDescription className={cn(site && "break-words")}>{site ? site.location : "A new billboard site. Its photos can go on once it is saved."}</DialogDescription>
      </DialogHeader>
      <form id="ooh-site-form" noValidate className="grid grid-cols-6 gap-x-4 gap-y-4" onSubmit={(e) => { e.preventDefault(); void save(); }}>
        {field("sl", "SL", "col-span-6 sm:col-span-2", { inputMode: "numeric" })}
        <div className="col-span-6 grid content-start gap-1.5 sm:col-span-4">
          <Field id="ooh-site-brand" label="Brand" error={errors.brand}
            input={{ value: values.brand, onChange: set("brand"), disabled: !!busy, autoComplete: "off", ...(hasBrand ? { "aria-describedby": "ooh-site-business" } : {}) }} />
          {hasBrand && (
            <p id="ooh-site-business" className={cn("text-xs", business ? "text-muted-foreground" : "text-amber-800 dark:text-amber-300")} data-testid="ooh-site-business">
              {business ? <>Business: <span className="font-medium text-foreground">{business}</span></> : "Business: not on your list"}
            </p>
          )}
        </div>
        {field("location", "Location*", "col-span-6 sm:col-span-3", { required: true, "aria-required": true })}
        {field("city", "City / district", "col-span-6 sm:col-span-3")}
        {field("size", "Size / format", "col-span-6 sm:col-span-3")}
        {field("vendor", "Vendor", "col-span-6 sm:col-span-3")}
        {/* A full row each on a phone, so the date text is never cut; a third each from sm. */}
        {field("start", "Start", "col-span-6 sm:col-span-2", { type: "date", className: "dark:[color-scheme:dark]" })}
        {field("end", "End", "col-span-6 sm:col-span-2", { type: "date", className: "dark:[color-scheme:dark]" })}
        {field("cost", "Cost (BDT)", "col-span-6 sm:col-span-2", { inputMode: "decimal", className: "tabular-nums" })}
        <fieldset className="col-span-6 grid grid-cols-2 gap-x-4 gap-y-1.5">
          <legend className="sr-only">Map position</legend>
          {field("lat", "Latitude", "col-span-1", {
            inputMode: "decimal", className: "tabular-nums", "aria-describedby": "ooh-site-tip",
            onPaste: (e) => {
              const both = splitLatLng(e.clipboardData.getData("text"));
              if (!both) return;
              e.preventDefault();
              setValues((v) => ({ ...v, ...both }));
              setErrors((x) => clearedErrors(x, "lat"));
            },
          })}
          {field("lng", "Longitude", "col-span-1", { inputMode: "decimal", className: "tabular-nums", "aria-describedby": "ooh-site-tip" })}
          <p id="ooh-site-tip" className="col-span-2 pt-1 text-xs text-muted-foreground">
            Tip: in Google Maps, right-click the billboard&apos;s spot and click the numbers at the top to copy them. Paste them into Latitude and both boxes fill in.
          </p>
        </fieldset>
        <div className="col-span-6">
          <BrandPicks names={unknown} businesses={admin.businesses} picks={picks} onChange={setPicks} disabled={!!busy} />
        </div>
      </form>
      {site && (
        <Photos admin={admin} site={site} busy={busy} setBusy={setBusy} autoFocus={focusPhotos} error={photoError}
          onError={(m) => { setError(null); setPhotoError(m); }} onReload={reloadNow} />
      )}
      <SaveError error={error} onReload={reloadNow} />
      <DialogFooter className="sm:items-center">
        {site && (
          // red-300 in dark mode: the variant's red-400-like text is 4.3:1 on its tint, under 4.5:1.
          <Button type="button" variant="destructive" className="sm:mr-auto dark:text-red-300" disabled={!!busy} onClick={() => setConfirming(true)}>Delete site</Button>
        )}
        <DialogClose render={<Button type="button" variant="outline" disabled={!!busy} />}>Cancel</DialogClose>
        <Button type="submit" form="ooh-site-form" disabled={!!busy}>{busy === "save" ? "Saving…" : "Save"}</Button>
      </DialogFooter>
      {site && (
        <Dialog open={confirming} onOpenChange={(o) => { if (!busy) setConfirming(o); }}>
          <DialogContent showCloseButton={false}>
            <DeleteConfirmBody location={site.location} busy={busy === "delete"} onDelete={remove} />
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}

/** The confirm before Delete site, with the exact words. */
export function DeleteConfirmBody({ location, busy, onDelete }: { location: string; busy: boolean; onDelete(): void }) {
  return (
    <>
      <DialogHeader>
        <DialogTitle>Delete site</DialogTitle>
        <DialogDescription className="break-words text-foreground">{`Delete ${location}? You can restore it from Upload History.`}</DialogDescription>
      </DialogHeader>
      <DialogFooter>
        <DialogClose render={<Button type="button" variant="outline" disabled={busy} />}>Cancel</DialogClose>
        <Button type="button" disabled={busy} onClick={onDelete}
          className="bg-red-600 text-white hover:bg-red-700 dark:bg-red-600 dark:text-white dark:hover:bg-red-500">
          {busy ? "Deleting…" : "Delete"}
        </Button>
      </DialogFooter>
    </>
  );
}

/** A labelled box; its error sits under it, and the box points at the error (and at any description it was given). */
export function Field({ id, label, error, className, input }: {
  id: string; label: string; error?: string; className?: string; input: ComponentProps<"input">;
}) {
  const described = [input["aria-describedby"], error ? `${id}-error` : null].filter(Boolean).join(" ") || undefined;
  return (
    <div className={cn("grid content-start gap-1.5", className)}>
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} {...input} aria-invalid={error ? true : undefined} aria-describedby={described} />
      {error && <p id={`${id}-error`} className="text-xs text-red-700 dark:text-red-400">{error}</p>}
    </div>
  );
}

/** The site's photos as 96 × 68 thumbnails, each with ×; Upload photo shrinks the picked photo in the browser first. */
function Photos({ admin, site, busy, setBusy, autoFocus, error, onError, onReload }: {
  admin: OohAdmin; site: OohSite; busy: Busy; setBusy(b: Busy): void; autoFocus: boolean;
  error: string | null; onError(m: string | null): void; onReload(): void;
}) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [photos, setPhotos] = useState(site.photos);
  const full = photos.length >= MAX_PHOTOS;

  async function upload(file: File | undefined) {
    if (input.current) input.current.value = "";
    if (!file) return;
    onError(null);
    setBusy("photo");
    try {
      const blob = await shrinkPhoto(file);
      const fd = new FormData();
      fd.append("siteId", site.id);
      fd.append("baseVersionId", admin.baseVersionId === null ? "" : String(admin.baseVersionId));
      fd.append("photo", blob, "photo.jpg");
      const r = await postForm<{ versionId: number; photoId: string }>("/api/ooh/photos", fd);
      if (r.error !== null) return onError(r.error);
      admin.noteVersion(r.versionId);
      setPhotos((p) => [...p, r.photoId]);
      router.refresh();
    } catch (e) {
      onError(e instanceof ValidationError ? e.message : TRY_AGAIN); // our refusals as written; anything else generic
    } finally {
      setBusy(null);
    }
  }

  async function removePhoto(photoId: string) {
    onError(null);
    setBusy("photo");
    try {
      const res = await safeAction(() => saveOohSiteAction({ op: "removePhoto", baseVersionId: admin.baseVersionId, siteId: site.id, photoId }));
      if (res.error !== null) return onError(res.error);
      if (res.versionId) admin.noteVersion(res.versionId);
      setPhotos((p) => p.filter((x) => x !== photoId));
      router.refresh();
    } finally {
      setBusy(null);
    }
  }

  return (
    <section className="space-y-2 border-t border-border pt-4" aria-labelledby="ooh-site-photos" data-testid="ooh-site-photos">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id="ooh-site-photos" className="text-sm font-medium text-foreground">
          Photos <span className="font-normal text-muted-foreground tabular-nums">{`${photos.length} of ${MAX_PHOTOS}`}</span>
        </h3>
        <Button type="button" size="sm" variant="outline" disabled={!!busy || full} autoFocus={autoFocus} onClick={() => input.current?.click()}>
          <ImagePlus aria-hidden />{busy === "photo" ? "Uploading…" : "Upload photo"}
        </Button>
        <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" tabIndex={-1} aria-label="Choose a photo"
          onChange={(e) => void upload(e.target.files?.[0])} />
      </div>
      {photos.length ? (
        <ul className="flex flex-wrap gap-2">
          {photos.map((p, i) => (
            <li key={p} className="relative">
              {/* eslint-disable-next-line @next/next/no-img-element -- served by our own route */}
              <img src={photoUrl(p)} alt={`Photo ${i + 1} of ${site.location}`} className="h-[68px] w-24 rounded-md bg-muted object-cover ring-1 ring-border" />
              <button type="button" disabled={!!busy} onClick={() => void removePhoto(p)} aria-label={`Remove photo ${i + 1}`}
                className="absolute -top-1.5 -right-1.5 grid size-5 place-items-center rounded-full bg-card text-foreground shadow-xs ring-1 ring-border hover:bg-red-50 hover:text-red-700 focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none disabled:opacity-50 dark:hover:bg-red-950/60 dark:hover:text-red-300">
                <X className="size-3" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="flex h-[68px] items-center justify-center rounded-md border border-dashed border-border bg-gray-50 text-sm text-muted-foreground dark:bg-muted/40">No photos yet</p>
      )}
      <p className="text-xs text-muted-foreground">{full ? TOO_MANY_PHOTOS : "JPG, PNG or WebP. Large photos are made smaller before upload."}</p>
      <SaveError error={error} onReload={onReload} />
    </section>
  );
}
