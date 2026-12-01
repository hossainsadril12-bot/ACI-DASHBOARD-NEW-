import { describe, it, expect } from "vitest";
import { ffmpegArgs, freeOut, place } from "./mux";

describe("mux", () => {
  it("delays each clip to its caption start and mixes them", () => {
    const args = ffmpegArgs({ video: "v.webm", clips: [{ file: "a.mp3", startMs: 500 }, { file: "b.mp3", startMs: 3200 }], out: "o.mp4" });
    expect(args.slice(0, 6)).toEqual(["-y", "-i", "v.webm", "-i", "a.mp3", "-i"]);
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
