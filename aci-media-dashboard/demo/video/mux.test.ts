import { describe, it, expect } from "vitest";
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { checkPlacement, ffmpegArgs, freeOut, mux, place } from "./mux";

describe("mux", () => {
  it("delays each clip to its caption start and mixes them", () => {
    const args = ffmpegArgs({ video: "v.webm", clips: [{ file: "a.mp3", startMs: 500 }, { file: "b.mp3", startMs: 3200 }], out: "o.mp4" });
    expect(args.slice(0, 6)).toEqual(["-n", "-i", "v.webm", "-i", "a.mp3", "-i"]);
    expect(args, "FFmpeg itself refuses to overwrite").not.toContain("-y");
    const fc = args[args.indexOf("-filter_complex") + 1];
    expect(fc).toBe("[1:a]adelay=500|500[a1];[2:a]adelay=3200|3200[a2];[a1][a2]amix=inputs=2:normalize=0[aout]");
    expect(args).toEqual(expect.arrayContaining(["-map", "0:v", "-map", "[aout]", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac"]));
    expect(args.at(-1)).toBe("o.mp4");
  });
  it("maps video only when there is no clip", () => {
    const args = ffmpegArgs({ video: "v.webm", clips: [], out: "o.mp4" });
    expect(args).not.toContain("-filter_complex");
    expect(args).toEqual(expect.arrayContaining(["-map", "0:v"]));
  });
  it("never names an output that already exists", () => {
    const taken = new Set(["d/x-2026-12-01.mp4", "d/x-2026-12-01-2.mp4"]);
    expect(freeOut("d", "x-2026-12-01", (p) => taken.has(p))).toBe("d/x-2026-12-01-3.mp4");
    expect(freeOut("d", "y", () => false)).toBe("d/y.mp4");
  });
  it("places only ids that have a clip", () => {
    const clips = new Map([["a", { id: "a", file: "a.mp3", seconds: 2 }]]);
    expect(place([{ id: "a", startMs: 10 }, { id: "b", startMs: 20 }], clips)).toEqual([{ file: "a.mp3", startMs: 10 }]);
  });
});

describe("mux refuses a run with nothing to voice", () => {
  const clip = { file: "a.mp3", startMs: 10 };
  it("refuses an empty timeline, voiced or silent", () => {
    expect(() => checkPlacement([], [], false)).toThrow("timeline.json is empty");
    expect(() => checkPlacement([], [], true)).toThrow("timeline.json is empty");
  });
  it("refuses a voiced run that placed no clip", () => {
    expect(() => checkPlacement([{ id: "a", startMs: 10 }], [], false)).toThrow("No voice clip was placed");
  });
  it("lets a silent run through without clips, and a voiced run with them", () => {
    expect(() => checkPlacement([{ id: "a", startMs: 10 }], [], true)).not.toThrow();
    expect(() => checkPlacement([{ id: "a", startMs: 10 }], [clip], false)).not.toThrow();
  });
  it("writes no MP4 when it refuses", async () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), "mux-refuse-"));
    try {
      const timeline = path.join(dir, "timeline.json");
      const out = path.join(dir, "out.mp4");
      writeFileSync(timeline, "[]");
      await expect(mux(path.join(dir, "video.webm"), timeline, dir, out, { silent: false })).rejects.toThrow("timeline.json is empty");
      writeFileSync(timeline, JSON.stringify([{ id: "a", startMs: 10 }]));
      await expect(mux(path.join(dir, "video.webm"), timeline, dir, out, { silent: false })).rejects.toThrow("No voice clip was placed");
      expect(existsSync(out)).toBe(false);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
