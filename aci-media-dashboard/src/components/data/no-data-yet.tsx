import Link from "next/link";
import { FileSpreadsheet } from "lucide-react";
import type { CardKey } from "@/lib/ingest/cards";
import { buttonVariants } from "@/components/ui/button";
import { EmptyState } from "./empty-state";

/** A built page with no data: names the file; the admin can jump to its upload card. */
export function NoDataYet({ fileName, card, admin, note }: { fileName: string; card: CardKey | null; admin: boolean; note?: string }) {
  return (
    <EmptyState icon={FileSpreadsheet} title="No data yet" className="border-[#AEBCCB] bg-card dark:border-input dark:bg-card" message={`This page needs the ${fileName} file.`}>
      {note ? (
        <p className="text-sm text-muted-foreground">{note}</p>
      ) : admin && card ? (
        <Link href={`/data-entry#card-${card}`} className={buttonVariants({ size: "lg" })}>Upload it</Link>
      ) : (
        !admin && <p className="text-sm text-muted-foreground">Not uploaded yet. The admin uploads it in Data Entry.</p>
      )}
    </EmptyState>
  );
}
