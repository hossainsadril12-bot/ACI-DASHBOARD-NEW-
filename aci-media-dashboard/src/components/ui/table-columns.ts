// The Columns menu of a big table (owner, 13 Dec): which columns a table has, which the reader hid, and how each cell
// shows. Pure, so the DOM code in table-columns-menu.tsx stays a thin layer over it.

/** A table with this many named columns (or more) gets the Columns menu. 9: the owner's list (13 Dec) includes Home's
 *  brand table and the ATL tables, each the row name and 8 figures. */
export const BIG_TABLE_COLUMNS = 9;

export type SpanCell = { colSpan: number; rowSpan: number };
/** `skip`: a cell that is not a data column (the phone cards' Show all cell): its columns get no name. */
export type HeadCell = SpanCell & { text: string; skip?: boolean };

/** Big: BIG_TABLE_COLUMNS or more named columns. */
export const isBigTable = (labels: number | readonly (string | null)[]) =>
  (typeof labels === "number" ? labels : labels.filter((l) => l !== null).length) >= BIG_TABLE_COLUMNS;

/** Each cell's first column, row by row, stepping past columns a cell in a row above still spans down into. */
export function place(rows: readonly (readonly SpanCell[])[]): number[][] {
  const below: number[] = [];
  return rows.map((row) => {
    let col = 0;
    const starts = row.map((cell) => {
      while ((below[col] ?? 0) > 0) col++;
      const start = col;
      const span = Math.max(1, cell.colSpan || 1);
      for (let i = start; i < start + span; i++) below[i] = Math.max(1, cell.rowSpan || 1);
      col += span;
      return start;
    });
    for (let i = 0; i < below.length; i++) below[i] = Math.max(0, (below[i] ?? 0) - 1);
    return starts;
  });
}

/** One name per column: the headings over it, top to bottom, joined ("TV · Spend"); "Column N" when it has none;
 *  null under a `skip` cell (not offered in the menu). */
export function headerLabels(rows: readonly (readonly HeadCell[])[]): (string | null)[] {
  const starts = place(rows);
  const names: string[][] = [];
  const skipped = new Set<number>();
  rows.forEach((row, r) =>
    row.forEach((cell, i) => {
      const text = cell.text.replace(/\s+/g, " ").trim();
      for (let col = starts[r][i]; col < starts[r][i] + Math.max(1, cell.colSpan || 1); col++) {
        names[col] ??= [];
        if (cell.skip) skipped.add(col);
        if (text && names[col].at(-1) !== text) names[col].push(text);
      }
    }),
  );
  return Array.from({ length: names.length }, (_, col) =>
    skipped.has(col) ? null : names[col]?.length ? names[col].join(" · ") : `Column ${col + 1}`);
}

/** How each cell shows: hidden when every column under it is hidden, else spanning only its shown columns. */
export function cellPlan(rows: readonly (readonly SpanCell[])[], hidden: ReadonlySet<number>): { hide: boolean; span: number }[][] {
  const starts = place(rows);
  return rows.map((row, r) =>
    row.map((cell, i) => {
      let span = 0;
      for (let col = starts[r][i]; col < starts[r][i] + Math.max(1, cell.colSpan || 1); col++) if (!hidden.has(col)) span++;
      return { hide: span === 0, span };
    }),
  );
}

/** Columns that always show: the first, and the row name when it is another column (the phone card's title). */
export const lockedColumns = (title = 0): ReadonlySet<number> => new Set([0, title]);

/** The hidden columns by position. Kept by heading, so a tick follows its column; a locked column always shows. */
export function hiddenIndexes(labels: readonly (string | null)[], hiddenLabels: readonly string[], locked: ReadonlySet<number> = lockedColumns()): Set<number> {
  const out = new Set<number>();
  labels.forEach((label, i) => {
    if (!locked.has(i) && label !== null && hiddenLabels.includes(label)) out.add(i);
  });
  return out;
}

/** Tick (show) or untick (hide) a column. A locked column can't be hidden. */
export function toggleColumn(
  labels: readonly (string | null)[], hiddenLabels: readonly string[], label: string, show: boolean, locked: ReadonlySet<number> = lockedColumns(),
): string[] {
  const rest = hiddenLabels.filter((l) => l !== label);
  return show || labels.some((l, i) => l === label && locked.has(i)) ? rest : [...rest, label];
}

/** The stored headings, or null when the reader has made no choice (or it is unreadable): the table's default then. */
export function parseHiddenLabels(raw: string | null): string[] | null {
  if (!raw) return null;
  try {
    const value: unknown = JSON.parse(raw);
    return Array.isArray(value) ? value.filter((x): x is string => typeof x === "string") : null;
  } catch {
    return null;
  }
}

/** A table's starting view (owner, 13 Dec): its important columns show, the rest start hidden. `hiddenByDefault` names
 *  the rest; a name the table does not have, or a locked column, is passed over. */
export function defaultHidden(labels: readonly (string | null)[], hiddenByDefault: readonly string[], locked: ReadonlySet<number> = lockedColumns()): string[] {
  return labels.filter((label, i): label is string => label !== null && !locked.has(i) && hiddenByDefault.includes(label));
}

/** The month headings a month table starts without: all but the last `count` reported months. `reported` is how many
 *  months have figures (they come first), or one flag per month. */
export function monthsHiddenByDefault(months: readonly string[], reported: number | readonly boolean[], count = 3): string[] {
  const shown = months.map((_, i) => (typeof reported === "number" ? i < reported : !!reported[i]));
  const keep = new Set(shown.flatMap((on, i) => (on ? [i] : [])).slice(-count));
  return months.filter((_, i) => !keep.has(i));
}

/** Where a table's choice lives in this browser: per page, per table in page order. */
export const columnsKey = (pathname: string, index: number) => `aci.table-columns:${pathname}#${index}`;
