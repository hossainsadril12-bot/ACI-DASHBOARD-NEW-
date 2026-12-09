"use client";

import { useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { FormSelect } from "@/components/ui/form-select";
import { Input } from "@/components/ui/input";
import { NEW_BRAND, brandChoices, brandToAdd, type BrandToAdd, type FyDraft, type ManualBusiness } from "./manual-drafts";

/** "+ Add brand" (design 3.2): a business from the list, then one of its brands or a new name (added to the list on save). */
export function AddBrandDialog({ open, onOpenChange, draft, businesses, onAdd }: {
  open: boolean; onOpenChange: (open: boolean) => void; draft: FyDraft; businesses: ManualBusiness[]; onAdd: (b: BrandToAdd) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>{open && <AddBrandForm draft={draft} businesses={businesses} onAdd={onAdd} />}</DialogContent>
    </Dialog>
  );
}

function AddBrandForm({ draft, businesses, onAdd }: { draft: FyDraft; businesses: ManualBusiness[]; onAdd: (b: BrandToAdd) => void }) {
  const [pick, setPick] = useState({ businessSlug: "", brand: "", newName: "" });
  const [error, setError] = useState<string | null>(null);
  const business = businesses.find((b) => b.slug === pick.businessSlug);
  const add = () => {
    const r = brandToAdd(draft, businesses, pick);
    if (!r.ok) {
      setError(r.error);
      return;
    }
    onAdd(r.brand);
  };
  return (
    <>
      <DialogHeader><DialogTitle>Add brand</DialogTitle></DialogHeader>
      {businesses.length === 0 ? (
        <p className="text-sm text-gray-600 dark:text-muted-foreground">No businesses yet. Add one on <Link href="/businesses" className="text-primary underline underline-offset-2">Businesses & Brands</Link> first.</p>
      ) : (
        <div className="grid gap-4">
          <label className="flex flex-col gap-1.5 font-medium">Business
            <FormSelect aria-label="Business" className="w-full" value={pick.businessSlug} placeholder="Pick the business…"
              onValueChange={(v) => setPick({ businessSlug: v, brand: "", newName: "" })}
              options={[{ value: "", label: "Pick the business…" }, ...businesses.map((b) => ({ value: b.slug, label: b.name }))]} />
          </label>
          <label className="flex flex-col gap-1.5 font-medium">Brand
            <FormSelect aria-label="Brand" className="w-full" value={pick.brand} disabled={!business} placeholder="Pick a brand…"
              onValueChange={(v) => setPick((p) => ({ ...p, brand: v }))}
              options={[
                { value: "", label: "Pick a brand…" },
                ...(business ? brandChoices(draft, business) : []).map((n) => ({ value: n, label: n })),
                { value: NEW_BRAND, label: "New brand…" },
              ]} />
          </label>
          {pick.brand === NEW_BRAND && (
            <label className="flex flex-col gap-1.5 font-medium">New brand name
              <Input aria-label="New brand name" value={pick.newName} maxLength={120} autoComplete="off"
                onChange={(e) => setPick((p) => ({ ...p, newName: e.target.value }))} />
            </label>
          )}
        </div>
      )}
      {error && <p role="alert" className="text-sm text-red-700 dark:text-red-400">{error}</p>}
      <DialogFooter>
        <DialogClose render={<Button type="button" variant="outline" />}>Cancel</DialogClose>
        <Button type="button" onClick={add} disabled={businesses.length === 0}>Add</Button>
      </DialogFooter>
    </>
  );
}
