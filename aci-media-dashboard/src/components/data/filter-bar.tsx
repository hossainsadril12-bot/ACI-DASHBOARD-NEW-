"use client";

import { CalendarDays } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FormSelect } from "@/components/ui/form-select";

// On a phone (/competitors uses this bar) the month box is a 44 px touch target, so its pill grows to fit it.
const field = "flex h-10 max-sm:h-auto items-center gap-2 rounded-lg border border-border bg-card pr-1 pl-3 text-sm text-muted-foreground shadow-xs focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/20";
const control = "h-9 max-sm:h-11 border-0 bg-transparent pr-2 text-sm text-foreground outline-none";

/**
 * Wix-style filter pills: month and brand. A change applies at once (no forgotten Apply click),
 * and the choice is remembered across pages and refreshes (see src/proxy.ts).
 */
export function FilterBar({
  month,
  brands,
  brandId,
  keep = {},
  allowAll = true,
  monthField = true,
}: {
  month: string;
  brands: { id: number; name: string }[];
  brandId?: number;
  keep?: Record<string, string>;
  /** False when the page always needs one brand chosen. */
  allowAll?: boolean;
  /** False where the page moves the month itself (Plan's arrows); the month then rides along in `keep`, and with only
   *  the brand left, which applies at once, there is no Apply button. */
  monthField?: boolean;
}) {
  const apply = (e: React.ChangeEvent<HTMLInputElement>) => {
    // A half-typed month is empty until complete; only submit real values.
    if (e.currentTarget.value) e.currentTarget.form?.requestSubmit();
  };
  return (
    <form method="get" className="flex flex-wrap items-center gap-2" aria-label="Filters">
      {Object.entries(keep).map(([k, v]) => (
        <input key={k} type="hidden" name={k} value={v} />
      ))}
      {monthField && <label className={field}>
        <CalendarDays className="size-4" aria-hidden />
        <span className="sr-only">Month</span>
        <input type="month" name="month" aria-label="Month" defaultValue={month} onChange={apply} className={control} required />
      </label>}
      <FormSelect
        name="brand"
        aria-label="Brand"
        defaultValue={brandId ? String(brandId) : ""}
        submitOnChange
        className="min-w-40"
        options={[...(allowAll ? [{ value: "", label: "All brands" }] : []), ...brands.map((b) => ({ value: String(b.id), label: b.name }))]}
      />
      {monthField && <Button type="submit" variant="outline" size="lg">Apply</Button>}
    </form>
  );
}
