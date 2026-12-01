import { execFile } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { loadClips, type ClipInfo } from "./clips";
import type { TimelineEntry } from "./timeline";

// Lays the voice clips on the recorded demo video and encodes the client MP4.
// CLI: npx tsx demo/video/mux.ts <video.webm> <timeline.json> <clipsDir> <out.mp4>
// FFmpeg is spawned from Node (execFile): Git Bash may refuse to run ffmpeg.exe. Its bin folder is FFMPEG_DIR.

export const FFMPEG_DIR = process.env.FFMPEG_DIR
  ?? "C:/Users/Sadri/AppData/Local/Microsoft/WinGet/Packages/Gyan.FFmpeg_Microsoft.Winget.Source_8wekyb3d8bbwe/ffmpeg-9.1-full_build/bin";

/** A clip's mp3 and the moment (ms from the video's start) its caption came on screen. */
export type Placed = { file: string; startMs: number };

/** The timeline's lines that have a voice clip, each with its caption's start time. */
export function place(timeline: TimelineEntry[], clips: Map<string, ClipInfo>): Placed[] {
  return timeline.flatMap((t) => {
    const clip = clips.get(t.id);
    return clip ? [{ file: clip.file, startMs: Math.max(0, Math.round(t.startMs)) }] : [];
  });
}

/** FFmpeg's arguments: the video, then each clip delayed to its start and mixed at full level into one AAC track. */
export function ffmpegArgs(input: { video: string; clips: Placed[]; out: string }): string[] {
  const { video, clips, out } = input;
  const args = ["-n", "-i", video, ...clips.flatMap((c) => ["-i", c.file])];
  if (clips.length > 0) {
    const delays = clips.map((c, i) => `[${i + 1}:a]adelay=${c.startMs}|${c.startMs}[a${i + 1}]`);
    const labels = clips.map((_, i) => `[a${i + 1}]`).join("");
    args.push("-filter_complex", `${delays.join(";")};${labels}amix=inputs=${clips.length}:normalize=0[aout]`);
    args.push("-map", "0:v", "-map", "[aout]");
  } else {
    args.push("-map", "0:v");
  }
  // No -shortest: the mixed track ends with the last clip, so it would cut the video's closing seconds.
  args.push("-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "20", "-preset", "medium");
  if (clips.length > 0) args.push("-c:a", "aac", "-b:a", "128k");
  args.push("-movflags", "+faststart", out);
  return args;
}

/** `<dir>/<stem>.mp4`, or `<stem>-2.mp4`, `-3` and so on when that is taken: an output is never overwritten. */
export function freeOut(dir: string, stem: string, exists: (p: string) => boolean): string {
  for (let n = 1; ; n++) {
    const p = `${dir}/${stem}${n === 1 ? "" : `-${n}`}.mp4`;
    if (!exists(p)) return p;
  }
}

function run(exe: string, args: string[]): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(path.join(FFMPEG_DIR, exe), args, { maxBuffer: 64 * 1024 * 1024 }, (err, stdout, stderr) => {
      if (err) reject(new Error(`${exe} failed: ${stderr.split("\n").slice(-15).join("\n")}`));
      else resolve(stdout);
    });
  });
}

/**
 * Stops before encoding when the run has nothing to voice: an empty timeline (the demo showed no caption), or a voiced
 * run whose clips match no caption. Either would otherwise be a blank or silent MP4 that looks like a finished video.
 */
export function checkPlacement(timeline: readonly TimelineEntry[], clips: readonly Placed[], silent: boolean): void {
  if (timeline.length === 0) throw new Error("timeline.json is empty: the demo showed no caption, so no MP4 was made.");
  if (!silent && clips.length === 0) {
    throw new Error("No voice clip was placed: none of the clips matches a caption in timeline.json, so no MP4 was made. Check the clips folder and its language.");
  }
}

/** Encodes `out` from the video and the placed clips; refuses (writing nothing) a run with nothing to voice. */
export async function mux(video: string, timelineFile: string, clipsDir: string, out: string, opts: { silent: boolean }): Promise<number> {
  const timeline = JSON.parse(fs.readFileSync(timelineFile, "utf8")) as TimelineEntry[];
  const clips = place(timeline, loadClips(clipsDir));
  checkPlacement(timeline, clips, opts.silent);
  await run("ffmpeg", ffmpegArgs({ video, clips, out }));
  return clips.length;
}

/** The file's length in seconds, from ffprobe. */
export async function seconds(file: string): Promise<number> {
  const out = await run("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file]);
  return Number(out.trim());
}

if (process.argv[1] && /mux\.ts$/.test(process.argv[1])) {
  const [video, timelineFile, clipsDir, out] = process.argv.slice(2);
  if (!video || !timelineFile || !clipsDir || !out) {
    console.error("Usage: npx tsx demo/video/mux.ts <video.webm> <timeline.json> <clipsDir> <out.mp4>");
    process.exit(1);
  }
  if (fs.existsSync(out)) {
    console.error(`${out} already exists; it is never overwritten.`);
    process.exit(1);
  }
  mux(video, timelineFile, clipsDir, out, { silent: false })
    .then(async (n) => console.log(`${out}: ${n} clips, ${(await seconds(out)).toFixed(1)} s`))
    .catch((e: Error) => {
      console.error(e.message);
      process.exit(1);
    });
}
