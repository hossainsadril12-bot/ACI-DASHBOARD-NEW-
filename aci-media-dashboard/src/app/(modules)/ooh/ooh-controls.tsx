import { SegmentedLinks } from "@/components/data/segmented";
import type { OohView } from "@/lib/pages/ooh";
import { FormSelect } from "@/components/ui/form-select";
import { FIELD, formKey, HiddenFields, SELECT_W, SHOW } from "../atl/controls";

// The 2.3 view choices as links (or a GET form), shared by the map card and the cost card. The links work without
// script; the form's FormSelect needs JavaScript to change its value, so without it the form submits the defaults.

/** A link picker up to this many FYs; more go in a select. */
const MAX_LINKS = 4;

/** The FY choice: links (keeping the map metric), or a GET form with a select past MAX_LINKS. */
export function FyPicker({ view, label = "Financial year" }: { view: OohView; label?: string }) {
  const keep: [string, string][] = view.metric === "cost" ? [["metric", "cost"]] : [];
  const href = (fy: number) => `/ooh?${new URLSearchParams([["fy", String(fy)], ...keep]).toString()}`;
  if (view.fyOptions.length <= MAX_LINKS) {
    return (
      // Scrolls inside the card if four FYs cannot fit on a phone.
      <div className="min-w-0 max-w-full overflow-x-auto">
        <SegmentedLinks label={label} value={String(view.fyStart)}
          items={view.fyOptions.map((o) => ({ key: String(o.value), label: o.label, href: href(o.value) }))} />
      </div>
    );
  }
  return (
    <form key={formKey(String(view.fyStart), view.metric)} action="/ooh" className="flex min-w-0 max-w-full flex-wrap items-end gap-2">
      <HiddenFields pairs={keep} />
      <label className={FIELD}>
        {label}
        <FormSelect name="fy" aria-label={label} defaultValue={String(view.fyStart)} className={SELECT_W}
          options={view.fyOptions.map((o) => ({ value: String(o.value), label: o.label }))} />
      </label>
      <button type="submit" className={SHOW}>Show</button>
    </form>
  );
}

/** Sites | Cost FY: which number each division shows on the map and sorts the table by. Keeps the FY. */
export function MetricSwitch({ view }: { view: OohView }) {
  const href = (metric: string) => `/ooh?${new URLSearchParams([["fy", String(view.fyStart)], ...(metric ? [["metric", metric]] : [])]).toString()}`;
  return (
    <div data-testid="ooh-map-metric" className="min-w-0 max-w-full overflow-x-auto">
      <SegmentedLinks label="Map shows" value={view.metric}
        items={[{ key: "sites", label: "Sites", href: href("") }, { key: "cost", label: "Cost FY", href: href("cost") }]} />
    </div>
  );
}
