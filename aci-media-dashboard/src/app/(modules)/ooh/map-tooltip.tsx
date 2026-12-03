import { formatMn } from "@/lib/pages/mn-format";
import type { OohPin, OohView } from "@/lib/pages/ooh";
import { cn } from "@/lib/utils";
import { photoUrl } from "./site-dialog";

// The hover / focus tooltip of the OOH map: one pin's details or one division's figures, placed by the map.

export const plural = (n: number, one: string) => `${n} ${n === 1 ? one : `${one}s`}`;

/** Where the tooltip points, in panel pixels, and the panel's width. */
export type Tip = { kind: "pin" | "division"; id: string; left: number; top: number; width: number };

export function MapTooltip({ tip, pin, division, fyLabel }: { tip: Tip; pin?: OohPin; division?: OohView["divisions"][number]; fyLabel: string }) {
  // Above the point, or below it near the top; kept inside the panel sideways.
  const x = Math.min(Math.max(tip.left, 130), Math.max(130, tip.width - 130));
  const below = tip.top < (pin?.photo ? 260 : 150);
  return (
    <div role="tooltip" style={{ left: x, top: tip.top }}
      className={cn("pointer-events-none absolute z-10 w-max max-w-60 -translate-x-1/2 rounded-lg border border-border bg-popover px-3 py-2.5 text-xs text-popover-foreground shadow-lg",
        below ? "translate-y-4" : "-translate-y-[calc(100%+12px)]")}>
      {pin && (
        <div className="space-y-0.5">
          {/* eslint-disable-next-line @next/next/no-img-element -- served by slice B's photo route */}
          {pin.photo && <img src={photoUrl(pin.photo)} alt="" className="mb-2 h-28 w-56 rounded-md object-cover" />}
          <p className="text-sm font-semibold text-foreground">{pin.location}</p>
          <p>{pin.brand}</p>
          {(pin.size || pin.vendor) && <p className="text-muted-foreground">{[pin.size, pin.vendor].filter(Boolean).join(" · ")}</p>}
          <p className="text-muted-foreground tabular-nums">{pin.period}</p>
          {pin.costText && <p className="font-medium tabular-nums">{`BDT ${pin.costText}`}</p>}
        </div>
      )}
      {division && (
        <div className="space-y-0.5">
          <p className="text-sm font-semibold text-foreground">{`${division.name} Division`}</p>
          <p>{`${plural(division.sites, "billboard site")} · ${division.live} live`}</p>
          <p className="tabular-nums">{`Contract cost: ${formatMn(division.contractMn)}`}</p>
          <p className="tabular-nums">{`${fyLabel}: ${formatMn(division.fyMn)}`}</p>
          {division.topBrands.length > 0 && (
            <ul className="mt-1.5 space-y-0.5 border-t border-border pt-1.5">
              {division.topBrands.map((b) => (
                <li key={b.brand} className="flex justify-between gap-4"><span className="truncate">{b.brand}</span><span className="tabular-nums text-muted-foreground">{b.sites}</span></li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
