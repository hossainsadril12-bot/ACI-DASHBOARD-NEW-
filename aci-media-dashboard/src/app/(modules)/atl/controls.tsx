// Shared pieces of the 2.1 GET forms: 40px selects and Show buttons that work without script.

export const SELECT = "max-sm:w-full h-10 min-w-0 max-w-full rounded-lg border border-gray-300 bg-card px-3 text-sm text-foreground shadow-xs dark:border-input focus-visible:border-primary dark:focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-primary/20 focus-visible:outline-none";
/** A labelled filter field: label above its control. Full width on a phone (below sm), its own width from sm. */
export const FIELD = "flex min-w-0 max-w-full flex-col gap-1 text-xs font-medium text-gray-600 max-sm:w-full dark:text-muted-foreground";
export const SHOW = "inline-flex h-10 min-w-16 cursor-pointer items-center justify-center rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary-hover active:bg-primary-pressed focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background focus-visible:outline-none";

/** A form's React key from the view's choices. The selects are uncontrolled (defaultValue), so a form drawn again with
 *  other choices after a client navigation (a row link, the Business filter) must remount to show them. */
export const formKey = (...choices: string[]) => JSON.stringify(choices);

/** The other view choices, carried along so a form changes only its own. Empty values are left out (the default). */
export function HiddenFields({ pairs }: { pairs: [string, string][] }) {
  return pairs.filter(([, v]) => v).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />);
}
