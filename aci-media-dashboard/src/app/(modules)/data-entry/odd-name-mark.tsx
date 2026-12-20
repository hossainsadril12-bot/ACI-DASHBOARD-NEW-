import { oddNameReason } from "@/lib/names-normal";
import { oddLeftOutLine } from "./logic";

/** Why a new name looks odd, next to the name; nothing when it is fine. */
export function OddNameMark({ name }: { name: string }) {
  const why = oddNameReason(name);
  return why ? <span className="text-xs text-warning-foreground">{why}</span> : null;
}

/** Under an Add all: how many odd names it left out. */
export function OddLeftOut({ count }: { count: number }) {
  const line = oddLeftOutLine(count);
  return line ? <p className="text-sm text-muted-foreground">{line}</p> : null;
}
