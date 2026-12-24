"use client";

import { FormSelect } from "@/components/ui/form-select";

/**
 * Plan's brand dropdown. A pick applies at once (no forgotten Apply click), and the choice is remembered over
 * refreshes (see src/proxy.ts). The page moves the month itself; it rides along in `keep` with the view.
 */
export function FilterBar({
  brands,
  brandId,
  keep = {},
}: {
  brands: { id: number; name: string }[];
  brandId?: number;
  keep?: Record<string, string>;
}) {
  return (
    <form method="get" className="flex flex-wrap items-center gap-2" aria-label="Filters">
      {Object.entries(keep).map(([k, v]) => (
        <input key={k} type="hidden" name={k} value={v} />
      ))}
      <FormSelect
        name="brand"
        aria-label="Brand"
        defaultValue={brandId ? String(brandId) : ""}
        submitOnChange
        className="min-w-40"
        options={[{ value: "", label: "All brands" }, ...brands.map((b) => ({ value: String(b.id), label: b.name }))]}
      />
    </form>
  );
}
