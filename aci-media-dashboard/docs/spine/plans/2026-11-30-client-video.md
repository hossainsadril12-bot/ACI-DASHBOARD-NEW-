# Phase 3 client explanation video Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use subagent-driven-dev (recommended) or executing-plans to implement this plan task by task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Turn the captioned Phase 3 demo into a chaptered MP4, about 8 to 10 minutes long, with a Bangla voice (Pradeep) and Bangla captions. It is recorded from an empty store using his files and ends with a "Things to check in your files" chapter.

**Architecture:**
1. One script module holds every narration line: id, chapter, Bangla text and English meaning. The demo shows captions only by line id.
2. A clip step turns each Bangla line into an MP3 through the local openai-edge-tts server and measures how long each clip is.
3. The demo holds each caption on screen exactly as long as its clip and writes a timeline of when each caption started.
4. A mux step places every clip at its start time over the recorded WebM and writes an MP4.

**Tech Stack:** Playwright (demo config `playwright.demo3.config.ts`), TypeScript, tsx, Vitest, FFmpeg/ffprobe (installed with winget, package Gyan.FFmpeg), Python `speak.py` from the speak-text skill (`C:/Users/Sadri/.claude/skills/speak-text/scripts/speak.py`, voice `bn-BD-PradeepNeural`).

**Spec:** `docs/spine/specs/2026-11-30-client-video-design.md`

## Global Constraints

- **Voice.** `bn-BD-PradeepNeural`, speed 1.0. Only narration text is sent to the speech service. No files, no passwords, no store contents beyond the words in the script.
- **Caption text.** Bangla, the same words as the voice. Names shown on screen stay in English inside the Bangla text: page codes and names, buttons, brands, businesses and file names. Numbers stay as Western digits, written the way the page shows them (for example "129.96 BDT Mn").
- **Video.** 1440×900, MP4 (H.264 `yuv420p`, AAC 128k). Light theme except in the dark-mode chapter. No music, no logo.
- **Output.** The final file goes to `D:/ACI Dashboard Research/demo-videos/phase3-client-bn-<YYYY-MM-DD>.mp4`. Recording runs always write into a fresh run subfolder of the OS temp folder. A folder we keep is never used as a Playwright `outputDir`.
- **Number checks.** Every number check from the current demo stays. Expected values come from his files or reader sums, never from page builders.
- **Store.** Temp store only. Never the real data dir, and never any Neon branch other than dev.
- **Security.**
  - No secrets in captions, the script, logs or the video.
  - The demo server binds to 127.0.0.1.
  - The temp store, which holds his parsed data, is deleted after each run.
  - The e2e admin login stays test-only. It is never put in `src/` or `scripts/`.
- **Nothing changes in the app.** No app code under `src/` changes in this plan.

---

### Task 1: Demo review fixes (I1, I2, I3, M1, M2, M5, M8)

**Files:**
- Rename: `demo/phase3-demo.spec.ts` to `demo/phase3.demo.ts`. It must no longer match the old demo config's default `*.spec.ts` pattern.
- Modify: `playwright.demo3.config.ts`
- Create: `demo/demo3-teardown.ts`
- Test: `demo/demo3-config.test.ts` (Vitest, plain module checks)

**Interfaces:**
- Produces:
  - `playwright.demo3.config.ts`:
    - `testMatch: /phase3\.demo\.ts/`, at the top level and in the chromium project.
    - `globalTeardown: "./demo/demo3-teardown.ts"`.
    - Server command `npx next build && npx next start -H 127.0.0.1 -p 3200`.
    - `baseURL` and `url` are `http://127.0.0.1:3200`.
    - `webServer.env.NEON_EXPECTED_ENDPOINT` comes from `NEON_DEV_ENDPOINT` in `.env.local`.
    - `outputDir` is `path.join(process.env.DEMO_OUT_DIR ?? path.join(os.tmpdir(), "phase3-demo-runs"), \`run-${stamp}\`)`, where `stamp` is computed once and kept in `process.env.DEMO3_RUN_STAMP`.
  - `export function runDir(): string` (in `demo/demo3-paths.ts`), the run subfolder above. Later tasks use it.

- [ ] **Step 1: Write the failing tests**

```ts
// demo/demo3-config.test.ts
import { describe, it, expect } from "vitest";
import path from "node:path";
import os from "node:os";

describe("demo3 config", () => {
  it("is not picked up by the old demo config", async () => {
    const { readdirSync } = await import("node:fs");
    const specs = readdirSync(path.resolve(__dirname)).filter((f) => /\.spec\.ts$/.test(f));
    expect(specs).not.toContain("phase3-demo.spec.ts");
  });
  it("writes every run into its own subfolder", async () => {
    process.env.DEMO3_RUN_STAMP = "123";
    const { runDir } = await import("./demo3-paths");
    expect(runDir()).toBe(path.join(os.tmpdir(), "phase3-demo-runs", "run-123"));
  });
});
```

