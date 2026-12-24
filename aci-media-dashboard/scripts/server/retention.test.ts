import { describe, expect, it } from "vitest";
import { copyName, keepers, msUntilNextRun } from "./retention.mjs";

const at = (day: string, time = "02-30") => `media-mind-${day}T${time}.db`;
/** The nightly names for `count` nights, the last one on `last`. */
const nights = (last: string, count: number) =>
  Array.from({ length: count }, (_, i) => at(new Date(Date.parse(last) - i * 86_400_000).toISOString().slice(0, 10)));
/** 02:31 in Dhaka on that day, just after the nightly copy. */
const after = (day: string) => new Date(`${day}T02:31:00+06:00`);
const dropped = (names: string[], now: Date) => names.filter((n) => !keepers(names, now).has(n)).sort();

describe("keepers", () => {
  it("keeps nothing of an empty list", () => {
    expect(keepers([], after("2026-12-24"))).toEqual(new Set());
  });

  it("after 20 nights in one month keeps the last 14 and the newest of each older week", () => {
    // 20 nights: 1 to 20 Dec 2026. The last 14 are 7 to 20 Dec. 1 to 6 Dec are one ISO week, so only Sunday 6 Dec stays.
    const names = nights("2026-12-20", 20);
    expect(dropped(names, after("2026-12-20"))).toEqual(["2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05"].map((d) => at(d)));
  });

  it("treats the ISO week over New Year as one week", () => {
    // Monday 28 Dec 2026 to Sunday 3 Jan 2027 is week 53. Sunday 27 Dec ends week 52.
    const names = nights("2027-01-20", 40);
    const kept = keepers(names, after("2027-01-20"));
    expect(kept.has(at("2027-01-03"))).toBe(true); // newest of week 53
    expect(kept.has(at("2027-01-02"))).toBe(false);
    expect(kept.has(at("2027-01-01"))).toBe(false);
    expect(kept.has(at("2026-12-31"))).toBe(true); // newest of December
    expect(kept.has(at("2026-12-30"))).toBe(false);
    expect(kept.has(at("2026-12-27"))).toBe(true); // newest of week 52
    expect(kept.has(at("2026-12-26"))).toBe(false);
  });

  it("keeps 13 weeks, this one included, and drops the week before", () => {
    // Thursday 24 Dec 2026: this week starts Mon 21 Dec, so the 13th week back starts Mon 28 Sep and ends Sun 4 Oct.
    const names = nights("2026-12-24", 120);
    const kept = keepers(names, after("2026-12-24"));
    expect(kept.has(at("2026-10-04"))).toBe(true);
    expect(kept.has(at("2026-09-27"))).toBe(false);
    expect(kept.has(at("2026-09-30"))).toBe(true); // newest of September
  });

  it("keeps the newest of a month for ever", () => {
    const names = [at("2025-10-01"), at("2025-10-30"), at("2025-10-31"), ...nights("2026-12-24", 5)];
    expect(dropped(names, after("2026-12-24"))).toEqual([at("2025-10-01"), at("2025-10-30")]);
  });

  it("keeps every copy of the last 14 days, also two on one day, and goes by the time in the name", () => {
    const names = [at("2026-12-24"), at("2026-12-24", "15-10"), at("2026-10-30", "02-30"), at("2026-10-30", "15-10"), at("2026-10-31")];
    expect(dropped(names, after("2026-12-24"))).toEqual([at("2026-10-30"), at("2026-10-30", "15-10")]);
  });

  it("always keeps the newest copy, however old it is or wrong the clock", () => {
    for (const now of ["2026-12-24", "2031-05-05", "2020-01-01"]) {
      expect(keepers([at("2026-08-10"), at("2026-08-11")], after(now)).has(at("2026-08-11")), now).toBe(true);
    }
  });

  it("always keeps a name it does not know", () => {
    const strange = ["notes.txt", "media-mind.db", "media-mind-2025-01-05.db", "media-mind-2025-01-05T02-30.db.gz", "media-mind-2025-13-45T99-99.db", "media-mind-2025-02-30T02-30.db", "old media-mind-2025-01-05T02-30.db"];
    const kept = keepers([...strange, at("2025-01-05"), at("2025-01-06")], after("2026-12-24"));
    for (const n of strange) expect(kept.has(n), n).toBe(true);
    expect(kept.has(at("2025-01-05"))).toBe(false);
  });
});

describe("copyName", () => {
  it("uses the time in Dhaka, whatever zone the server runs in", () => {
    expect(copyName(new Date("2026-12-24T20:30:59Z"))).toBe("media-mind-2026-12-25T02-30.db");
  });
  it("gives a name keepers knows", () => {
    const old = copyName(new Date("2025-01-05T02:30:00Z"));
    expect(keepers([old, copyName(new Date("2025-01-06T02:30:00Z"))], new Date("2026-12-24T00:00:00Z")).has(old)).toBe(false);
  });
});

describe("msUntilNextRun", () => {
  const MIN = 60_000;
  it("waits for 02:30 in Dhaka: later today, or tomorrow once it has passed", () => {
    expect(msUntilNextRun(new Date("2026-12-24T02:00:00+06:00"))).toBe(30 * MIN);
    expect(msUntilNextRun(new Date("2026-12-24T02:31:00+06:00"))).toBe(24 * 60 * MIN - MIN);
    expect(msUntilNextRun(new Date("2026-12-31T23:30:00+06:00"))).toBe(3 * 60 * MIN);
  });
  it("is a full day at 02:30 itself, so one night never runs twice", () => {
    expect(msUntilNextRun(new Date("2026-12-24T02:30:00+06:00"))).toBe(24 * 60 * MIN);
  });
});
