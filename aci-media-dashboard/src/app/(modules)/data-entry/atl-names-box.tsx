"use client";

import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { DialogFooter } from "@/components/ui/dialog";
import { FormSelect } from "@/components/ui/form-select";
import { normName } from "@/lib/names-normal";
import { plural, type NameRow } from "./atl-batch";
import type { NameChoice } from "./logic";
import { OddNameMark } from "./odd-name-mark";

type Action = NameChoice["action"];
export type Picks = Record<string, { action: Action; target: string | null }>;

const CHOICES: { action: Action; label: string }[] = [
  { action: "competitor", label: "New competitor" },
  { action: "own", label: "Our brand" },
  { action: "same", label: "Same as" },
];

export const defaultPicks = (rows: NameRow[]): Picks => Object.fromEntries(rows.map((r) => [r.key, { action: "competitor" as Action, target: null }]));

/** Starts each row from an answer already given (going Back and sorting again), else New competitor. */
export const seedPicks = (rows: NameRow[], decided: NameChoice[]): Picks =>
  Object.fromEntries(rows.map((r) => {
    const d = decided.find((c) => normName(c.name) === r.key);
    return [r.key, d ? { action: d.action, target: d.action === "same" ? d.target : null } : { action: "competitor" as Action, target: null }];
  }));

/** The "Same as" list for one row: never the brand itself. */
export const sameOptions = (row: NameRow) => row.options.filter((o) => normName(o.value) !== normName(row.name));

/** Done opens once every "Same as" row has its pick. */
export const canFinish = (rows: NameRow[], picks: Picks): boolean => rows.every((r) => picks[r.key]?.action !== "same" || !!picks[r.key]?.target);

export const toChoices = (rows: NameRow[], picks: Picks): NameChoice[] =>
  rows.map((r) => {
    const p = picks[r.key] ?? { action: "competitor" as Action, target: null };
    return { name: r.name, action: p.action, target: p.action === "same" ? p.target : null };
  });

/**
 * The decide-once box: each new TV brand name gets one answer that is used in every file it appears in.
 * Done sends the answers back to the card, which previews the files again.
 */
export function AtlNamesBox({ rows, files, readyCount, decided = [], onBack, onDone }: {
  rows: NameRow[]; files: number; decided?: NameChoice[]; readyCount: number; onBack: () => void; onDone: (choices: NameChoice[]) => void;
}) {
  const [picks, setPicks] = useState<Picks>(() => seedPicks(rows, decided));
  const uid = useId();
  const set = (key: string, p: Picks[string]) => setPicks((prev) => ({ ...prev, [key]: p }));
  return (
    <>
      <div className="space-y-1">
        <h3 className="font-semibold text-foreground">{`${plural(rows.length, "new brand", "new brands")} in ${plural(files, "file", "files")}`}</h3>
        <p className="text-sm text-muted-foreground">Decide each brand once. It is used in every file it appears in.</p>
      </div>
      <ul className="min-w-0 divide-y divide-border rounded-xl border border-border">
        {rows.map((r, i) => {
          const pick = picks[r.key] ?? { action: "competitor" as Action, target: null };
          const nameId = `${uid}-n${i}`;
          return (
            <li key={r.key} data-testid="atl-name-row" className="flex min-w-0 flex-col gap-2 px-4 py-3 md:flex-row md:items-start md:gap-4">
              <div className="min-w-0 space-y-0.5 md:w-2/5">
                <p id={nameId} className="text-sm font-medium break-words text-foreground">{r.name}</p>
                <OddNameMark name={r.name} />
                <p className="text-xs text-muted-foreground">{`Found in ${r.categories.join(", ")}`}</p>
              </div>
              <div className="min-w-0 flex-1 space-y-2">
                <div role="radiogroup" aria-labelledby={nameId} className="flex min-w-0 flex-wrap gap-x-4 gap-y-1">
                  {CHOICES.map((c) => (
                    <label key={c.action} className="flex min-h-11 items-center gap-2 text-sm whitespace-nowrap text-foreground md:min-h-8">
                      <input type="radio" name={`${uid}-r${i}`} value={c.action} checked={pick.action === c.action}
                        onChange={() => set(r.key, { action: c.action, target: c.action === "same" ? pick.target : null })}
                        className="size-4 accent-primary focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background focus-visible:outline-none" />
                      {c.label}
                    </label>
                  ))}
                </div>
                {pick.action === "same" && (
                  <>
                    <FormSelect aria-label={`${r.name} is the same as`} className="w-full" value={pick.target ?? ""} placeholder="Pick a brand…"
                      options={sameOptions(r)} onValueChange={(v) => set(r.key, { action: "same", target: v })} />
                    {sameOptions(r).length === 0 && <p className="text-sm text-muted-foreground">No other brands to pick.</p>}
                    {r.categories.length >= 2 && <p className="text-sm text-muted-foreground">In the other categories it is added as a new competitor.</p>}
                  </>
                )}
              </div>
            </li>
          );
        })}
      </ul>
      <DialogFooter className="flex-wrap">
        <Button variant="outline" onClick={onBack}>Back to the list</Button>
        <Button disabled={!canFinish(rows, picks)} onClick={() => onDone(toChoices(rows, picks))}>{`Done, ${plural(readyCount, "file", "files")} ready`}</Button>
      </DialogFooter>
    </>
  );
}
