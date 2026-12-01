import fs from "node:fs";
import os from "node:os";
import path from "node:path";

// Delete the run's temp store folder, and only a media-mind-e2e-* folder directly inside the OS temp folder.
// Same rule as e2e/global-teardown.ts, without its Neon clean-up: the Phase 3 demo writes only to the temp store.
export function removeTempStore(dir: string | undefined) {
  if (!dir) return;
  const tmp = path.resolve(os.tmpdir());
  const target = path.resolve(dir);
  if (path.dirname(target) !== tmp || !path.basename(target).startsWith("media-mind-e2e-")) return;
  const remove = () => fs.rmSync(target, { recursive: true, force: true });
  try {
    remove();
  } catch {
    // On Windows the server may still hold the store open here, so try again when the test process exits.
    process.once("exit", () => {
      try {
        remove();
      } catch {
        // Best effort: a leftover temp folder must not fail the run, but it is named so it can be deleted by hand.
        console.error(`Phase 3 demo: could not delete the temp store ${target}; delete it by hand.`);
      }
    });
  }
}

export default async function globalTeardown() {
  removeTempStore(process.env.DEMO3_DATA_DIR);
}
