// The month columns a grid table puts on its phone cards (the shared Table's `phone.keys`), worked out from the page's
// own data, never a fixed month. Column indexes count from 0, the card title.

/** The last `count` reported months' columns, oldest first. `reported` is the page's own count of months reported
 *  (months after it are "not reported yet"); `first` is the first month's column. */
export function lastMonthColumns(reported: number, first: number, count = 3): number[] {
  const from = Math.max(0, reported - count);
  return Array.from({ length: reported - from }, (_, i) => first + from + i);
}

/** The columns of the first `count` months with a value (not blank, not 0, not missing). `first` is the first month's
 *  column. */
export function filledColumns(values: readonly (number | null | undefined)[], first: number, count = 5): number[] {
  const out: number[] = [];
  for (let i = 0; i < values.length && out.length < count; i++) if (values[i]) out.push(first + i);
  return out;
}
