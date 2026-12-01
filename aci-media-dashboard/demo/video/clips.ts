import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

/** One spoken line: its script id, its mp3 (a full path once loaded) and how long it lasts. */
export type ClipInfo = { id: string; file: string; seconds: number };
/** A clips.json record: `file` is the mp3's name inside the clips folder, `sha1` that of the text it speaks. */
type ClipRecord = ClipInfo & { sha1: string };

/** Silence kept after each clip before the next action. */
export const CLIP_PAD_MS = 400;

/** How long a caption stays: its clip plus the pad, or the plain pace when it has no clip. */
export function holdMs(clip: ClipInfo | undefined, paceMs: number): number {
  return clip ? Math.round(clip.seconds * 1000) + CLIP_PAD_MS : paceMs;
}

const jsonOf = (dir: string) => path.join(dir, "clips.json");

function readRecords(dir: string): ClipRecord[] {
  const file = jsonOf(dir);
  return fs.existsSync(file) ? (JSON.parse(fs.readFileSync(file, "utf8")) as ClipRecord[]) : [];
}

/** The clips in `<dir>/clips.json` by id, each file as a full path; empty when there is none. */
export function loadClips(dir: string): Map<string, ClipInfo> {
  return new Map(readRecords(dir).map((r) => [r.id, { id: r.id, file: path.join(dir, r.file), seconds: r.seconds }]));
}

/** The voice and the clock: `speak` turns a UTF-8 text file into an mp3, `seconds` measures one. */
export type ClipTools = { speak(txtFile: string, mp3File: string): void; seconds(mp3File: string): number };

/** Runs `fn` up to `tries` times, waiting `waitMs` between tries (the speech service sometimes sends no audio once). */
export function retrying<T>(fn: () => T, tries: number, waitMs: number): T {
  for (let i = 1; ; i++) {
    try {
      return fn();
    } catch (e) {
      if (i >= tries) throw e;
      if (waitMs > 0) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, waitMs);
    }
  }
}

const sha1 = (text: string) => createHash("sha1").update(text, "utf8").digest("hex");

/**
 * Writes `<dir>/<id>.txt` for every line and speaks it into `<dir>/<id>.mp3`, unless clips.json already has a clip of
 * the same text whose mp3 is still there. clips.json is rewritten after each clip (so a stopped run keeps what it made)
 * and lists only the lines given, in their order.
 */
export function makeClips(lines: readonly { id: string; text: string }[], dir: string, tools: ClipTools): { made: string[]; reused: string[] } {
  fs.mkdirSync(dir, { recursive: true });
  const before = new Map(readRecords(dir).map((r) => [r.id, r]));
  const records: ClipRecord[] = [];
  const made: string[] = [];
  const reused: string[] = [];
  const save = (rest: readonly { id: string }[]) =>
    fs.writeFileSync(jsonOf(dir), JSON.stringify([...records, ...rest.flatMap((l) => before.get(l.id) ?? [])], null, 2));
  for (const [i, { id, text }] of lines.entries()) {
    const txt = path.join(dir, `${id}.txt`);
    const mp3 = path.join(dir, `${id}.mp3`);
    fs.writeFileSync(txt, text, "utf8");
    const hash = sha1(text);
    const old = before.get(id);
    if (old && old.sha1 === hash && fs.existsSync(mp3)) {
      records.push(old);
      reused.push(id);
    } else {
      tools.speak(txt, mp3);
      records.push({ id, file: `${id}.mp3`, seconds: tools.seconds(mp3), sha1: hash });
      made.push(id);
    }
    // Saved after each clip, with the old records of the lines still to come, so a stopped run loses nothing.
    save(lines.slice(i + 1));
  }
  save([]);
  return { made, reused };
}
