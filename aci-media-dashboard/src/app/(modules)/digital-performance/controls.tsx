import type { ReactNode } from "react";
import { PLATFORMS, type DigitalView } from "@/lib/pages/digital";
import { FormSelect } from "@/components/ui/form-select";
import { FIELD, formKey, SELECT_W, SHOW } from "../atl/controls";

// The 2.2 view controls: one GET form that works without script. Choosing again starts at the first table and the
// first 50 rows, so tab and all are not carried.

function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className={FIELD}>{label}{children}</label>;
}

export function DigitalControls({ view }: { view: DigitalView }) {
  const { platform, brand, month } = view.params;
  // Keyed on the choices: the selects are uncontrolled, so after a client navigation they must remount to show them.
  return (
    <form key={formKey(platform, brand ?? "", month ?? "")} action="/digital-performance" className="flex min-w-0 max-w-full flex-wrap items-end gap-2 max-sm:contents">
      <Field label="Platform">
        <FormSelect name="platform" aria-label="Platform" defaultValue={platform} className={SELECT_W}
          options={[{ value: "all", label: "All platforms" }, ...PLATFORMS.map((p) => ({ value: p, label: p }))]} />
      </Field>
      <Field label="Brand">
        <FormSelect name="brand" aria-label="Brand" defaultValue={brand ?? ""} className={SELECT_W}
          options={[{ value: "", label: "All brands" }, ...view.brands.map((b) => ({ value: b, label: b }))]} />
      </Field>
      <Field label="Month">
        <FormSelect name="month" aria-label="Month" defaultValue={month ?? ""} className={SELECT_W}
          options={[{ value: "", label: "All months" }, ...view.months.map((m) => ({ value: m.key, label: m.label }))]} />
      </Field>
      <button type="submit" className={SHOW}>Show</button>
    </form>
  );
}
