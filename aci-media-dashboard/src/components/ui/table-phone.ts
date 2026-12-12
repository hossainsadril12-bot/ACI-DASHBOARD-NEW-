// The table's phone cards (under 640 px): which header text labels each body cell, and which cells show on the card
// face. Pure DOM reads and attribute writes, so it can be tested on plain objects. `Table` (table-root.tsx) runs it;
// the card CSS in globals.css reads the attributes it writes.

/** Column indexes (0 = first column) shown on the card face, or every column (edit tables). */
export type PhoneKeys = number[] | "all";
/** A table's phone choice. Omitted keys mean DEFAULT_PHONE_KEYS. */
export type PhoneOptions = { keys?: PhoneKeys };

/** The first 5 columns after the title. */
export const DEFAULT_PHONE_KEYS: PhoneKeys = [1, 2, 3, 4, 5];
/** Phone means under 640 px (Tailwind `sm`). */
export const PHONE_QUERY = "(width < 40rem)";

/** The hidden Show all cell `TableRow` appends: never a field, never labelled. */
const MORE_SLOT = "phone-more";
/** The table search's "No rows match" body: never a card of fields. */
const EMPTY_SLOT = "table-search-empty";

type Role = "title" | "key" | "more";

const isMoreCell = (cell: Element) => cell.getAttribute("data-slot") === MORE_SLOT;
const dataCells = (row: HTMLTableRowElement) => Array.from(row.cells).filter((c) => !isMoreCell(c));
const span = (n: number) => (n > 0 ? n : 1);
const textOf = (el: Element) => (el.textContent ?? "").replace(/\s+/g, " ").trim();

/** Sets an attribute only when it changes; null removes it. */
function setAttr(el: Element, name: string, value: string | null) {
  if (value === null) {
    if (el.hasAttribute(name)) el.removeAttribute(name);
  } else if (el.getAttribute(name) !== value) el.setAttribute(name, value);
}

/** Header text per column index for the LAST header row, expanding colSpan. Two-row headers prefix the group
 *  label: "Oct'26 · Spend". Empty header text → "" (the cell then shows its value with no label). */
export function headerLabels(thead: HTMLTableSectionElement | null): string[] {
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
        for (let dc = 0; dc < span(cell.colSpan); dc++) grid[r + dr][col + dc] = cell;
      col += span(cell.colSpan);
    }
  });
  const width = Math.max(0, ...grid.map((r) => r.length));
  return Array.from({ length: width }, (_, col) => {
    const parts: string[] = [];
    const seen = new Set<Element>();
    for (const r of grid) {
      const cell = r[col];
      if (!cell || seen.has(cell)) continue;
      seen.add(cell);
      const text = textOf(cell);
      if (text) parts.push(text);
    }
    return parts.join(" · ");
  });
}

/** For one body row: which cells are the title (index 0), key (in keys), or more (the rest). Respects colSpan. */
export function cellRoles(row: HTMLTableRowElement, keys: PhoneKeys): Role[] {
  let col = 0;
  return dataCells(row).map((cell, i) => {
    const start = col;
    col += span(cell.colSpan);
    if (i === 0) return "title";
    if (keys === "all") return "key";
    for (let c = start; c < col; c++) if (keys.includes(c)) return "key";
    return "more";
  });
}

/** Writes data-label, data-phone-role="title|key|more" on each body cell and data-phone-more="true" on the row
 *  when it has any "more" cell. Idempotent. Skips the "No rows match" body. The tfoot's rows are labelled the same
 *  way: a total row is the last card. */
export function labelTable(table: HTMLTableElement, keys: PhoneKeys): void {
  const labels = headerLabels(table.tHead);
  const bodies = Array.from(table.tBodies).filter((b) => b.getAttribute("data-slot") !== EMPTY_SLOT);
  for (const section of table.tFoot ? [...bodies, table.tFoot] : bodies) {
    for (const row of Array.from(section.rows)) {
      const roles = cellRoles(row, keys);
      let col = 0;
      dataCells(row).forEach((cell, i) => {
        setAttr(cell, "data-label", labels[col] || null);
        setAttr(cell, "data-phone-role", roles[i]);
        col += span(cell.colSpan);
      });
      setAttr(row, "data-phone-more", roles.includes("more") ? "true" : null);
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
export function watchPhoneTable(table: HTMLTableElement, keys: PhoneKeys, env: PhoneEnv): () => void {
  const { media } = env;
  if (!media) return () => {};
  let stop: (() => void) | null = null;
  const sync = () => {
    stop?.();
    stop = null;
    if (!media.matches) return setAttr(table, "data-phone-table", null);
    setAttr(table, "data-phone-table", "");
    labelTable(table, keys);
    stop = env.observe(() => labelTable(table, keys));
  };
  sync();
  media.addEventListener("change", sync);
  return () => {
    media.removeEventListener("change", sync);
    stop?.();
  };
}
