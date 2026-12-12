"use client";

import { useState, type ComponentType, type ReactElement, type ReactNode } from "react";
import { Download } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { DownloadPageId, SourceItem } from "@/server/download/sources";
import { cn } from "@/lib/utils";

// The page-header Download menu: the original uploaded Excel behind the page (Source Excel), and this page as shown
// (Excel, CSV, PDF or PowerPoint, with the filters it is showing). Items are real links, so a download is a plain request to the
// server. The server render and the first client render have no search string; it is read from the address when the menu opens and
// put in the page links, so middle-click and copy link carry the filters too.

const ITEM = "min-h-9";

/** The menu parts the items are built from. The menu uses the real ones; a test hands in plain elements, since the real
 *  parts only exist inside an open menu (which the server render does not draw). */
export type MenuParts = {
  Group: ComponentType<{ children?: ReactNode }>;
  Label: ComponentType<{ children?: ReactNode }>;
  Item: ComponentType<{ children?: ReactNode; className?: string; disabled?: boolean; render?: ReactElement<Record<string, unknown>> }>;
  Separator: ComponentType;
};
const REAL: MenuParts = { Group: DropdownMenuGroup, Label: DropdownMenuLabel, Item: DropdownMenuItem as MenuParts["Item"], Separator: DropdownMenuSeparator };

/** The search string the page links carry: read from the address when the menu opens, kept as it was when it closes. */
export const searchOnOpen = (open: boolean, previous: string, read: () => string): string => (open ? read() : previous);

export function DownloadMenuItems({ page, sources, search, parts = REAL }: { page: DownloadPageId; sources: SourceItem[]; search: string; parts?: MenuParts }) {
  const { Group, Label, Item, Separator } = parts;
  const formats = [
    { ext: "xlsx", label: "Excel (.xlsx)" }, { ext: "csv", label: "CSV (.csv)" },
    { ext: "pdf", label: "PDF (.pdf)" }, { ext: "pptx", label: "PowerPoint (.pptx)" },
  ] as const;
  return (
    <>
      {sources.length > 0 && (
        <>
          <Group>
            <Label>Source Excel</Label>
            {sources.map((s) =>
              s.fileName === null ? (
                <Item key={s.dataset} disabled className={ITEM}>No uploaded file</Item>
              ) : (
                <Item key={s.dataset} className={cn(ITEM, "items-start")}
                  render={<a href={`/api/download/source/${encodeURIComponent(s.dataset)}`} download />}>
                  <span className="flex min-w-0 flex-col">
                    <span className="break-all">{s.fileName}</span>
                    {s.edited && <span className="text-xs text-muted-foreground">Last uploaded file. Later edits are not in it.</span>}
                  </span>
                </Item>
              ),
            )}
          </Group>
          <Separator />
        </>
      )}
      <Group>
        <Label>This page as shown</Label>
        {formats.map((f) => {
          const base = `/api/download/${page}/${f.ext}`;
          return (
            <Item key={f.ext} className={ITEM} render={<a href={`${base}${search}`} download />}>
              {f.label}
            </Item>
          );
        })}
      </Group>
    </>
  );
}

export function DownloadMenu({ page, sources }: { page: DownloadPageId; sources: SourceItem[] }) {
  // Empty on the server and on the first client render (no hydration mismatch); read from the address on open.
  const [search, setSearch] = useState("");
  return (
    <DropdownMenu onOpenChange={(open) => setSearch((prev) => searchOnOpen(open, prev, () => window.location.search))}>
      <DropdownMenuTrigger data-testid="download-menu" className={cn(buttonVariants({ variant: "outline", size: "lg" }), "max-sm:flex-1")}>
        <Download aria-hidden />
        Download
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-auto min-w-64 max-w-[calc(100vw-2rem)]">
        <DownloadMenuItems page={page} sources={sources} search={search} />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
