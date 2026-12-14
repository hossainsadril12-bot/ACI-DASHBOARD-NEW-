import { EmptyState } from "@/components/data/empty-state";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { FILE_TYPE_LABEL, isFileType } from "@/lib/ingest/file-types";
import type { HistoryRow } from "@/store/datasets";
import { whenDhaka } from "./logic";
import { RestoreVersionButton } from "./restore-version-button";

/** Shown to a person limited to some businesses: files that cover every business are hidden from them (spec decision 5). */
const LIMITED_NOTE = "Files that cover more than your businesses are not listed here.";

/** `restore`: the admin's Restore button. `download`: the original file's Download link (the admin, an editor who sees
 *  every business). `limited`: the person sees only some businesses, so whole-company files are left out. The route and
 *  the action check again. */
export function HistoryTable({ rows, restore, download, limited = false }: {
  rows: HistoryRow[]; restore: boolean; download: boolean; limited?: boolean;
}) {
  const actions = restore || download;
  return (
    <Card>
      <CardHeader><CardTitle>Upload History</CardTitle></CardHeader>
      <CardContent>
        {rows.length === 0 ? (
          limited
            ? <EmptyState title="Nothing for your businesses yet" message={LIMITED_NOTE} />
            : <EmptyState title="No uploads yet" message="Uploaded files appear here with their original file." />
        ) : (
          <div className="overflow-x-auto">
            {limited && <p className="mb-3 text-sm text-muted-foreground">{LIMITED_NOTE}</p>}
            {/* Phone cards: type, what, rows, status and the actions under the time. */}
            <Table data-testid="history-table" phone={{ keys: [1, 2, 4, 5, 6] }}>
              <TableHeader>
                <TableRow>
                  <TableHead>When</TableHead><TableHead>Type</TableHead><TableHead>What</TableHead><TableHead>File</TableHead>
                  <TableHead className="text-right">Rows</TableHead><TableHead>Status</TableHead>
                  {actions && <TableHead><span className="sr-only">Actions</span></TableHead>}
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((r) => (
                  <TableRow key={r.versionId}>
                    <TableCell className="whitespace-nowrap">{whenDhaka(r.createdAt)}</TableCell>
                    <TableCell className="whitespace-nowrap">{isFileType(r.kind) ? FILE_TYPE_LABEL[r.kind] : r.kind}</TableCell>
                    <TableCell className="min-w-48">{r.label}</TableCell>
                    <TableCell className="max-w-56 truncate" title={r.fileName ?? undefined}>
                      {r.source === "manual" ? <Badge className="bg-sky-100 text-sky-800 dark:bg-sky-950/60 dark:text-sky-200">Manual edit</Badge> : (r.fileName ?? "")}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{(r.summary.rowCount as number | undefined) ?? ""}</TableCell>
                    <TableCell>{r.isActive && <Badge className="bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200">In use</Badge>}</TableCell>
                    {actions && (
                      <TableCell>
                        <div className="flex justify-end gap-2 max-sm:flex-wrap max-sm:justify-start">
                          {restore && !r.isActive && <RestoreVersionButton versionId={r.versionId} label={r.label} />}
                          {download && r.fileId !== null && (
                            <a href={`/api/uploads/${r.fileId}`} className={buttonVariants({ variant: "ghost", size: "sm" })}>Download</a>
                          )}
                        </div>
                      </TableCell>
                    )}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
        {rows.length === 200 && <p className="mt-2 text-xs text-muted-foreground">Showing the latest 200 uploads.</p>}
      </CardContent>
    </Card>
  );
}