- [ ] **Step 2: Run it.** `npx vitest run demo/demo3-config.test.ts`. Expected: FAIL. The spec file still has its old name, and `demo3-paths` does not exist.

- [ ] **Step 3: Implement.**
  1. Rename the spec with `git mv`.
  2. Create `demo/demo3-paths.ts`:
     ```ts
     import os from "node:os";
     import path from "node:path";
     export function runDir(): string {
       process.env.DEMO3_RUN_STAMP ??= String(Date.now());
       return path.join(process.env.DEMO_OUT_DIR ?? path.join(os.tmpdir(), "phase3-demo-runs"), `run-${process.env.DEMO3_RUN_STAMP}`);
     }
     ```
  3. Create `demo/demo3-teardown.ts`. Copy `removeTempStore` from `e2e/global-teardown.ts`, including its safety rules (only a folder directly in `os.tmpdir()` whose name starts with `media-mind-e2e-`, retried on Windows at process exit). Call it on `process.env.DEMO3_DATA_DIR`. Do not import the e2e teardown's default export, because it opens Neon.
  4. Update the config as the Interfaces block says.
  5. In the spec, apply M8: `const what = (lines[0] ?? "failed").length > 160 ? …`.
  6. Apply M5: soften these three captions so they only say what is checked, or add the missing checks:
     - step 4: "the Print lanes leave the Gantt";
     - step 6: "GRP, share of voice and the competitive set";
     - step 14: "the table scrolls inside its card".

- [ ] **Step 4: Run** `npx vitest run demo/demo3-config.test.ts`, `npx tsc --noEmit`, `npx eslint demo playwright.demo3.config.ts`, then:
  - `npx playwright test --config playwright.demo.config.ts --list`. Expected: only `live-demo.spec.ts`.
  - `DEMO_HEADLESS=1 DEMO_PACE=0.2 npm run demo:phase3`. Expected: 2 passed, and the temp store folder is gone afterwards.

- [ ] **Step 5: Commit.**
  ```
  fix(demo): own test match, temp store teardown, run subfolders, localhost only, dev-branch guard
  ```

### Task 2: The script module, chapters, and the "Things to check" chapter

**Files:**
- Create: `demo/script/types.ts`, `demo/script/phase3-script.ts`, `demo/script/render-review.ts`
- Modify: `demo/phase3.demo.ts`. Every `caption(page, "…")` becomes `say(page, "id")`. The walk is regrouped into the spec's 10 chapters. Chapter title cards and chapter 9 are added.
- Test: `demo/script/phase3-script.test.ts`

**Interfaces:**
- Produces:
  ```ts
  // demo/script/types.ts
  export type ScriptLine = {
    id: string;          // kebab-case, unique, e.g. "home-empty"
    chapter: number;     // 1 to 10
    kind: "card" | "line"; // "card" = full-screen chapter title
    bn: string;          // Bangla caption and voice text
    en: string;          // English meaning, for Sadril's review only (never shown in the video)
  };
  // demo/script/phase3-script.ts
  export const SCRIPT: readonly ScriptLine[];
  export function line(id: string): ScriptLine; // throws `Unknown script line: ${id}`
  ```
- In the demo:
  - `say(page, id)` shows `line(id).bn` in the existing pill, with the step counter changed to "অধ্যায় {chapter} / 10 ·".
  - `card(page, id)` shows a full-screen title overlay: navy background, white text, the chapter number and `bn`. It uses the same sessionStorage keeper so it survives navigation, and it is removed when the next `say` runs.

- [ ] **Step 1: Write the failing tests**

