// The table's phone cards (under 640 px): which header text labels each body cell, and which cells show on the card
// face. Pure DOM reads and attribute writes, so it can be tested on plain objects. `Table` (table-root.tsx) runs it;
// the card CSS in globals.css reads the attributes it writes.

/** Column indexes (0 = first column) shown on the card face, or every column (edit tables). */
export type PhoneKeys = number[] | "all";
/** A table's phone choice. Omitted keys mean DEFAULT_PHONE_KEYS. `title` is the column whose cell is the card title
 *  (0, the first column, when omitted): a table whose first column is an SL picks its name column. */
export type PhoneOptions = { keys?: PhoneKeys; title?: number };

/** The first 5 columns after the title. */
export const DEFAULT_PHONE_KEYS: PhoneKeys = [1, 2, 3, 4, 5];
/** Phone means under 640 px (Tailwind `sm`). */
export const PHONE_QUERY = "(width < 40rem)";

/** The hidden Show all cell `TableRow` appends: never a field, never labelled. */
const MORE_SLOT = "phone-more";
/** The table search's "No rows match" body: never a card of fields. */
const EMPTY_SLOT = "table-search-empty";
/** A row's own keys, replacing the table's for that row: comma-separated column indexes ("" is none). For a grid whose
 *  key fields differ by row (3.1's Gantt: each row's first months with spend). */
export const ROW_KEYS = "data-phone-row-keys";
/** A row's own title column, replacing the table's for that row (a column index). For a row whose title moves: 5.3's
 *  totals label sits in the first text column still shown, so its Columns scope points the totals row at it. */
export const ROW_TITLE = "data-phone-row-title";

/** Marks a cell whose columns are all hidden by the Columns menu (globals.css hides it, phone cards too). */
export const COL_HIDDEN = "data-col-hidden";

type Role = "title" | "key" | "more";

/** A node a mutation record names: an element (it has `closest`), or a text node (its parent element is asked). */
type Located = { closest(selector: string): unknown };
export type MutationLike = { target: Partial<Located> & { parentElement?: Located | null } };
/** Whether a batch of mutation records holds a change outside every Show all cell. A Show all tap rewrites the cell's
 *  own words ("Show all" / "Show less"): not a row change, so neither the phone labels nor the table search run again
 *  over the whole table for it (5.3 draws 65,000 cells under Show all rows). A row gaining its Show all cell is a
 *  change: the record's target is the row. */
export function changesRows(records: readonly MutationLike[]): boolean {
  return records.some(({ target }) => {
    const el = typeof target.closest === "function" ? (target as Located) : target.parentElement;
    return !el?.closest(`[data-slot="${MORE_SLOT}"]`);
  });
}

/** Text a sighted user does not see: Tailwind's `sr-only`, its `hidden` class (5.3's totals label sits in every text
 *  column, `hidden` but in the first one shown) and the `hidden` attribute. A class or attribute check, never a style
 *  read: the 5.3 sheet has 65,000 cells. So the one label that shows also reads as blank; it is the totals card's title
 *  (5.3's Columns scope points the row's ROW_TITLE at it), and a title is never left out of the card. */
const UNSEEN = ".sr-only, .hidden, [hidden]";
/** What fills a cell with no text: a control, a link or a picture. */
const CONTENT = "input, select, textarea, button, a, img, svg, [role]";

const isMoreCell = (cell: Element) => cell.getAttribute("data-slot") === MORE_SLOT;
const dataCells = (row: HTMLTableRowElement) => Array.from(row.cells).filter((c) => !isMoreCell(c));
const span = (n: number) => (n > 0 ? n : 1);
/** A cell's own span: a big table's Columns menu shrinks colSpan over hidden columns and keeps the original in
 *  data-col-span, so the labels and roles still line up with the header's full grid. */
const ownSpan = (cell: { colSpan: number; getAttribute?: (name: string) => string | null }) =>
  Number(cell.getAttribute?.("data-col-span")) || cell.colSpan;
