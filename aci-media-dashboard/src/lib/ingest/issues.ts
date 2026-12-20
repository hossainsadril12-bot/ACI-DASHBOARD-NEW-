/** The problems a reader found in cells, as warning lines for the Check before publishing screen. Never blocks. */

export type FixHint = "manual" | "excel" | "ooh";
export const FIX_LINE: Record<FixHint, string> = {
  manual: "Fix it in Manual Entry after publishing.",
  excel: "Fix the cell in Excel and upload again.",
  ooh: "Fix it on the OOH page after publishing.",
};
export type Where = { row: number; sheet?: string };
export type Issues = {
  /** left: "empty" for a reader that stores nothing (not 0) for a junk cell. */
  badNumber(at: Where, column: string, raw: unknown, left?: "empty"): void;
  readAs(at: Where, column: string, raw: unknown, value: number): void;
  missingName(at: Where, what: string): void;
  missingAmount(at: Where, column: string): void;
  lines(): string[];
};

const MAX_SHOWN = 5;
const MAX_VALUE = 40;
const KINDS = ["badNumber", "readAs", "missingName", "missingAmount"] as const;

/** 1 → "A", 27 → "AA". */
export function colLetter(c: number): string {
  let s = "";
  for (let n = c; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
}

const place = (at: Where) => (at.sheet ? `Sheet "${at.sheet}", row ${at.row}` : `Row ${at.row}`);
const shown = (raw: unknown) => {
  const t = String(raw).trim();
  return t.length > MAX_VALUE ? `${t.slice(0, MAX_VALUE)}…` : t;
};

export function issues(fix: FixHint): Issues {
  const found: Record<(typeof KINDS)[number], string[]> = { badNumber: [], readAs: [], missingName: [], missingAmount: [] };
  const add = (k: (typeof KINDS)[number], line: string) => { if (!found[k].includes(line)) found[k].push(line); };
  return {
    badNumber: (at, column, raw, left) => add("badNumber", `${place(at)}, ${column}: '${shown(raw)}' is not a number, ${left === "empty" ? "left empty" : "read as 0"}.`),
    readAs: (at, column, raw, value) => add("readAs", `${place(at)}, ${column}: '${shown(raw)}' read as ${value}.`),
    missingName: (at, what) => add("missingName", `${place(at)}: has amounts but no ${what}, skipped.`),
    missingAmount: (at, column) => add("missingAmount", `${place(at)}: ${column} is empty, read as 0.`),
    lines() {
      const out: string[] = [];
      for (const k of KINDS) {
        out.push(...found[k].slice(0, MAX_SHOWN));
        if (found[k].length > MAX_SHOWN) out.push(`…and ${found[k].length - MAX_SHOWN} more like this.`);
      }
      if (out.length) out.push(FIX_LINE[fix]);
      return out;
    },
  };
}
