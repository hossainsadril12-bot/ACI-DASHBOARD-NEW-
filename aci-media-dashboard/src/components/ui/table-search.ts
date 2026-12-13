// The table search's logic, kept free of React and of the real DOM so it can be tested on plain objects. `Table`
// (table.tsx) hands it the live `<tbody>` rows.

/** The search toolbar shows only when the body has more rows than this. */
export const SEARCH_MIN_ROWS = 8;

/** Fields whose typed value counts as row text. FormSelect's hidden input (aria-hidden) is left out: its visible
 *  label is already in the row text, and its raw value is an id nobody types. */
const FIELDS =
  "input:not([type=hidden]):not([type=checkbox]):not([type=radio]):not([type=button]):not([type=submit]):not([aria-hidden=true]), textarea, select";

/** The parts of a `<tr>` the search reads and writes. A row marked `data-total-row` sums other rows. */
export type SearchRow = {
  hidden: boolean;
  readonly textContent: string | null;
  readonly dataset: { readonly totalRow?: string };
  querySelectorAll(selectors: string): ArrayLike<object>;
};

/** Lower case, Latin accents stripped (Café → cafe), runs of spaces made one. Bengali marks are left alone. */
export function normalise(text: string): string {
  return text.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
}

const words = (query: string): string[] => normalise(query).split(" ").filter(Boolean);

/** True when every word of the query is somewhere in the row text. An empty query matches every row. */
export function rowMatches(rowText: string, query: string): boolean {
  const text = normalise(rowText);
  return words(query).every((w) => text.includes(w));
}

/** Whether the toolbar shows: search is on and the row count is known and above SEARCH_MIN_ROWS. */
export function showsSearch(rowCount: number | null, search: boolean): boolean {
  return search && rowCount !== null && rowCount > SEARCH_MIN_ROWS;
}

/** The phone Show all cell every `TableRow` ends with: its words ("Show all") are not row text. */
const PHONE_MORE = '[data-slot="phone-more"]';

/** The row's text less its phone Show all cell's words (the last of that text, where the cell sits), so a search for
 *  "show" or "all" never matches every row. */
function ownText(row: SearchRow): string {
  let text = row.textContent ?? "";
  for (const more of Array.from(row.querySelectorAll(PHONE_MORE))) {
    const words = (more as { textContent?: unknown }).textContent;
    if (typeof words !== "string" || !words) continue;
    const at = text.lastIndexOf(words);
    if (at >= 0) text = text.slice(0, at) + text.slice(at + words.length);
  }
  return text;
}

/** A row's text plus the values typed in its fields, so an editor row is found by what is in its inputs. */
export function rowText(row: SearchRow): string {
  const parts = [ownText(row)];
  for (const field of Array.from(row.querySelectorAll(FIELDS))) {
    const value = (field as { value?: unknown }).value;
    if (typeof value === "string" && value) parts.push(value);
  }
  return parts.join(" ").trim();
}

const isTotal = (row: SearchRow) => row.dataset.totalRow !== undefined;

/** Hides the rows that do not match and shows the rest. Total rows are hidden while a query is typed, since they sum
 *  rows that may be hidden, and are never counted. A row `keep` returns true for is always shown. Only writes `hidden`
 *  where it changes. */
export function filterRows<R extends SearchRow>(
  rows: readonly R[],
  query: string,
  keep: (row: R) => boolean = () => false,
): { shown: number; total: number } {
  const active = words(query).length > 0;
  let shown = 0;
  let total = 0;
  for (const row of rows) {
    const show = keep(row) || (isTotal(row) ? !active : rowMatches(rowText(row), query));
    if (row.hidden === show) row.hidden = !show;
    if (isTotal(row)) continue;
    total++;
    if (show) shown++;
  }
  return { shown, total };
}

/** A row the keep rule can ask whether it holds a node (a `<tr>` does). */
export type LiveRow = SearchRow & { contains(other: unknown): boolean };

/** The rows a filter must never hide while someone works in them: the row that holds the focus, and any row that was
 *  not there when the query was typed (a blank row from "+ Add"). `known` is the rows present at that moment. */
export function keepRule(known: { has(row: object): boolean }, focused: unknown): (row: LiveRow) => boolean {
  return (row) => !known.has(row) || (focused != null && row.contains(focused));
}

/** What `searchTable` needs from the page: the focused node, a watcher that calls `apply` when rows change (it returns
 *  its own stop), and where to send the counts. */
export type SearchEnv = {
  focused: () => unknown;
  observe: (apply: () => void) => () => void;
  report: (found: { count: number; shown: number; total: number }) => void;
};

/** Filters the body rows for one query, then again whenever they change, and returns the cleanup: it stops watching
 *  and unhides every row it hid, so turning the search off or dropping the toolbar never leaves rows hidden. */
export function searchTable<R extends LiveRow>(bodyRows: () => R[], query: string, env: SearchEnv): () => void {
  const known = new WeakSet<object>(bodyRows());
  const apply = () => {
    const rows = bodyRows();
    const { shown, total } = filterRows(rows, query, keepRule(known, env.focused()));
    env.report({ count: countRows(rows), shown, total });
  };
  apply();
  const stop = env.observe(apply);
  return () => {
    stop();
    for (const row of bodyRows()) if (row.hidden) row.hidden = false;
  };
}

/** The number of data rows (total rows left out), for the toolbar rule. */
export function countRows(rows: readonly SearchRow[]): number {
  return rows.filter((r) => !isTotal(r)).length;
}

/** The table's column count, so the "No rows match" cell spans the full width. The phone Show all cell every
 *  `TableRow` carries (hidden at 640 px and up) is not a column. */
export function columnCount(rows: ArrayLike<{ cells: ArrayLike<{ colSpan: number; dataset?: { slot?: string } }> }>): number {
  let most = 1;
  for (const row of Array.from(rows)) {
    const n = Array.from(row.cells).reduce((sum, c) => (c.dataset?.slot === "phone-more" ? sum : sum + (c.colSpan || 1)), 0);
    if (n > most) most = n;
  }
  return most;
}

/** What the polite live region says: the count while filtering, nothing otherwise. */
export function liveMessage(shown: number, total: number, query: string): string {
  return words(query).length ? `Showing ${shown} of ${total} rows` : "";
}

/** The line in the full-width row shown when nothing matches. */
export function noMatchText(query: string): string {
  return `No rows match “${query.trim()}”.`;
}