const textOf = (el: Element) => (el.textContent ?? "").replace(/\s+/g, " ").trim();
/** No child elements: plain text only, so no query is needed (most cells; the 5.3 sheet has 65,000 of them). */
const textOnly = (el: Element) => el.childElementCount === 0;
/** An off-screen part not inside another one within `el`, so nested parts are taken off once. */
const outermost = (el: Element, part: Element) => {
  const outer = part.parentElement?.closest(UNSEEN);
  return !outer || !el.contains(outer);
};
/** How many characters of its text show on screen: the text less its off-screen parts. */
const shownLength = (el: Element) => {
  const len = (s: string | null) => (s ?? "").replace(/\s+/g, "").length;
  if (textOnly(el)) return len(el.textContent);
  return Array.from(el.querySelectorAll(UNSEEN))
    .filter((part) => outermost(el, part))
    .reduce((n, part) => n - len(part.textContent), len(el.textContent));
};
/** A cell with nothing on screen: no text a sighted user sees and no control. Its card label would label nothing. */
const isBlank = (cell: Element) => shownLength(cell) <= 0 && (textOnly(cell) || !cell.querySelector(CONTENT));

/** Sets an attribute only when it changes; null removes it. */
function setAttr(el: Element, name: string, value: string | null) {
  if (value === null) {
    if (el.hasAttribute(name)) el.removeAttribute(name);
  } else if (el.getAttribute(name) !== value) el.setAttribute(name, value);
}

/** The header cells over each column, top row first, each once (a spanning cell in every column it covers). */
function headerColumns(thead: HTMLTableSectionElement | null): Element[][] {
  if (!thead) return [];
  const rows = Array.from(thead.rows);
  // The header as a grid of cells, a spanning cell in every slot it covers (the table layout rule).
  const grid: Element[][] = rows.map(() => []);
  rows.forEach((row, r) => {
    let col = 0;
    for (const cell of dataCells(row)) {
      while (grid[r][col]) col++;
      const down = cell.rowSpan === 0 ? rows.length - r : span(cell.rowSpan);
      for (let dr = 0; dr < down && r + dr < rows.length; dr++)
        for (let dc = 0; dc < span(ownSpan(cell)); dc++) grid[r + dr][col + dc] = cell;
      col += span(ownSpan(cell));
    }
  });
  const width = Math.max(0, ...grid.map((r) => r.length));
  return Array.from({ length: width }, (_, col) => {
    const cells: Element[] = [];
    for (const r of grid) if (r[col] && !cells.includes(r[col])) cells.push(r[col]);
    return cells;
  });
}

/** Header text per column index for the LAST header row, expanding colSpan. Two-row headers prefix the group
 *  label: "Oct'26 · Spend". Empty header text → "" (the cell then shows its value with no label). */
export function headerLabels(thead: HTMLTableSectionElement | null): string[] {
  return headerColumns(thead).map((cells) => cells.map(textOf).filter(Boolean).join(" · "));
}

/** Per column: true when its header has text but none of it shows on screen (an sr-only "Actions"). The card then
 *  keeps that label for screen readers and does not show it. */
export function headerSrOnly(thead: HTMLTableSectionElement | null): boolean[] {
  return headerColumns(thead).map((cells) => cells.some((c) => textOf(c)) && cells.every((c) => shownLength(c) <= 0));
}

/** For one body row: which cells are the title (the cell over the `title` column, the first by default), key (in
 *  keys), or more (the rest). Respects colSpan. */
export function cellRoles(row: HTMLTableRowElement, keys: PhoneKeys, title = 0): Role[] {
  let col = 0;
  return dataCells(row).map((cell) => {
    const start = col;
    col += span(ownSpan(cell));
    if (start <= title && title < col) return "title";
    if (keys === "all") return "key";
    for (let c = start; c < col; c++) if (keys.includes(c)) return "key";
    return "more";
  });
}

/** A row's own keys (ROW_KEYS), or null when it has none. */
function rowKeys(row: HTMLTableRowElement): number[] | null {
  const own = row.getAttribute(ROW_KEYS);
  if (own === null) return null;
  return own.trim() ? own.split(",").map(Number).filter(Number.isInteger) : [];
}

