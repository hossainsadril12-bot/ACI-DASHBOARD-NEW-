import { openStore, type Store } from "./client";
import { keepTestStore } from "./open-test-stores";

/** A fresh, empty, migrated store in memory. Never touches a real data dir. Closed for you when the test file ends. */
export async function createTestStore(): Promise<Store> {
  return keepTestStore(await openStore(":memory:"));
}
