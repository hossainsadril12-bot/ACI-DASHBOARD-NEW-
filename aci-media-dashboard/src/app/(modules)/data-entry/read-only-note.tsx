import Link from "next/link";
import { Lock } from "lucide-react";
import type { DataEntryLock } from "./rights";

/** The note over 6.1 Upload Data and 6.2 Manual Entry for someone who only reads. Nothing for the admin or an editor. */
export function ReadOnlyNote({ lock, what }: { lock: DataEntryLock; what: "upload" | "edit" }) {
  if (lock === null) return null;
  return (
    <p className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg border border-border bg-gray-50 px-4 py-3 text-sm text-gray-700 dark:bg-muted dark:text-foreground">
      <Lock className="size-4 shrink-0 text-muted-foreground" aria-hidden />
      {lock === "sign-in" ? (
        <>
          <span>{`Sign in to ${what}.`}</span>
          <Link href="/sign-in" className="font-medium text-primary underline underline-offset-2">Sign in</Link>
        </>
      ) : (
        <span>Your access is read only.</span>
      )}
    </p>
  );
}