```ts
// demo/script/phase3-script.test.ts
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { SCRIPT, line } from "./phase3-script";

describe("phase 3 script", () => {
  it("has unique ids and every chapter 1 to 10 opens with a card", () => {
    expect(new Set(SCRIPT.map((l) => l.id)).size).toBe(SCRIPT.length);
    for (let c = 1; c <= 10; c++) expect(SCRIPT.find((l) => l.chapter === c)?.kind, `chapter ${c}`).toBe("card");
  });
  it("every line has Bangla and English text and no password", () => {
    for (const l of SCRIPT) {
      expect(l.bn.trim(), l.id).not.toBe("");
      expect(l.en.trim(), l.id).not.toBe("");
      expect(/[\u0980-\u09FF]/.test(l.bn), `${l.id} is Bangla`).toBe(true);
      expect(`${l.bn} ${l.en}`.toLowerCase()).not.toMatch(/password|e2e-only/);
    }
  });
  it("the demo uses every line and no unknown id", () => {
    const demo = readFileSync(path.resolve(__dirname, "../phase3.demo.ts"), "utf8");
    const used = [...demo.matchAll(/\b(?:say|card)\(page, "([a-z0-9-]+)"/g)].map((m) => m[1]);
    expect(new Set(used)).toEqual(new Set(SCRIPT.map((l) => l.id)));
  });
  it("chapter 9 has one line per client data check px-03 to px-09", () => {
    const ch9 = SCRIPT.filter((l) => l.chapter === 9 && l.kind === "line").map((l) => l.id);
    for (const px of ["px-03", "px-04", "px-05", "px-06", "px-07", "px-08", "px-09"]) expect(ch9.some((id) => id.startsWith(px)), px).toBe(true);
  });
  it("line() refuses an unknown id", () => {
    expect(() => line("nope")).toThrow("Unknown script line: nope");
  });
});
```

- [ ] **Step 2: Run** `npx vitest run demo/script`. Expected: FAIL, because the modules are missing.

- [ ] **Step 3: Write the script.**
  - One `ScriptLine` for every caption the demo shows today, grouped into the spec's 10 chapters, plus one card per chapter.
  - Bangla rules:
    - Plain, friendly Bangladeshi Bangla that the client reads easily.
    - Keep each line short, about 6 to 14 words, so a clip lasts roughly 3 to 7 seconds.
    - Say what is on screen and what to look at.
    - Keep page names, buttons, brands, businesses and figures in English, exactly as on screen.
  - Chapter 9 has one line per check:
    - **px-03:** 5.4, SL 29 has no amount in his Billboard file.
    - **px-04:** 5.4, SL 27 and 28 run two years.
    - **px-05:** 2.1 Savlon Soap, Jul to Sep'26 blank.
    - **px-06:** 2.1 Lux, 7,087 GRP in Aug'26.
    - **px-07:** 3.2. His summary table says Press 4.13; his Press rows add to 3.43; the dashboard uses the rows.
    - **px-08:** 3.1 Sheet, Oct'26. 26 TV channels listed, footnote says 25.
    - **px-09:** 5.1. Unbilled differs from PO minus Bill on 183 lines, 422K BDT. The dashboard uses his Unbilled cells.
  - Chapter 9 wording is calm: "অনুগ্রহ করে একবার দেখে নেবেন" ("please have a look"). It never says "wrong" or "error".

- [ ] **Step 4: Regroup the demo.**
  - Order the walk as chapters 1 to 10.
  - Add the chapter 9 steps: navigate to each place and assert the fact from his file through the readers, never from builders. For example, read his Billboard file with `readBillboard` and assert that SL 29's amount is empty; read the calendar Oct'26 sheet and assert 26 names against footnote 25. Lux applies only if the Lux ATL file is in `Asset/xlsx/atl`. If it is not, upload the file that has it in chapter 3, and say which file in the report.
  - Add an intro card (chapter 1) and a closing card (chapter 10) that mentions Phase 4, the OOH map.

- [ ] **Step 5: Write `render-review.ts`.** It writes `D:/ACI Dashboard Research/demo-videos/phase3-script-review.html`: a two-column table (Bangla | English meaning) grouped by chapter, made with `<meta charset="utf-8">`. Run: `npx tsx demo/script/render-review.ts`.

- [ ] **Step 6: Run** `npx vitest run demo/script`, `npx tsc --noEmit`, `npx eslint demo`, and `DEMO_HEADLESS=1 DEMO_PACE=0.2 npm run demo:phase3`. Expected: all pass.

- [ ] **Step 7: Commit.**
  ```
  feat(demo): Bangla script, ten chapters with title cards, and the things-to-check chapter
  ```

**Controller gate after Task 2:** send Sadril `phase3-script-review.html`. Recording (Task 4, Step 6) waits for his approval of the script. Task 3 may run meanwhile, because its clips are rebuilt from the final script anyway.

### Task 3: Voice clips and the timeline

**Files:**
- Create: `demo/video/clips.ts`, `demo/video/make-clips.ts` (CLI), `demo/video/timeline.ts`
- Modify: `demo/phase3.demo.ts`. `say` and `card` hold for the clip length and write the timeline.
- Test: `demo/video/clips.test.ts`, `demo/video/timeline.test.ts`

