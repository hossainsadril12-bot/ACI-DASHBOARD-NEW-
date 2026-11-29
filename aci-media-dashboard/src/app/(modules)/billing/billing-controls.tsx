import type { ReactNode } from "react";
import type { FyChoice } from "@/lib/pages/billing-params";
import { cn } from "@/lib/utils";
import { formKey, SELECT, SHOW } from "../atl/controls";

// The billing view controls: one GET form that works without script. The Financial year select, and on 5.2 the Vendor
// select (largest PO value first, the builder's order). Vendor names are his text and stay React text.

function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="flex min-w-0 max-w-full flex-col gap-1 text-xs font-medium text-gray-600">{label}{children}</label>;
}

export function BillingControls({ path, fy, fyOptions, vendors, vendor }: {
  path: "/billing/overview" | "/billing/vendors";
  fy: FyChoice;
  fyOptions: { value: string; label: string }[];
  vendors?: string[];
  vendor?: string | null;
}) {
  // Keyed on the choices: the selects are uncontrolled, so after a client navigation they must remount to show them.
  return (
    <form key={formKey(String(fy), vendor ?? "")} action={path} className="flex min-w-0 max-w-full flex-wrap items-end gap-2">
      <Field label="Financial year">
        <select name="fy" defaultValue={String(fy)} className={SELECT}>
          {fyOptions.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
      </Field>
      {vendors && vendors.length > 0 && (
        <Field label="Vendor">
          <select name="vendor" defaultValue={vendor ?? ""} className={cn(SELECT, "max-w-64")}>
            {vendors.map((v) => <option key={v} value={v}>{v}</option>)}
          </select>
        </Field>
      )}
      <button type="submit" className={SHOW}>Show</button>
    </form>
  );
}
