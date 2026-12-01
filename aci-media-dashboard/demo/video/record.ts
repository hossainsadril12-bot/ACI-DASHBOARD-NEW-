import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { runDir } from "../demo3-paths";
import { freeOut, mux, seconds } from "./mux";

// Records the Bangla client video in one command: npm run video:phase3
// 1. makes the voice clips (make-clips.ts, only edited lines are remade), 2. runs the Phase 3 demo headless with video
// into a fresh run folder, 3. lays each clip at its caption's start time and encodes the MP4 into demo-videos, under a
// name that is never one that exists already. `npm run video:phase3 -- --silent` skips the voice: a silent MP4.
// DEMO_CLIPS_DIR sets the clips folder (default demo-videos/clips-bn); DEMO_PACE still applies to a silent run.

const silent = process.argv.includes("--silent");
const videosDir = path.resolve("..", "demo-videos");
const clipsDir = process.env.DEMO_CLIPS_DIR ?? path.join(videosDir, "clips-bn");

function step(what: string, args: string[], env: NodeJS.ProcessEnv): void {
  console.log(`\n== ${what}`);
  const r = spawnSync(process.execPath, args, { stdio: "inherit", env });
  if (r.status !== 0) throw new Error(`${what} failed (exit ${r.status ?? r.signal}).`);
}

/** The demo's recording: the largest video.webm in the run folder (the sign-in setup records a short one too). */
function findVideo(dir: string): string {
  const videos = (fs.readdirSync(dir, { recursive: true }) as string[])
    .filter((f) => path.basename(f) === "video.webm")
    .map((f) => path.join(dir, f));
  if (videos.length === 0) throw new Error(`No video.webm under ${dir}.`);
  return videos.reduce((a, b) => (fs.statSync(b).size > fs.statSync(a).size ? b : a));
}

function today(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

async function main() {
  const dir = runDir(); // also fixes DEMO3_RUN_STAMP, so the demo writes into this same folder
  if (!silent) step("Voice clips", ["--import", "tsx", "demo/video/make-clips.ts", clipsDir], process.env);

  const env: NodeJS.ProcessEnv = { ...process.env, DEMO_VIDEO: "1", DEMO_HEADLESS: "1" };
  if (silent) delete env.DEMO_CLIPS_DIR;
  else env.DEMO_CLIPS_DIR = clipsDir;
  step("Phase 3 demo", [path.join("node_modules", "@playwright", "test", "cli.js"), "test", "--config", "playwright.demo3.config.ts"], env);

  const video = findVideo(dir);
  const timelineFile = path.join(dir, "timeline.json");
  if (!fs.existsSync(timelineFile)) throw new Error(`No timeline.json in ${dir}.`);
  const out = freeOut(videosDir, `phase3-client-bn-${today()}`, fs.existsSync);

  console.log(`\n== MP4\n${video}\n-> ${out}`);
  const placed = await mux(video, timelineFile, silent ? path.join(dir, "no-clips") : clipsDir, out);
  console.log(`\nDone: ${path.resolve(out)}\n${placed} voice clips, ${(await seconds(out)).toFixed(1)} s`);
}

main().catch((e: Error) => {
  console.error(e.message);
  process.exit(1);
});
