import { describe, it, expect } from "vitest";
import path from "node:path";
import { SCRIPT } from "../script/phase3-script";
import { clipPlan, recordPlan, speechLines, VOICES } from "./plan";

const VIDEOS = path.join("D:", "videos");

describe("make-clips plan", () => {
  it("with --lang en picks the Andrew voice and the clips-en folder", () => {
    expect(clipPlan(["--lang", "en"], {}, VIDEOS)).toEqual({ lang: "en", voice: "en-US-AndrewNeural", dir: path.join(VIDEOS, "clips-en") });
  });
  it("without --lang stays Bangla: Pradeep and clips-bn", () => {
    expect(clipPlan([], {}, VIDEOS)).toEqual({ lang: "bn", voice: "bn-BD-PradeepNeural", dir: path.join(VIDEOS, "clips-bn") });
  });
  it("takes the folder from the argument first, then DEMO_CLIPS_DIR", () => {
    expect(clipPlan(["--lang", "en", "D:/x"], { DEMO_CLIPS_DIR: "D:/y" }, VIDEOS).dir).toBe("D:/x");
    expect(clipPlan(["--lang", "en"], { DEMO_CLIPS_DIR: "D:/y" }, VIDEOS).dir).toBe("D:/y");
  });
  it("speaks each line's text in the chosen language only", () => {
    const en = speechLines(SCRIPT, "en");
    expect(en).toHaveLength(SCRIPT.length);
    expect(en[1]).toEqual({ id: SCRIPT[1].id, text: SCRIPT[1].en });
    expect(speechLines(SCRIPT, "bn")[1]).toEqual({ id: SCRIPT[1].id, text: SCRIPT[1].bn });
    expect(VOICES).toEqual({ bn: "bn-BD-PradeepNeural", en: "en-US-AndrewNeural" });
  });
});

describe("record plan", () => {
  it("is English by default: clips-en and phase3-client-en-<date>", () => {
    expect(recordPlan([], {}, VIDEOS, "2026-12-01")).toEqual({
      lang: "en", silent: false, clipsDir: path.join(VIDEOS, "clips-en"), stem: "phase3-client-en-2026-12-01",
    });
  });
  it("records Bangla with --lang bn, and a silent run with --silent", () => {
    const bn = recordPlan(["--lang", "bn", "--silent"], {}, VIDEOS, "2026-12-01");
    expect(bn).toEqual({ lang: "bn", silent: true, clipsDir: path.join(VIDEOS, "clips-bn"), stem: "phase3-client-bn-2026-12-01" });
  });
  it("keeps DEMO_CLIPS_DIR as the clips folder", () => {
    expect(recordPlan([], { DEMO_CLIPS_DIR: "D:/y" }, VIDEOS, "2026-12-01").clipsDir).toBe("D:/y");
  });
});
