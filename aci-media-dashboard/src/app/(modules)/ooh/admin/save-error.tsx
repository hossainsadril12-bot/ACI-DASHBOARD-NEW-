"use client";

import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { STALE_MESSAGE } from "@/lib/messages";

/** A refused write in red. When the sites changed since the page loaded, Reload fetches the latest so the admin can try again. */
export function SaveError({ error, onReload }: { error: string | null; onReload?: () => void }) {
  const router = useRouter();
  if (!error) return null;
  const stale = error === STALE_MESSAGE;
  return (
    <div role="alert" className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200">
      <p className="min-w-0 flex-1 break-words">{error}</p>
      {stale && (
        <Button type="button" size="xs" variant="outline" onClick={() => { onReload?.(); router.refresh(); }}>Reload</Button>
      )}
    </div>
  );
}
