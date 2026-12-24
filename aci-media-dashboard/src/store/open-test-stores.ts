import type { Store } from "./client";

// The stores createTestStore opened in this test file. vitest.setup.ts closes them when the file ends: libsql can
// crash the process when a database nobody closed is garbage collected. This file imports no code, so the setup file
// does not load the store before a test's own mocks are in place.
const opened: Store[] = [];

export function keepTestStore(store: Store): Store {
  opened.push(store);
  return store;
}

export function closeTestStores(): void {
  for (const store of opened.splice(0)) store.$client.close();
}
