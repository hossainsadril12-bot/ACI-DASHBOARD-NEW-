import fs from "node:fs";
import path from "node:path";
import { isE2eTempStore } from "./temp-store";

// Delete the run's temp store folder, and only a media-mind-e2e-* folder directly inside the OS temp folder.
function removeTempStore(dir: string | undefined) {
  if (!isE2eTempStore(dir)) return;
  const target = path.resolve(dir);
  const remove = () => fs.rmSync(target, { recursive: true, force: true });
  try {
    remove();
  } catch {
    // On Windows the dev server still holds the store open here, so try again when the test process exits.
    process.once("exit", () => {
      try {
        remove();
      } catch {
        // Best effort: a leftover temp folder must not fail the run.
      }
    });
  }
}

export default async function globalTeardown() {
  removeTempStore(process.env.E2E_DATA_DIR);
}
