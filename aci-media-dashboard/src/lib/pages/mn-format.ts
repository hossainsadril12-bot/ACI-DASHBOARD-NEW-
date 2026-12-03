// BDT Mn text, kept in its own light module so client components can format figures without pulling in the FY spend
// builder (and its readers). fy-spend.ts re-exports both, so older importers keep working.

export function formatMn(n: number): string {
  const text = n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return `${/^-[0.,]+$/.test(text) ? text.slice(1) : text} BDT Mn`;
}

/** A figure already in BDT Mn, as `formatMn` shows it but without the unit (a column or caption names it). Not for raw
 *  BDT: atl.ts `mnNum` divides by a million first. */
export const mnText = (mn: number) => formatMn(mn).replace(/ BDT Mn$/, "");
