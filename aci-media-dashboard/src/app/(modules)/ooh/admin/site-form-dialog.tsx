"use client";

import { useRef, useState, type ComponentProps } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ImagePlus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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
import { postForm } from "./requests";
import { SaveError } from "./save-error";
import { EMPTY_FORM, fieldOfMessage, formFromSite, readForm, splitLatLng, type FieldErrors, type FieldKey, type FormValues } from "./site-form-values";

// Add billboard and Edit: every field of one site. Add saves a new site (photos come after, from Edit). Edit also shows
// the site's photos (upload, remove) and Delete site, which asks first. Every write sends the version the page showed.

type Busy = "save" | "delete" | "photo" | null;

export function SiteFormDialog({ siteId, focusPhotos = false, onClose }: { siteId: string | null; focusPhotos?: boolean; onClose(): void }) {
  const admin = useOohAdmin();
  if (!admin) return null;
  const site = siteId ? admin.sites.find((s) => s.id === siteId) ?? null : null;
  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-2xl">
        {siteId && !site ? (
          <>
            <DialogHeader><DialogTitle>Edit billboard</DialogTitle></DialogHeader>
            <SaveError error={NO_SUCH_SITE} />
            <DialogFooter showCloseButton />
          </>
        ) : (
          <SiteForm admin={admin} site={site} focusPhotos={focusPhotos} onClose={onClose} />
        )}
      </DialogContent>
    </Dialog>
  );
}

