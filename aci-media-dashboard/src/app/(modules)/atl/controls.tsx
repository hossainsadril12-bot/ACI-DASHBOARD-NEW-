// Shared pieces of the 2.1 GET forms: 40px selects and Show buttons (44px on a phone, where Show also fills its row or
// shares it in halves). The forms are plain GET forms, but a FormSelect needs JavaScript to change its value; without
// script the form still submits, with the default choices.

export const SELECT = "max-sm:w-full h-10 max-sm:h-11 min-w-0 max-w-full rounded-lg border border-input bg-card px-3 text-sm text-foreground shadow-xs focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/20 focus-visible:outline-none";
/** Width classes for a FormSelect in these forms (the trigger already has the field look and h-10). */
export const SELECT_W = "max-sm:w-full min-w-0 max-w-full";
/** A labelled filter field: label above its control. Full width on a phone (below sm), its own width from sm. */
export const FIELD = "flex min-w-0 max-w-full flex-col gap-1 text-xs font-semibold text-foreground max-sm:w-full";
export const SHOW = "inline-flex h-10 max-sm:h-11 max-sm:flex-1 min-w-16 cursor-pointer items-center justify-center rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary-hover active:bg-primary-pressed focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background focus-visible:outline-none";

/** A form's React key from the view's choices. The selects are uncontrolled (defaultValue), so a form drawn again with
 *  other choices after a client navigation (a row link, the Business filter) must remount to show them. */
export const formKey = (...choices: string[]) => JSON.stringify(choices);

/** The other view choices, carried along so a form changes only its own. Empty values are left out (the default). */
export function HiddenFields({ pairs }: { pairs: [string, string][] }) {
  return pairs.filter(([, v]) => v).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />);
}
