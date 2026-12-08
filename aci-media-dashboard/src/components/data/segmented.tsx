import Link from "next/link";
import { cn } from "@/lib/utils";

/**
 * Mixpanel-style segmented control: options joined in one bordered group, the chosen one filled.
 * Few options in a row are faster to pick than a dropdown (Hick's law).
 */
const group = "inline-flex h-10 shrink-0 items-center gap-0.5 overflow-hidden rounded-lg border border-border bg-accent p-[3px] text-sm";
const item = (active: boolean) =>
  cn(
    "inline-flex h-8 items-center rounded-md px-3.5 whitespace-nowrap transition-colors",
    active
      ? "bg-card font-semibold text-foreground shadow-[0_1px_2px_rgb(14_42_71/0.14),0_0_0_1px_var(--color-border)]"
      : "font-medium text-muted-foreground hover:text-foreground",
  );

export function SegmentedLinks({ label, items, value }: { label: string; items: { key: string; label: string; href: string }[]; value: string }) {
  return (
    <nav aria-label={label} className={group}>
      {items.map((i) => (
        <Link key={i.key} href={i.href} aria-current={value === i.key ? "page" : undefined} className={item(value === i.key)}>
          {i.label}
        </Link>
      ))}
    </nav>
  );
}

export function SegmentedButtons<T extends string>({
  label, items, value, onChange,
}: { label: string; items: { key: T; label: string }[]; value: T; onChange: (key: T) => void }) {
  return (
    <div role="group" aria-label={label} className={group}>
      {items.map((i) => (
        <button key={i.key || "all"} type="button" aria-pressed={value === i.key} onClick={() => onChange(i.key)} className={item(value === i.key)}>
          {i.label}
        </button>
      ))}
    </div>
  );
}