**Interfaces:**
- Consumes: `SCRIPT` and `line(id)` from Task 2, and `runDir()` from Task 1.
- Produces:
  ```ts
  // demo/video/clips.ts
  export type ClipInfo = { id: string; file: string; seconds: number };
  export const CLIP_PAD_MS = 400; // silence kept after each clip
  export function holdMs(clip: ClipInfo | undefined, paceMs: number): number; // clip ? Math.round(clip.seconds*1000)+CLIP_PAD_MS : paceMs
  export function loadClips(dir: string): Map<string, ClipInfo>; // reads <dir>/clips.json; empty map if missing
  // demo/video/timeline.ts
  export type TimelineEntry = { id: string; startMs: number };
  export class Timeline { constructor(t0: number); mark(id: string, now: number): void; entries(): TimelineEntry[]; write(file: string): void }
  ```
- `make-clips.ts`:
  1. For each line it writes `<clipsDir>/<id>.txt` (UTF-8, `line.bn`).
  2. It runs `python <speak.py> --file <txt> --out <id>.mp3 --voice bn-BD-PradeepNeural`.
  3. It measures `seconds` with `ffprobe -v error -show_entries format=duration -of csv=p=0`.
  4. It writes `clips.json`.
  5. `clipsDir` defaults to `D:/ACI Dashboard Research/demo-videos/clips-bn`.
  6. A clip whose text has not changed is reused: compare a sha1 of `bn` stored in `clips.json`.

- [ ] **Step 1: Write the failing tests.**

```ts
// demo/video/clips.test.ts
import { describe, it, expect } from "vitest";
import { mkdtempSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { holdMs, loadClips, CLIP_PAD_MS } from "./clips";

describe("clips", () => {
  it("holds a caption for its clip plus the pad, else the pace", () => {
    expect(holdMs({ id: "a", file: "a.mp3", seconds: 3.25 }, 3000)).toBe(3250 + CLIP_PAD_MS);
    expect(holdMs(undefined, 3000)).toBe(3000);
  });
  it("loads clips.json and is empty when it is missing", () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), "clips-"));
    expect(loadClips(dir).size).toBe(0);
    writeFileSync(path.join(dir, "clips.json"), JSON.stringify([{ id: "a", file: "a.mp3", seconds: 2, sha1: "x" }]));
    expect(loadClips(dir).get("a")?.seconds).toBe(2);
  });
});
```

```ts
// demo/video/timeline.test.ts
import { describe, it, expect } from "vitest";
import { Timeline } from "./timeline";

describe("timeline", () => {
  it("records start times relative to the recording start", () => {
    const t = new Timeline(1000);
    t.mark("a", 1500); t.mark("b", 4200);
    expect(t.entries()).toEqual([{ id: "a", startMs: 500 }, { id: "b", startMs: 3200 }]);
  });
});
```

- [ ] **Step 2: Run** `npx vitest run demo/video`. Expected: FAIL, because the modules are missing.

- [ ] **Step 3: Implement** the modules above. Then change the demo:
  - The recording starts when the page is created, so take `t0 = Date.now()` right after page creation.
  - In `say` and `card`, call `timeline.mark(id, Date.now())` as soon as the caption is on screen. Then wait `holdMs(clips.get(id), PACE)` instead of `PACE`.
  - In `afterAll`, write the timeline to `path.join(runDir(), "timeline.json")`.
  - `DEMO_CLIPS_DIR` points at the clips folder. When it is unset, the demo behaves as today, holding for PACE.

- [ ] **Step 4: Run** `npx tsx demo/video/make-clips.ts`. Expected: one MP3 per line in `clips-bn`, and `clips.json`. Play one Bangla clip with `--play` and confirm the voice is Pradeep.

- [ ] **Step 5: Run** `npx vitest run demo`, `npx tsc --noEmit`, `npx eslint demo`, and then `DEMO_HEADLESS=1 DEMO_CLIPS_DIR=<clips> npm run demo:phase3`. Expected: pass, and `timeline.json` has one entry per line.

- [ ] **Step 6: Commit.**
  ```
  feat(demo): Bangla voice clips and a caption timeline in step with them
  ```

### Task 4: Mux into the MP4, and one recording command

**Files:**
- Create: `demo/video/mux.ts` (pure args builder plus a CLI), `demo/video/record.ts` (orchestrator)
- Modify: `package.json`, adding the script `"video:phase3": "tsx demo/video/record.ts"`
- Test: `demo/video/mux.test.ts`

