import type { ReactNode } from "react";
import { PLATFORMS, type DigitalView } from "@/lib/pages/digital";
import { formKey, SELECT, SHOW } from "../atl/controls";

// The 2.2 view controls: one GET form that works without script. Choosing again starts at the first table and the
// first 50 rows, so tab and all are not carried.

function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="flex min-w-0 max-w-full flex-col gap-1 text-xs font-medium text-gray-600 dark:text-muted-foreground">{label}{children}</label>;
}

export function DigitalControls({ view }: { view: DigitalView }) {
  const { platform, brand, month } = view.params;
  // Keyed on the choices: the selects are uncontrolled, so after a client navigation they must remount to show them.
  return (
    <form key={formKey(platform, brand ?? "", month ?? "")} action="/digital-performance" className="flex min-w-0 max-w-full flex-wrap items-end gap-2">
      <Field label="Platform">
        <select name="platform" defaultValue={platform} className={SELECT}>
          <option value="all">All platforms</option>
          {PLATFORMS.map((p) => <option key={p} value={p}>{p}</option>)}
        </select>
      </Field>
      <Field label="Brand">
        <select name="brand" defaultValue={brand ?? ""} className={SELECT}>
          <option value="">All brands</option>
          {view.brands.map((b) => <option key={b} value={b}>{b}</option>)}
        </select>
      </Field>
      <Field label="Month">
        <select name="month" defaultValue={month ?? ""} className={SELECT}>
          <option value="">All months</option>
          {view.months.map((m) => <option key={m.key} value={m.key}>{m.label}</option>)}
        </select>
      </Field>
      <button type="submit" className={SHOW}>Show</button>
    </form>
  );
}
