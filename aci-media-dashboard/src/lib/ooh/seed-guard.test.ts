import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { hasClientFiles } from "@/lib/ingest/test-workbooks";

// The e2e OOH seed writes straight into a store, so it must only ever reach the run's own temp folder: a
// media-mind-e2e-* folder directly inside the OS temp folder (the same rule global-teardown deletes by).
// The store is mocked: these tests never open one.
const openStore = vi.fn(async () => { throw new Error("store opened"); });
vi.mock("@/store/client", async (orig) => ({ ...(await orig<typeof import("@/store/client")>()), openStore }));

const { isE2eTempStore } = await import("../../../e2e/temp-store");
const { seedOohSites } = await import("../../../e2e/ooh-seed");

const tmp = os.tmpdir();
const was = process.env.E2E_DATA_DIR;
afterEach(() => {
  if (was === undefined) delete process.env.E2E_DATA_DIR; else process.env.E2E_DATA_DIR = was;
  openStore.mockClear();
});

describe("isE2eTempStore", () => {
  it("takes a media-mind-e2e-* folder directly inside the OS temp folder", () => {
    expect(isE2eTempStore(path.join(tmp, "media-mind-e2e-1-2"))).toBe(true);
  });

  it.each([
    ["unset", undefined],
    ["empty", ""],
    ["a real data folder", path.resolve("/media-mind-data")],
    ["the right name outside the temp folder", path.resolve("/elsewhere/media-mind-e2e-1")],
    ["the right name nested deeper in the temp folder", path.join(tmp, "x", "media-mind-e2e-1")],
    ["another folder in the temp folder", path.join(tmp, "media-mind-data")],
    ["the temp folder itself", tmp],
  ])("refuses %s", (_, dir) => {
    expect(isE2eTempStore(dir)).toBe(false);
  });
});

describe("seedOohSites", () => {
  it("refuses a media-mind-e2e-* folder outside the temp folder, before opening a store", async () => {
    process.env.E2E_DATA_DIR = path.resolve("/elsewhere/media-mind-e2e-1");
    await expect(seedOohSites()).rejects.toThrow("seedOohSites runs only on the e2e temp store.");
    expect(openStore).not.toHaveBeenCalled();
  });

  it("refuses when E2E_DATA_DIR is unset", async () => {
    delete process.env.E2E_DATA_DIR;
    await expect(seedOohSites()).rejects.toThrow("seedOohSites runs only on the e2e temp store.");
    expect(openStore).not.toHaveBeenCalled();
  });

  // Positive control: a right folder gets past the guard to the (mocked) store.
  it.skipIf(!hasClientFiles)("goes on to the store for the run's temp folder", async () => {
    process.env.E2E_DATA_DIR = path.join(tmp, "media-mind-e2e-guard-test");
    await expect(seedOohSites()).rejects.toThrow("store opened");
    expect(openStore).toHaveBeenCalledTimes(1);
  });
});
