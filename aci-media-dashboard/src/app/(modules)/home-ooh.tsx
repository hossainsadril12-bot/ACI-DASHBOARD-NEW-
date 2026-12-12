import Link from "next/link";
import { NoDataYet } from "@/components/data/no-data-yet";
import { FigureValue } from "@/components/data/stat-card";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { DIVISIONS } from "@/lib/ooh/divisions";
import { DIVISION_PATHS, MAP_VIEWBOX } from "@/lib/ooh/map-geometry";
import type { HomeOoh } from "@/lib/pages/home-ooh";
import { cn } from "@/lib/utils";

// 1 Home's OOH snapshot (from 2.3): a still mini map that links to 2.3, four figures and the sites ending in 60 days.
// A server component: no controls; the shared Table (for its phone cards) is its only client part. Every text comes from the builder; his names are React text.

const COLOR = new Map(DIVISIONS.map((d) => [d.name, d.color]));
const VIEWBOX = `${MAP_VIEWBOX.x} ${MAP_VIEWBOX.y} ${MAP_VIEWBOX.w} ${MAP_VIEWBOX.h}`;

function MiniMap({ map }: { map: NonNullable<HomeOoh["map"]> }) {
  return (
    <Link
      href="/ooh"
      data-testid="home-ooh-map"
      aria-label={map.label}
      className="block rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
    >
      <svg viewBox={VIEWBOX} aria-hidden className="mx-auto h-auto max-h-[360px] w-full">
        {DIVISION_PATHS.map((p) => (
          <path key={p.name} d={p.d} fill={COLOR.get(p.name)} className="stroke-white dark:stroke-slate-900" strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
        ))}
        {map.pins.map((p) => (
          <circle key={p.id} cx={p.x} cy={p.y} r={18} data-pin={p.id} className="fill-[#1e2a5a] stroke-white" strokeWidth={1} vectorEffect="non-scaling-stroke">
            <title>{p.label}</title>
          </circle>
        ))}
      </svg>
    </Link>
  );
}

function Ending({ ending }: { ending: NonNullable<HomeOoh["ending"]> }) {
  return (
    <div className="space-y-2">
      <h3 className="text-sm font-medium">Ending in 60 days</h3>
      {/* Phone cards: brand and end date under the site. */}
      <Table className="w-full table-auto text-sm" phone={{ keys: [1, 2] }}
        container={{ "data-testid": "home-ooh-ending", tabIndex: 0, role: "region", "aria-label": "Sites ending in 60 days", className: "overflow-x-auto rounded-md" }}>
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead>Site</TableHead>
            <TableHead>Brand</TableHead>
            <TableHead className="text-right">Ends</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {ending.rows.map((r) => (
            <TableRow key={r.id}>
              <TableCell className="font-medium whitespace-normal break-words text-foreground">{r.location}</TableCell>
              <TableCell className="whitespace-normal break-words">{r.brand}</TableCell>
              <TableCell className="text-right whitespace-nowrap tabular-nums">{r.ends}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      {ending.more && <p className="text-xs text-muted-foreground">{ending.more}</p>}
    </div>
  );
}

export function OohSnapshot({ snap, admin }: { snap: HomeOoh; admin: boolean }) {
  return (
    <Card data-testid="home-ooh" className="min-w-0">
      <CardHeader>
        <CardTitle>{snap.title}</CardTitle>
        <CardDescription>{snap.sub}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {!snap.hasData ? (
          <NoDataYet fileName="Billboard master sheet" card={null} admin={admin} note={admin ? "Upload it on the OOH page." : "Not uploaded yet. The admin uploads it on the OOH page."} />
        ) : snap.message ? (
          <p className="py-2 text-sm text-muted-foreground">{snap.message}</p>
        ) : (
          <div className="grid gap-6 lg:grid-cols-5">
            {snap.map && (
              <div className="min-w-0 lg:col-span-2">
                <MiniMap map={snap.map} />
              </div>
            )}
            <div className="min-w-0 space-y-4 lg:col-span-3">
              <dl className="grid grid-cols-2 gap-4">
                {snap.figures?.map((f) => (
                  <div key={f.label} data-testid="home-ooh-figure" className="min-w-0">
                    <dt className="text-xs text-muted-foreground">{f.label}</dt>
                    <dd
                      {...(f.warn ? { "data-warn": "true" } : {})}
                      className={cn("mt-1 text-lg font-semibold tabular-nums", f.warn ? "text-amber-700 dark:text-amber-400" : "text-foreground")}
                    >
                      <span className="whitespace-nowrap"><FigureValue value={f.value} unit={f.unit} /></span>
                    </dd>
                    <dd className="text-xs text-muted-foreground">{f.sub}</dd>
                  </div>
                ))}
              </dl>
              {snap.ending && <Ending ending={snap.ending} />}
            </div>
          </div>
        )}
        <Link href="/ooh" className="inline-flex min-h-10 max-sm:min-h-11 items-center text-sm font-medium text-primary underline-offset-2 hover:underline">Open OOH Media Performance</Link>
      </CardContent>
    </Card>
  );
}
