import { CARD_GRID, StatCard } from "@/components/data/stat-card";
import { cn } from "@/lib/utils";
import { digitalCardText, digitalMonthText, usd, usdShort, type DigitalView } from "@/lib/pages/digital";
import { AdTable } from "./ad-table";
import { BarsChart, MonthlyChart } from "./digital-charts";

// The 2.2 body: five cards, two charts and the ads table. Only maps digitalView to markup.

/** Card notes wrap instead of cutting off on a phone, where the cards are two to a row. */
const Wrap = ({ children }: { children: string }) => <span className="whitespace-normal">{children}</span>;

export function DigitalPage({ view }: { view: DigitalView }) {
  return (
    <div className="space-y-6">
      <div data-card-grid="" className={cn("grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-5", CARD_GRID)}>
        {digitalCardText(view.cards).map((c) => (
          <StatCard key={c.id} label={c.label} testId={`dg-card-${c.id}`} tone={c.id === "spend" ? "accent" : "neutral"} value={c.value} note={<Wrap>{c.sub}</Wrap>} />
        ))}
      </div>
      <MonthlyChart prefix="dg" sub="USD" monthly={view.monthly} totalText={usdShort} columnText={digitalMonthText} />
      <BarsChart prefix="dg" title={view.bars.title} sub={view.bars.sub} items={view.bars.items} valueText={(n) => usd(n, 0)} />
      <AdTable view={view} />
    </div>
  );
}
