import { describe, it, expect, afterEach } from "vitest";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { holdMs, loadClips, makeClips, retrying, CLIP_PAD_MS, type ClipTools } from "./clips";

describe("clips", () => {
  const made: string[] = [];
  const tempDir = () => { const d = mkdtempSync(path.join(os.tmpdir(), "clips-")); made.push(d); return d; };
  afterEach(() => { for (const d of made.splice(0)) rmSync(d, { recursive: true, force: true }); });

  it("holds a caption for its clip plus the pad, else the pace", () => {
    expect(holdMs({ id: "a", file: "a.mp3", seconds: 3.25 }, 3000)).toBe(3250 + CLIP_PAD_MS);
    expect(holdMs(undefined, 3000)).toBe(3000);
  });
  it("loads clips.json and is empty when it is missing", () => {
    const dir = tempDir();
    expect(loadClips(dir).size).toBe(0);
    writeFileSync(path.join(dir, "clips.json"), JSON.stringify([{ id: "a", file: "a.mp3", seconds: 2, sha1: "x" }]));
    expect(loadClips(dir).get("a")?.seconds).toBe(2);
  });
  it("gives each clip's file as a full path inside the clips folder", () => {
    const dir = tempDir();
    writeFileSync(path.join(dir, "clips.json"), JSON.stringify([{ id: "a", file: "a.mp3", seconds: 2, sha1: "x" }]));
    expect(loadClips(dir).get("a")?.file).toBe(path.join(dir, "a.mp3"));
  });
});

describe("retrying", () => {
  it("tries again after a failure and gives up after the last try", () => {
    let calls = 0;
    expect(retrying(() => { if (++calls < 3) throw new Error("no audio"); return "ok"; }, 3, 0)).toBe("ok");
    expect(calls).toBe(3);
    calls = 0;
    expect(() => retrying(() => { calls++; throw new Error("no audio"); }, 2, 0)).toThrow("no audio");
    expect(calls).toBe(2);
  });
});

describe("makeClips", () => {
  /** Fake voice: writes a stand-in mp3 and records which ids it spoke; each clip "lasts" as many seconds as its text has characters / 10. */
  const fakeTools = () => {
    const spoken: string[] = [];
    const tools: ClipTools = {
      speak: (txt, mp3) => {
        spoken.push(path.basename(mp3, ".mp3"));
        writeFileSync(mp3, `audio of ${readFileSync(txt, "utf8")}`);
      },
      seconds: (mp3) => readFileSync(mp3, "utf8").length / 10,
    };
    return { spoken, tools };
  };
  const withDir = (fn: (dir: string) => void) => {
    const dir = mkdtempSync(path.join(os.tmpdir(), "make-clips-"));
    try { fn(dir); } finally { rmSync(dir, { recursive: true, force: true }); }
  };

  it("speaks every line the first time, writing its text, its mp3 and clips.json in script order", () => withDir((dir) => {
    const { spoken, tools } = fakeTools();
    const lines = [{ id: "b", text: "দুই" }, { id: "a", text: "এক" }];
    makeClips(lines, dir, tools);
    expect(spoken).toEqual(["b", "a"]);
    expect(readFileSync(path.join(dir, "a.txt"), "utf8")).toBe("এক");
    expect(existsSync(path.join(dir, "b.mp3"))).toBe(true);
    const json = JSON.parse(readFileSync(path.join(dir, "clips.json"), "utf8"));
    expect(json.map((c: { id: string }) => c.id)).toEqual(["b", "a"]);
    expect(json[0]).toMatchObject({ id: "b", file: "b.mp3", seconds: "audio of দুই".length / 10 });
    expect(json[0].sha1).toMatch(/^[0-9a-f]{40}$/);
  }));

  it("reuses a clip whose text has not changed and remakes only the changed one", () => withDir((dir) => {
    const first = fakeTools();
    makeClips([{ id: "a", text: "এক" }, { id: "b", text: "দুই" }], dir, first.tools);
    const second = fakeTools();
    const result = makeClips([{ id: "a", text: "এক" }, { id: "b", text: "দুই, নতুন" }], dir, second.tools);
    expect(second.spoken).toEqual(["b"]);
    expect(result).toEqual({ made: ["b"], reused: ["a"] });
    expect(loadClips(dir).get("b")?.seconds).toBe("audio of দুই, নতুন".length / 10);
  }));

  it("remakes a clip whose mp3 is gone, and drops lines no longer in the script", () => withDir((dir) => {
    makeClips([{ id: "a", text: "এক" }, { id: "b", text: "দুই" }], dir, fakeTools().tools);
    rmSync(path.join(dir, "a.mp3"));
    const again = fakeTools();
    makeClips([{ id: "a", text: "এক" }], dir, again.tools);
    expect(again.spoken).toEqual(["a"]);
    expect([...loadClips(dir).keys()]).toEqual(["a"]);
  }));
});