/** A row's own title column (ROW_TITLE), or null when it has none or it is not a column index. */
function rowTitle(row: HTMLTableRowElement): number | null {
  const own = row.getAttribute(ROW_TITLE);
  if (own === null || !own.trim()) return null;
  const col = Number(own);
  return Number.isInteger(col) && col >= 0 ? col : null;
}

/** Writes data-label, data-phone-role="title|key|more" on each body cell and data-phone-more="true" on the row
 *  when it has any "more" cell with something in it. Idempotent. Skips the "No rows match" body. The tfoot's rows are
 *  labelled the same way: a total row is the last card.
 *  - A row with no Show all cell (a plain `tr`, not `TableRow`) could never open its "more" fields, so every cell in
 *    it is a key.
 *  - A row's own keys (ROW_KEYS) and title (ROW_TITLE) replace the table's for that row.
 *  - A blank cell (nothing on screen) gets no label, so the card shows no label over nothing, and data-phone-blank
 *    (but the title), so the card leaves it out. A row whose "more" cells are all blank, or hidden by the Columns menu
 *    (COL_HIDDEN), has nothing behind Show all.
 *  - A cell under a screen-reader-only header also gets data-label-sr: the card's CSS keeps the label for screen
 *    readers only. */
export function labelTable(table: HTMLTableElement, keys: PhoneKeys, title = 0): void {
  const labels = headerLabels(table.tHead);
  const srOnly = headerSrOnly(table.tHead);
  const bodies = Array.from(table.tBodies).filter((b) => b.getAttribute("data-slot") !== EMPTY_SLOT);
  for (const section of table.tFoot ? [...bodies, table.tFoot] : bodies) {
    for (const row of Array.from(section.rows)) {
      const roles = cellRoles(row, Array.from(row.cells).some(isMoreCell) ? (rowKeys(row) ?? keys) : "all", rowTitle(row) ?? title);
      let col = 0;
      let more = false;
      dataCells(row).forEach((cell, i) => {
        const blank = isBlank(cell);
        const label = labels[col] && !blank ? labels[col] : null;
        setAttr(cell, "data-label", label);
        setAttr(cell, "data-label-sr", label && srOnly[col] ? "" : null);
        setAttr(cell, "data-phone-role", roles[i]);
        setAttr(cell, "data-phone-blank", blank && roles[i] !== "title" ? "" : null);
        if (roles[i] === "more" && !blank && !cell.hasAttribute(COL_HIDDEN)) more = true;
        col += span(ownSpan(cell));
      });
      setAttr(row, "data-phone-more", more ? "true" : null);
    }
  }
}

/** The parts of a MediaQueryList the watcher uses. */
export type PhoneMedia = {
  readonly matches: boolean;
  addEventListener(type: "change", listener: () => void): void;
  removeEventListener(type: "change", listener: () => void): void;
};

/** What `watchPhoneTable` needs from the page: the phone media query (null without matchMedia), and a watcher that
 *  calls `apply` when rows change (it returns its own stop). */
export type PhoneEnv = { media: PhoneMedia | null; observe: (apply: () => void) => () => void };

/** While the phone query matches: marks the table `data-phone-table`, labels it, and labels it again whenever its
 *  rows change (search, Show all rows, Columns, edits). At 640 px and up it writes nothing and watches nothing.
 *  Returns the cleanup. Its own writes are attributes, so a childList watcher never loops on them. */
export function watchPhoneTable(table: HTMLTableElement, keys: PhoneKeys, env: PhoneEnv, title = 0): () => void {
  const { media } = env;
  if (!media) return () => {};
  let stop: (() => void) | null = null;
  const sync = () => {
    stop?.();
    stop = null;
    if (!media.matches) return setAttr(table, "data-phone-table", null);
    setAttr(table, "data-phone-table", "");
    labelTable(table, keys, title);
    stop = env.observe(() => labelTable(table, keys, title));
  };
  sync();
  media.addEventListener("change", sync);
  return () => {
    media.removeEventListener("change", sync);
    stop?.();
  };
}
