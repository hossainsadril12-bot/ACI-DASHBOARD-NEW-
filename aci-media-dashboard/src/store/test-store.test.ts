import { describe, expect, it } from "vitest";
import { closeTestStores } from "./open-test-stores";
import { createTestStore } from "./test-store";

describe("closeTestStores", () => {
  it("closes every store the file opened, also one a test closed itself", async () => {
    const stores = [await createTestStore(), await createTestStore()];
    await stores[0].$client.execute("SELECT 1");
    stores[0].$client.close();
    closeTestStores();
    for (const s of stores) await expect(s.$client.execute("SELECT 1")).rejects.toThrow(/closed/);
  });

  it("leaves a store opened afterwards usable", async () => {
    closeTestStores();
    const store = await createTestStore();
    expect((await store.$client.execute("SELECT 1 AS n")).rows[0].n).toBe(1);
  });
});