function SiteForm({ admin, site, focusPhotos, onClose }: { admin: OohAdmin; site: OohSite | null; focusPhotos: boolean; onClose(): void }) {
  const router = useRouter();
  const [values, setValues] = useState<FormValues>(() => (site ? formFromSite(site) : EMPTY_FORM));
  const [errors, setErrors] = useState<FieldErrors>({});
  const [error, setError] = useState<string | null>(null);
  const [picks, setPicks] = useState<NewBrand[]>([]);
  const [busy, setBusy] = useState<Busy>(null);
  const [confirming, setConfirming] = useState(false);

  const business = values.brand.trim() ? admin.businessOf(values.brand) : null;
  const unknown = brandParts(values.brand).filter((p, i, all) => !admin.brands.has(normName(p)) && all.findIndex((q) => normName(q) === normName(p)) === i);
  const set = (k: FieldKey) => (e: { target: { value: string } }) => {
    setValues((v) => ({ ...v, [k]: e.target.value }));
    setErrors((x) => ({ ...x, [k]: undefined }));
  };
  const failed = (message: string) => {
    const field = fieldOfMessage(message);
    if (field) setErrors((x) => ({ ...x, [field]: message }));
    else setError(message);
  };

  async function save() {
    setError(null);
    const r = readForm(values);
    if (!r.ok) return setErrors(r.errors);
    setErrors({});
    setBusy("save");
    const newBrands = picksFor(picks, unknown);
    const base = admin.baseVersionId;
    const res = await saveOohSiteAction(site
      ? { op: "edit", baseVersionId: base, siteId: site.id, fields: r.fields, newBrands }
      : { op: "add", baseVersionId: base, fields: r.fields, newBrands });
    setBusy(null);
    if (res.error !== null) return failed(res.error);
    if (res.versionId) admin.noteVersion(res.versionId);
    toast.success(site ? `Saved ${r.fields.location}.` : `Added ${r.fields.location}. Open Edit to add its photos.`);
    router.refresh();
    onClose();
  }

  async function remove() {
    if (!site) return;
    setBusy("delete");
    const res = await saveOohSiteAction({ op: "delete", baseVersionId: admin.baseVersionId, siteId: site.id });
    setBusy(null);
    setConfirming(false);
    if (res.error !== null) return setError(res.error);
    if (res.versionId) admin.noteVersion(res.versionId);
    toast.success(`Deleted ${site.location}.`);
    router.refresh();
    onClose();
  }

  const field = (k: FieldKey, label: string, className: string, props: ComponentProps<"input"> = {}) => (
    <Field id={`ooh-site-${k}`} label={label} error={errors[k]} className={className}
      input={{ value: values[k], onChange: set(k), disabled: !!busy, autoComplete: "off", ...props }} />
  );

  return (
    <>
      <DialogHeader>
        <DialogTitle>{site ? "Edit billboard" : "Add billboard"}</DialogTitle>
        <DialogDescription className={cn(site && "break-words")}>{site ? site.location : "A new billboard site. Save it first, then add its photos from Edit."}</DialogDescription>
      </DialogHeader>
      <form id="ooh-site-form" noValidate className="grid grid-cols-6 gap-x-4 gap-y-4" onSubmit={(e) => { e.preventDefault(); void save(); }}>
        {field("sl", "SL", "col-span-6 sm:col-span-2", { inputMode: "numeric" })}
        <div className="col-span-6 grid content-start gap-1.5 sm:col-span-4">
          <Field id="ooh-site-brand" label="Brand" error={errors.brand}
            input={{ value: values.brand, onChange: set("brand"), disabled: !!busy, autoComplete: "off", "aria-describedby": "ooh-site-business" }} />
          {values.brand.trim() && (
            <p id="ooh-site-business" className={cn("text-xs", business ? "text-muted-foreground" : "text-amber-800 dark:text-amber-300")} data-testid="ooh-site-business">
              {business ? <>Business: <span className="font-medium text-foreground">{business}</span></> : "Business: not on your list"}
            </p>
          )}
        </div>
        {field("location", "Location*", "col-span-6 sm:col-span-3", { required: true, "aria-required": true })}
        {field("city", "City / district", "col-span-6 sm:col-span-3")}
        {field("size", "Size / format", "col-span-6 sm:col-span-3")}
        {field("vendor", "Vendor", "col-span-6 sm:col-span-3")}
        {field("start", "Start", "col-span-3 sm:col-span-2", { type: "date", className: "dark:[color-scheme:dark]" })}
        {field("end", "End", "col-span-3 sm:col-span-2", { type: "date", className: "dark:[color-scheme:dark]" })}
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
              setErrors((x) => ({ ...x, lat: undefined }));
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
      {site && <Photos admin={admin} site={site} busy={busy} setBusy={setBusy} autoFocus={focusPhotos} />}
      <SaveError error={error} />
      <DialogFooter className="sm:items-center">
        {site && (
          <Button type="button" variant="destructive" className="sm:mr-auto" disabled={!!busy} onClick={() => setConfirming(true)}>Delete site</Button>
        )}
        <DialogClose render={<Button type="button" variant="outline" disabled={!!busy} />}>Cancel</DialogClose>
        <Button type="submit" form="ooh-site-form" disabled={!!busy}>{busy === "save" ? "Saving…" : "Save"}</Button>
      </DialogFooter>
      {site && (
        <Dialog open={confirming} onOpenChange={(o) => { if (!busy) setConfirming(o); }}>
          <DialogContent showCloseButton={false}>
            <DialogHeader>
              <DialogTitle>Delete site</DialogTitle>
              <DialogDescription className="break-words text-foreground">{`Delete ${site.location}? You can restore it from Upload History.`}</DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <DialogClose render={<Button type="button" variant="outline" disabled={!!busy} />}>Cancel</DialogClose>
              <Button type="button" disabled={!!busy} onClick={remove}
                className="bg-red-600 text-white hover:bg-red-700 dark:bg-red-600 dark:text-white dark:hover:bg-red-500">
                {busy === "delete" ? "Deleting…" : "Delete"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}

function Field({ id, label, error, className, input }: {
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
function Photos({ admin, site, busy, setBusy, autoFocus }: {
  admin: OohAdmin; site: OohSite; busy: Busy; setBusy(b: Busy): void; autoFocus: boolean;
}) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [photos, setPhotos] = useState(site.photos);
  const [error, setError] = useState<string | null>(null);
  const full = photos.length >= MAX_PHOTOS;

  async function upload(file: File | undefined) {
    if (input.current) input.current.value = "";
    if (!file) return;
    setError(null);
    setBusy("photo");
    try {
      const blob = await shrinkPhoto(file);
      const fd = new FormData();
      fd.append("siteId", site.id);
      fd.append("baseVersionId", admin.baseVersionId === null ? "" : String(admin.baseVersionId));
      fd.append("photo", blob, "photo.jpg");
      const r = await postForm<{ versionId: number; photoId: string }>("/api/ooh/photos", fd);
      if (r.error !== null) return setError(r.error);
      admin.noteVersion(r.versionId);
      setPhotos((p) => [...p, r.photoId]);
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  }

  async function removePhoto(photoId: string) {
    setError(null);
    setBusy("photo");
    const res = await saveOohSiteAction({ op: "removePhoto", baseVersionId: admin.baseVersionId, siteId: site.id, photoId });
    setBusy(null);
    if (res.error !== null) return setError(res.error);
    if (res.versionId) admin.noteVersion(res.versionId);
    setPhotos((p) => p.filter((x) => x !== photoId));
    router.refresh();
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
      <SaveError error={error} />
    </section>
  );
}
