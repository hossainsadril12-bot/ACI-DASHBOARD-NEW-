import { describe, it, expect } from "vitest";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { Timeline } from "./timeline";

describe("timeline", () => {
  it("records start times relative to the recording start", () => {
    const t = new Timeline(1000);
    t.mark("a", 1500); t.mark("b", 4200);
    expect(t.entries()).toEqual([{ id: "a", startMs: 500 }, { id: "b", startMs: 3200 }]);
  });
  it("writes its entries as JSON, making the folder if needed", () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), "timeline-"));
    try {
      const t = new Timeline(0);
      t.mark("a", 250);
      const file = path.join(dir, "run-1", "timeline.json");
      t.write(file);
      expect(JSON.parse(readFileSync(file, "utf8"))).toEqual([{ id: "a", startMs: 250 }]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
