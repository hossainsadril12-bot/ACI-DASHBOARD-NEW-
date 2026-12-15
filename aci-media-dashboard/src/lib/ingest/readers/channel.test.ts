import { describe, expect, it } from "vitest";
import { channelLabel, channelSummary, readChannel, type ChannelData } from "./channel";
import { ReadError } from "../read-result";
import { openWorkbook } from "../workbook";
import { answerKey, clientFile, hasClientFiles, makeXlsx } from "../test-workbooks";
const open = (b: Buffer) => openWorkbook(new Uint8Array(b));

describe.skipIf(!hasClientFiles)("Channel Cost: the real file", () => {
  it("equals his built-in data", () => {
    const r = readChannel(open(clientFile("Channel_Cost_26-27_Nov26_Updated_V5_11.11.26.xlsx")));
    // His built-in data is 2-decimal; the reader keeps 6, so numbers match within half a hundredth and names exactly.
    const key = answerKey<ChannelData>("channel.json");
    for (const k of ["elec", "dig", "press"] as const) expect(r.data[k].notes).toEqual(key[k].notes);
    for (const k of ["elec", "dig", "press"] as const) {
      expect(r.data[k].rows.map((x) => [x.sl, x.n])).toEqual(key[k].rows.map((x) => [x.sl, x.n]));
      r.data[k].rows.forEach((row, i) => row.m.forEach((v, j) => expect(Math.abs(v - key[k].rows[i].m[j]), `${k} ${row.n} m${j}`).toBeLessThanOrEqual(0.005 + 1e-9)));
    }
    expect(r.datasetKey).toBe("channel");
    expect(r.label).toBe("Channel Cost, Jul'26 to Nov'26");
  });
});
describe("Channel Cost read errors", () => {
  it("refuses when none of the three sheets has rows", () => {
    const b = makeXlsx([{ name: "Electronic", rows: [["SL", "Channel Name"], []] }, { name: "Digital", rows: [["SL", "Platform"]] }, { name: "Press & Radio", rows: [["SL", "Name"]] }]);
    expect(() => readChannel(open(b))).toThrow(new ReadError("None of the Electronic, Digital or Press & Radio sheets had rows."));
  });
  it("warns about a missing sheet and a row whose months don't add up to its total", () => {
    const months = ["July'26", "Aug'26", "Sep'26", "Oct'26", "Nov'26", "Dec'26", "Jan'27", "Feb'27", "Mar'27", "Apr'27", "May'27", "Jun'27", "Total"];
    const b = makeXlsx([{ name: "Electronic", rows: [["SL", "Channel Name", ...months], [], [1, "ATN Bangla", 100, 200, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 999]] }]);
    const r = readChannel(open(b));
    expect(r.warnings).toEqual(expect.arrayContaining(['No "Digital" sheet', 'No "Press & Radio" sheet']));
    expect(r.data.elec.notes).toEqual([["ATN Bangla", 300, 999]]);
  });
  it("reads header months stored as real Excel dates, in row 1 or row 2", () => {
    const d = (y: number, m: number) => new Date(Date.UTC(y, m - 1, 1));
    const dates = [d(2026, 7), d(2026, 8), d(2026, 9), d(2026, 10), d(2026, 11), d(2026, 12), d(2027, 1), d(2027, 2), d(2027, 3), d(2027, 4), d(2027, 5), d(2027, 6), "Total"];
    const row = [1, "ATN Bangla", 100, 0, 0, 0, 0, 0, 0, 200, 0, 0, 0, 0, 300];
    for (const rows of [[["SL", "Channel Name", ...dates], [], row], [[], [null, null, ...dates], row]]) {
      const r = readChannel(open(makeXlsx([{ name: "Electronic", rows }])));
      expect(r.months).toEqual(["2026-07", "2027-02"]);
      expect(r.label).toBe("Channel Cost, Jul'26 to Feb'27");
    }
  });
  it("takes the header row with the most month cells, so a stray date in row 1 cannot beat the labels in row 2", () => {
    const labels = ["July'26", "Aug'26", "Sep'26", "Oct'26", "Nov'26", "Dec'26", "Jan'27", "Feb'27", "Mar'27", "Apr'27", "May'27", "Jun'27", "Total"];
    const stray = [null, null, new Date(Date.UTC(2025, 0, 15))];
    const row = [1, "ATN Bangla", 100, 0, 0, 0, 0, 0, 0, 200, 0, 0, 0, 0, 300];
    const r = readChannel(open(makeXlsx([{ name: "Electronic", rows: [stray, [null, null, ...labels], row] }])));
    expect(r.months).toEqual(["2026-07", "2027-02"]);
    expect(r.label).toBe("Channel Cost, Jul'26 to Feb'27");
    // a full row 1 still wins over a row 2 with fewer month cells
    const r1 = readChannel(open(makeXlsx([{ name: "Electronic", rows: [["SL", "Channel Name", ...labels], [null, null, "Jan'25"], row] }])));
    expect(r1.months).toEqual(["2026-07", "2027-02"]);
  });
  it("builds its label and summary with the shared builders", () => {
    const months = ["July'26", "Aug'26", "Sep'26", "Oct'26", "Nov'26", "Dec'26", "Jan'27", "Feb'27", "Mar'27", "Apr'27", "May'27", "Jun'27", "Total"];
    const b = makeXlsx([{ name: "Electronic", rows: [["SL", "Channel Name", ...months], [], [1, "ATN Bangla", 1500000, 200, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1500200]] }]);
    const r = readChannel(open(b));
    expect(r.label).toBe("Channel Cost, Jul'26 to Aug'26");
    expect(r.label).toBe(channelLabel(r.months));
    expect(r.summary).toBe("Electronic 1.50 Mn · Digital 0.00 Mn · Press & Radio 0.00 Mn");
    expect(r.summary).toBe(channelSummary(r.data));
    expect(channelLabel([])).toBe("Channel Cost");
  });
  it("reads a text number as its number, and warns on junk and on a nameless row with amounts", () => {
    const months = ["July'26", "Aug'26", "Sep'26", "Oct'26", "Nov'26", "Dec'26", "Jan'27", "Feb'27", "Mar'27", "Apr'27", "May'27", "Jun'27", "Total"];
    const b = makeXlsx([{ name: "Electronic", rows: [["SL", "Channel Name", ...months], [],
      [1, "ATN Bangla", "12,000", "5k", 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 12000],
      [2, null, 300, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 300],
      ["Total", null, 999, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 999]] }]);
    const r = readChannel(open(b));
    expect(r.data.elec.rows.map((x) => [x.n, x.m[0], x.m[1]])).toEqual([["ATN Bangla", 12000, 0]]);
    expect(r.warnings.slice(-3)).toEqual([
      "Sheet \"Electronic\", row 3, Aug'26: '5k' is not a number, read as 0.",
      "Sheet \"Electronic\", row 4: has amounts but no channel name, skipped.",
      "Fix it in Manual Entry after publishing.",
    ]);
  });
});
