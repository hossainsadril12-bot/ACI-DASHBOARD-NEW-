import fs from "node:fs";
import path from "node:path";

/**
 * Runs `work` (a recording) for the run folder `dir`. On success the folder is deleted: its raw video shows his data,
 * and the MP4 is all that should stay. On failure it is kept for debugging and its path printed. Only a run-<digits>
 * folder (demo/demo3-paths.ts) is ever deleted.
 */
export async function withRunFolder<T>(dir: string, work: () => Promise<T>): Promise<T> {
  let result: T;
  try {
    result = await work();
  } catch (e) {
    console.error(`Kept the run folder for debugging: ${dir}`);
    throw e;
  }
  if (/^run-\d+$/.test(path.basename(dir))) {
    try {
      fs.rmSync(dir, { recursive: true, force: true });
    } catch {
      // The MP4 is made; a folder Windows still holds open must not fail the run, but it is named for deleting by hand.
      console.error(`Could not delete the run folder ${dir}; it holds the raw video, so delete it by hand.`);
    }
  }
  return result;
}
