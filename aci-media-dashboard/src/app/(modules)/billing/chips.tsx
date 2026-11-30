import { cn } from "@/lib/utils";
import type { AgeBucket } from "@/lib/rules";
import { BILL_STATUS_LABELS, type BillStatus } from "@/lib/bill-status";

const STATUS_CLASS: Record<BillStatus, string> = {
  payment_done: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200",
  cheque_in_hand: "bg-sky-100 text-sky-800 dark:bg-sky-950/60 dark:text-sky-200",
  cheque_in_counter: "bg-sky-100 text-sky-800 dark:bg-sky-950/60 dark:text-sky-200",
  finance_audit: "bg-amber-100 text-amber-900 dark:bg-amber-950/60 dark:text-amber-200",
  bill_error: "bg-red-100 text-red-800 dark:bg-red-950/60 dark:text-red-200",
  unpaid: "bg-gray-200 text-gray-700 dark:bg-slate-700 dark:text-foreground",
};

export function StatusChip({ status }: { status: BillStatus }) {
  return <span className={cn("rounded-full px-2 py-0.5 text-xs whitespace-nowrap", STATUS_CLASS[status])}>{BILL_STATUS_LABELS[status]}</span>;
}

const AGE_CLASS: Record<AgeBucket, string> = {
  fresh: "bg-muted text-gray-700 dark:text-foreground",
  yellow: "bg-amber-100 text-amber-900 dark:bg-amber-950/60 dark:text-amber-200",
  red: "bg-red-100 text-red-800 dark:bg-red-950/60 dark:text-red-200",
};

export function AgeChip({ days, bucket }: { days: number | null; bucket: AgeBucket | null }) {
  if (days === null || !bucket) return <span className="text-gray-400 dark:text-muted-foreground">–</span>;
  return <span className={cn("rounded-full px-2 py-0.5 text-xs whitespace-nowrap tabular-nums", AGE_CLASS[bucket])}>{days} {days === 1 ? "day" : "days"}</span>;
}