**Interfaces:**
- Consumes: `TimelineEntry[]`, `loadClips`, `runDir()`.
- Produces:
  ```ts
  // demo/video/mux.ts
  export type Placed = { file: string; startMs: number };
  export function ffmpegArgs(input: { video: string; clips: Placed[]; out: string }): string[];
  export function place(timeline: TimelineEntry[], clips: Map<string, ClipInfo>): Placed[]; // skips ids without a clip
  ```
- `ffmpegArgs` builds the command:
  - one `-i` for the video, then one `-i` per clip;
  - `-filter_complex` with `[k:a]adelay=S|S[ak]` for each clip (S = startMs), then `amix=inputs=N:normalize=0[aout]`;
  - `-map 0:v -map [aout]`;
  - `-c:v libx264 -pix_fmt yuv420p -crf 20 -preset medium -c:a aac -b:a 128k -movflags +faststart -shortest`.
  - With 0 clips it maps the video only.
- `record.ts`:
  1. Runs `make-clips`.
  2. Runs the demo with `DEMO_VIDEO=1 DEMO_HEADLESS=1 DEMO_CLIPS_DIR=<clips>`, with the run stamp set.
  3. Finds `video.webm` under `runDir()`.
  4. Reads `timeline.json` from the same place.
  5. Runs FFmpeg into `D:/ACI Dashboard Research/demo-videos/phase3-client-bn-<YYYY-MM-DD>.mp4`. If that file already exists, it adds `-2` and so on to the name; it never overwrites.
  6. Prints the output path and its length from ffprobe.

- [ ] **Step 1: Write the failing test.**

```ts
// demo/video/mux.test.ts
import { describe, it, expect } from "vitest";
import { ffmpegArgs, place } from "./mux";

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
  it("places only ids that have a clip", () => {
    const clips = new Map([["a", { id: "a", file: "a.mp3", seconds: 2 }]]);
    expect(place([{ id: "a", startMs: 10 }, { id: "b", startMs: 20 }], clips)).toEqual([{ file: "a.mp3", startMs: 10 }]);
  });
});
```

- [ ] **Step 2: Run** `npx vitest run demo/video/mux.test.ts`. Expected: FAIL, because the module is missing.
- [ ] **Step 3: Implement** `mux.ts` (the first argument is `-y`) and `record.ts`.
- [ ] **Step 4: Run** `npx vitest run demo`, `npx tsc --noEmit` and `npx eslint demo`.
- [ ] **Step 5: Dry run.** Run `npm run video:phase3` with `DEMO_PACE=0.2` and no clips dir, to prove the pipeline end to end. Expected: a short silent MP4. Delete it afterwards.
- [ ] **Step 6: Commit.**
  ```
  feat(demo): one command records the Bangla client video as an MP4
  ```
- [ ] **Step 7 (controller, after Sadril approves the script):** run `npm run video:phase3`. Then check:
  - ffprobe reports a length of about 8 to 10 minutes, with an audio stream;
  - frames taken with `ffmpeg -ss <t> -frames:v 1` at 5 caption start times from `timeline.json` show the matching caption;
  - the file plays.

## After the tasks (controller)

1. Final review, then merge `phase3-demo` into main and push to `personal`.
2. Hand Sadril the MP4 path.
3. Update the ledger.

### Task 5 (amendment, 1 Dec): English video

**Files:**
- Modify: `demo/script/phase3-script.ts`. Polish every `en` line for speech. The English meanings stay accurate.
- Modify: `demo/script/render-review.ts`. Add an English script page.
- Modify: `demo/phase3.demo.ts`:
  - add `DEMO_LANG` (`bn` | `en`, default `bn` for the demo, `en` for `video:phase3`);
  - show the chosen text;
  - set the chapter label to "Chapter N / 10" for en;
  - check figures against the chosen text as whole tokens (review item I1).
- Modify: `demo/video/make-clips.ts`. Add `--lang en` with voice `en-US-AndrewNeural` and clips dir `clips-en`. The sha1 is taken over the spoken text.
- Modify: `demo/video/record.ts`. With `--lang en`, write the output to `phase3-client-en-<date>.mp4`. The default is now `en`.

**Tests:**
- Every `en` line is non-empty and has no Bangla characters.
- The chapter label is in English for en.
- The whole-token figure guard: "26" must not match inside "Oct'26".
- make-clips picks the en voice and the en folder.

**Steps:**
1. TDD.
2. Write the English review page to `D:/ACI Dashboard Research/demo-videos/phase3-script-review-en.html`.
3. Commit as `feat(demo): English captions and voice (Andrew) for the client video`.
