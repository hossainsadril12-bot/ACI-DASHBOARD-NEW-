import type { ReactNode } from "react";
import Link from "next/link";
import type { FyChoice } from "@/lib/pages/billing-params";
import { cn } from "@/lib/utils";
import { formKey, HiddenFields, SELECT, SHOW } from "../atl/controls";

// The billing view controls: one GET form that works without script. The Financial year select, and on 5.2 the Vendor
// select (largest PO value first, the builder's order). Vendor names are his text and stay React text. 5.3 and 5.4 add
// a Search GET form (SearchForm) and keep each other's choices as hidden fields.

function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="flex min-w-0 max-w-full flex-col gap-1 text-xs font-medium text-gray-600 dark:text-muted-foreground">{label}{children}</label>;
}

export function BillingControls({ path, fy, fyOptions, vendors, vendor, keep = [], fyLabel = "Financial year" }: {
  path: "/billing/overview" | "/billing/vendors" | "/billing/sheet" | "/billing/ooh";
  fy: FyChoice;
  fyOptions: { value: string; label: string }[];
  vendors?: string[];
  vendor?: string | null;
  /** Other view choices the form carries along (5.3 search and switch, 5.4 search and status chip). */
  keep?: [string, string][];
  fyLabel?: string;
}) {
  // Keyed on the choices: the selects are uncontrolled, so after a client navigation they must remount to show them.
  return (
    <form key={formKey(String(fy), vendor ?? "")} action={path} className="flex min-w-0 max-w-full flex-wrap items-end gap-2">
      <HiddenFields pairs={keep} />
      <Field label={fyLabel}>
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

/** The 5.3 and 5.4 Search box: a GET form with its label and a Search button. The text is matched as plain text. */
export function SearchForm({ path, id, q, placeholder, keep }: {
  path: "/billing/sheet" | "/billing/ooh"; id: string; q: string; placeholder: string; keep: [string, string][];
}) {
  return (
    <form key={formKey(q, ...keep.map(([k, v]) => `${k}=${v}`))} action={path} role="search" className="flex min-w-0 max-w-full flex-wrap items-end gap-2">
      <HiddenFields pairs={keep} />
      <div className="flex min-w-0 max-w-full flex-col gap-1 text-xs font-medium text-gray-600 dark:text-muted-foreground">
        <label htmlFor={id}>Search</label>
        <input id={id} type="search" name="q" defaultValue={q} maxLength={100} placeholder={placeholder} className={cn(SELECT, "w-72 font-normal")} />
      </div>
      <button type="submit" className={SHOW}>Search</button>
    </form>
  );
}

/** A row of links that switch one view choice and keep the others, the chosen one marked: 40px tall, wrapping. */
export function LinkGroup({ label, items }: { label: string; items: { key: string; label: string; href: string; active: boolean; testId?: string }[] }) {
  return (
    <nav aria-label={label} className="flex min-w-0 max-w-full flex-wrap gap-2">
      {items.map((i) => (
        <Link key={i.key} href={i.href} prefetch={false} data-testid={i.testId} aria-current={i.active ? "page" : undefined}
          className={cn(
            "inline-flex h-10 items-center rounded-lg border px-3.5 text-sm whitespace-nowrap transition-colors",
            i.active
              ? "border-gray-300 bg-muted font-medium text-foreground dark:border-input"
              : "border-border bg-card text-gray-600 hover:bg-gray-50 hover:text-foreground dark:text-muted-foreground dark:hover:bg-muted/50 dark:hover:text-foreground",
          )}>
          {i.label}
        </Link>
      ))}
    </nav>
  );
}
