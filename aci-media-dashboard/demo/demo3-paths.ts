import os from "node:os";
import path from "node:path";

/** This run's own subfolder for Playwright output (videos, traces), so a run never empties a folder that is kept. */
export function runDir(): string {
  // Digits only: the stamp becomes part of a folder path, so anything else gets a fresh one.
  if (!/^\d+$/.test(process.env.DEMO3_RUN_STAMP ?? "")) process.env.DEMO3_RUN_STAMP = String(Date.now());
  return path.join(process.env.DEMO_OUT_DIR ?? path.join(os.tmpdir(), "phase3-demo-runs"), `run-${process.env.DEMO3_RUN_STAMP}`);
}
