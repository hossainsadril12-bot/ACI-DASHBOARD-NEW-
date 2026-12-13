import { EmptyNote } from "@/components/data/empty-state";
import type { ReactNode } from "react";
import { CARD_GRID, StatCard } from "@/components/data/stat-card";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { acdNum, bdtText, cardNotes, grpText, mnNum, notOnAirText, pctText, wholePct, ZERO, type AtlView } from "@/lib/pages/atl";
import { cn } from "@/lib/utils";
import { GrpChart, SovChart, SovRanking } from "./atl-charts";
import { FormSelect } from "@/components/ui/form-select";
import { FIELD, formKey, HiddenFields, SELECT_W, SHOW } from "./controls";
import { OURS_TAG, TAG } from "./overview";

// 2.1 section B: one category in detail. Only maps atlView's detail to markup.

type Detail = NonNullable<AtlView["detail"]>;

const right = "text-right tabular-nums";
const brandCol = "sticky left-0 z-10 min-w-36 max-w-56 whitespace-normal shadow-[inset_-1px_0_0_var(--color-border)]";

function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className={FIELD}>{label}{children}</label>;
}

/** One GET form for the three choices; `from` tells the builder which category the form was on, so a new category starts at its defaults.
 *  Keyed on the view's choices: the selects are uncontrolled, so after a client navigation (a row link) they would
 *  otherwise keep the choices they were first drawn with. */
function Controls({ view, detail }: { view: AtlView; detail: Detail }) {
  return (
    <form key={formKey(view.overview.month, detail.slug, detail.month, detail.focus.key)} action="/atl#atl-detail" className="flex flex-wrap items-end gap-2">
      <HiddenFields pairs={[["month", view.overview.month], ["from", detail.slug]]} />
      <Field label="Category">
        <FormSelect name="cat" aria-label="Category" defaultValue={detail.slug} className={SELECT_W}
          groups={detail.categories.map((g) => ({ label: g.business, options: g.items.map((c) => ({ value: c.slug, label: c.name })) }))} />
      </Field>
      {detail.months.length > 0 && (
        <Field label="Month">
          <FormSelect name="cmonth" aria-label="Detail month" defaultValue={detail.month} className={SELECT_W}
            options={detail.months.map((m) => ({ value: m.key, label: m.label }))} />
        </Field>
      )}
      <Field label="Focus brand">
        <FormSelect name="focus" aria-label="Focus brand" defaultValue={detail.focus.key} className={SELECT_W}
          options={detail.focusOptions.map((o) => ({ value: o.key, label: o.label }))} />
      </Field>
      <button type="submit" aria-label="Show detail" className={SHOW}>Show</button>
    </form>
  );
}

/** Card notes wrap instead of cutting off on a phone, where the cards are two to a row. */
const Wrap = ({ children }: { children: string }) => <span className="whitespace-normal">{children}</span>;

/** A figure with its unit set smaller, so it stays on one line in a phone-width card. */
function Unit({ figure, unit }: { figure: string; unit: string }) {
  return <>{figure} <span className="text-sm font-medium text-muted-foreground">{unit}</span></>;
}

function Cards({ cards }: { cards: NonNullable<Detail["cards"]> }) {
  const notes = cardNotes(cards);
  const spend = mnNum(cards.sp);
  return (
    <div data-card-grid="" className={cn("grid grid-cols-2 lg:grid-cols-3 2xl:grid-cols-6", CARD_GRID)}>
      <StatCard label="GRP" testId="atl-card-grp" tone="accent" value={grpText(cards.grp)} note={<Wrap>{notes.grp}</Wrap>} />
      <StatCard label="Spend" testId="atl-card-spend" value={<Unit figure={spend} unit="BDT Mn" />} note={<Wrap>{notes.spend}</Wrap>} />
      <StatCard label="Share of voice" testId="atl-card-sov" tone="accent" value={pctText(cards.sov)} note={<Wrap>{notes.sov}</Wrap>} />
      <StatCard label="Share of spend (SOE)" testId="atl-card-soe" value={pctText(cards.soe)} note={<Wrap>{notes.soe}</Wrap>} />
      <StatCard label="1+ reach" testId="atl-card-reach" value={cards.reach > 0 ? wholePct(cards.reach) : ZERO} note={<Wrap>{notes.reach}</Wrap>} />
      <StatCard label="CPRP" testId="atl-card-cprp" value={cards.cprp > 0 ? <Unit figure={bdtText(cards.cprp)} unit="BDT" /> : ZERO} note={<Wrap>{notes.cprp}</Wrap>} />
    </div>
  );
}

function NotOnAir({ detail }: { detail: Detail }) {
  return (
    <div data-testid="atl-not-on-air" className="rounded-lg border border-border bg-gray-50 p-4 md:p-5 dark:bg-muted">
      <p className="font-semibold text-foreground">{`${detail.focus.label} · Not on air`}</p>
      <p className="mt-1 text-sm text-gray-600 dark:text-muted-foreground">{notOnAirText(detail)}</p>
    </div>
  );
}

