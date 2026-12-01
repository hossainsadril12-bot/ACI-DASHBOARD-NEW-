import fs from "node:fs";
import path from "node:path";

/** When a caption or card came on screen, in ms from the start of the recording. */
export type TimelineEntry = { id: string; startMs: number };

/** The demo's caption start times, so the voice clips can be laid on the video where their captions appear. */
export class Timeline {
  private readonly list: TimelineEntry[] = [];

  constructor(private readonly t0: number) {}

  mark(id: string, now: number): void {
    this.list.push({ id, startMs: now - this.t0 });
  }

  entries(): TimelineEntry[] {
    return [...this.list];
  }

  write(file: string): void {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify(this.list, null, 2));
  }
}
