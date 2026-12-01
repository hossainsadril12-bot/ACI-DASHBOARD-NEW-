import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { runDir } from "../demo3-paths";
import { freeOut, mux, seconds } from "./mux";
import { recordPlan } from "./plan";
import { withRunFolder } from "./run-folder";

// Records the client video in one command: npm run video:phase3 [-- --lang bn|en] [-- --silent]
// English by default (en-US-AndrewNeural, demo-videos/clips-en); --lang bn records the Bangla one.
// 1. makes the voice clips (make-clips.ts, only edited lines are remade), 2. runs the Phase 3 demo headless with video
// and DEMO_LANG captions into a fresh run folder, 3. lays each clip at its caption's start time and encodes
// phase3-client-<lang>-<date>.mp4 into demo-videos, under a name that is never one that exists already. --silent skips
// the voice: a silent MP4. DEMO_CLIPS_DIR sets the clips folder; DEMO_PACE still applies to a silent run.
// The run folder holds the raw video of his data: it is deleted once the MP4 is made, and kept (path printed) on failure.

const videosDir = path.resolve("..", "demo-videos");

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
  const { lang, silent, clipsDir, stem } = recordPlan(process.argv.slice(2), process.env, videosDir, today());
  const dir = runDir(); // also fixes DEMO3_RUN_STAMP, so the demo writes into this same folder
  await withRunFolder(dir, async () => {
    if (!silent) step("Voice clips", ["--import", "tsx", "demo/video/make-clips.ts", "--lang", lang, clipsDir], process.env);

    const env: NodeJS.ProcessEnv = { ...process.env, DEMO_VIDEO: "1", DEMO_HEADLESS: "1", DEMO_LANG: lang };
    if (silent) delete env.DEMO_CLIPS_DIR;
    else env.DEMO_CLIPS_DIR = clipsDir;
    step("Phase 3 demo", [path.join("node_modules", "@playwright", "test", "cli.js"), "test", "--config", "playwright.demo3.config.ts"], env);

    const video = findVideo(dir);
    const timelineFile = path.join(dir, "timeline.json");
    if (!fs.existsSync(timelineFile)) throw new Error(`No timeline.json in ${dir}.`);
    const out = freeOut(videosDir, stem, fs.existsSync);

    console.log(`\n== MP4\n${video}\n-> ${out}`);
    const placed = await mux(video, timelineFile, silent ? path.join(dir, "no-clips") : clipsDir, out, { silent });
    console.log(`\nDone: ${path.resolve(out)}\n${placed} voice clips, ${(await seconds(out)).toFixed(1)} s`);
  });
}

main().catch((e: Error) => {
  console.error(e.message);
  process.exit(1);
});