const TAGS = {
  ours: { label: "Ours", cls: OURS_TAG, row: "bg-emerald-50/50 dark:bg-emerald-950/40" },
  aci: { label: "ACI", cls: "bg-blue-50 text-blue-700 ring-1 ring-blue-600/20 dark:bg-blue-950/60 dark:text-blue-300 dark:ring-blue-400/30", row: "bg-blue-50/40 dark:bg-blue-950/40" },
};

function SetTable({ detail }: { detail: Detail }) {
  const t = detail.setTotal;
  return (
    <Card className="min-w-0 xl:col-span-3">
      <CardHeader>
        <CardTitle>{detail.monthLabel ? `Competitive set · ${detail.monthLabel}` : "Competitive set"}</CardTitle>
        <CardDescription>Sorted by GRP · ACI brands highlighted</CardDescription>
      </CardHeader>
      {/* The table scrolls inside its card (the Table wrapper is overflow-x-auto); the page never scrolls sideways. */}
      <CardContent>
        {!detail.set.length ? (
          <EmptyNote>No brand was on air this month.</EmptyNote>
        ) : (
          // Phone cards: GRP, spend, SOV and SOE (so SOE starts shown; ACD and Spots start hidden).
          <Table data-testid="atl-set" searchLabel="Search competitive set" phone={{ keys: [1, 3, 4, 5] }} hiddenColumns={["ACD", "Spots"]}>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead className={cn(brandCol, "bg-gray-50 dark:bg-muted")}>Brand</TableHead>
                {["GRP", "ACD", "Spend (BDT Mn)", "SOV", "SOE", "1+ reach", "Spots", "CPRP"].map((h) => <TableHead key={h} className="text-right">{h}</TableHead>)}
              </TableRow>
            </TableHeader>
            <TableBody>
              {detail.set.map((s, i) => {
                const tag = s.tag ? TAGS[s.tag] : null;
                const bg = tag ? tag.row : "bg-card";
                return (
                  <TableRow key={`${i}-${s.name}`} data-testid="atl-set-row" className={cn("group", bg)}>
                    <TableCell className={cn(brandCol, tag ? "bg-[inherit]" : "bg-card")}>
                      <span className="inline-flex flex-wrap items-center gap-x-1.5 gap-y-1">
                        <span className={cn("text-foreground", tag && "font-semibold")}>{s.name}</span>
                        {tag && <span className={cn(TAG, tag.cls)}>{tag.label}</span>}
                      </span>
                    </TableCell>
                    <TableCell className={right}>{grpText(s.grp)}</TableCell>
                    <TableCell className={right}>{s.acd > 0 ? acdNum(s.acd) : ZERO}</TableCell>
                    <TableCell className={right}>{mnNum(s.sp)}</TableCell>
                    <TableCell className={cn(right, "font-medium text-foreground")}>{pctText(s.sov)}</TableCell>
                    <TableCell className={right}>{pctText(s.soe)}</TableCell>
                    <TableCell className={right}>{s.reach > 0 ? wholePct(s.reach) : ZERO}</TableCell>
                    <TableCell className={right}>{grpText(s.spots)}</TableCell>
                    <TableCell className={right}>{s.cprp > 0 ? bdtText(s.cprp) : ZERO}</TableCell>
                  </TableRow>
                );
              })}
              <TableRow data-testid="atl-set-total" data-total-row className="bg-muted-strong font-semibold hover:bg-muted-strong">
                <TableCell className={cn(brandCol, "bg-muted-strong text-foreground")}>Total</TableCell>
                <TableCell className={right}>{grpText(t.grp)}</TableCell>
                <TableCell />
                <TableCell className={right}>{mnNum(t.sp)}</TableCell>
                <TableCell className={right}>100%</TableCell>
                <TableCell className={right}>100%</TableCell>
                <TableCell />
                <TableCell className={right}>{grpText(t.spots)}</TableCell>
                <TableCell />
              </TableRow>
            </TableBody>
          </Table>
        )}
      </CardContent>
    </Card>
  );
}

export function Detail({ view, detail }: { view: AtlView; detail: Detail }) {
  return (
    <section id="atl-detail" data-testid="atl-detail" aria-label={`${detail.title} · TV competitive monitoring`} className="scroll-mt-20 space-y-6">
      <Card className="min-w-0">
        <CardHeader>
          <CardTitle>{`${detail.title} · TV competitive monitoring`}</CardTitle>
          {detail.sub && <CardDescription>{detail.sub}</CardDescription>}
        </CardHeader>
        <CardContent className="space-y-5">
          <Controls view={view} detail={detail} />
          {detail.cards ? <Cards cards={detail.cards} /> : <NotOnAir detail={detail} />}
        </CardContent>
      </Card>
      {/* Each chart has a full-width row, so up to 16 months fit side by side on a desktop without scrolling. */}
      <GrpChart detail={detail} />
      <SovChart detail={detail} />
      <div className="grid gap-6 xl:grid-cols-5">
        <SetTable detail={detail} />
        <div className="min-w-0 xl:col-span-2"><SovRanking detail={detail} /></div>
      </div>
    </section>
  );
}
