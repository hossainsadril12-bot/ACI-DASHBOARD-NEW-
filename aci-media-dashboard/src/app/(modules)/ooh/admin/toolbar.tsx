"use client";

import type { ReactNode } from "react";
import { ClipboardPaste, FileUp, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useOohAdmin } from "./admin-context";

/** The admin's site actions. Nothing renders for a viewer. `empty`: the page has no sites yet, so no Paste. `children`:
 *  a slot for more tools. (Pin placing starts from a site's row or pop-up, not here.) */
export function OohAdminToolbar({ empty = false, children }: { empty?: boolean; children?: ReactNode }) {
  const admin = useOohAdmin();
  if (!admin) return null;
  return (
    <div role="group" aria-label="Edit billboard sites" data-testid="ooh-admin-toolbar" className="flex min-w-0 flex-wrap items-center gap-2">
      <Button type="button" variant="outline" size="sm" onClick={() => admin.open({ kind: "master" })}><FileUp aria-hidden />Upload master sheet</Button>
      {!empty && <Button type="button" variant="outline" size="sm" onClick={() => admin.open({ kind: "paste" })}><ClipboardPaste aria-hidden />Paste from Excel</Button>}
      {children}
      <Button type="button" size="sm" onClick={() => admin.open({ kind: "add" })}><Plus aria-hidden />Add billboard</Button>
    </div>
  );
}
