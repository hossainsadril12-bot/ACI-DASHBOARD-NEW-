import { STALE_MESSAGE } from "@/store/datasets";
import type { Store, StoreTx } from "@/store/client";
import { ValidationError } from "./errors";

/** True for the libSQL errors a second overlapping write transaction gets while the first holds the lock. */
export function isLockError(e: unknown): boolean {
  const code = (e as { code?: unknown } | null)?.code;
  const msg = e instanceof Error ? e.message : "";
  return code === "TRANSACTION_ACTIVE" || code === "SQLITE_BUSY" || /database is locked/i.test(msg);
}

/** Runs a save's transaction; the loser of two overlapping saves gets the same refusal as a stale version. */
export async function saveTx<T>(store: Store, fn: (tx: StoreTx) => Promise<T>): Promise<T> {
  try {
    return await store.transaction(fn);
  } catch (e) {
    if (isLockError(e)) throw new ValidationError(STALE_MESSAGE);
    throw e;
  }
}
