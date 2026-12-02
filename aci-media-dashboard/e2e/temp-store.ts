import os from "node:os";
import path from "node:path";

/** The run's own temp store folder: a media-mind-e2e-* folder directly inside the OS temp folder. Nothing else is. */
export function isE2eTempStore(dir: string | undefined): dir is string {
  if (!dir) return false;
  const target = path.resolve(dir);
  return path.dirname(target) === path.resolve(os.tmpdir()) && path.basename(target).startsWith("media-mind-e2e-");
}
