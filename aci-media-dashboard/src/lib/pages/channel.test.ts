import { describe, expect, it } from "vitest";
import type { ChannelSheet } from "@/lib/ingest/readers/channel";
import { readChannel } from "@/lib/ingest/readers/channel";
import { openWorkbook } from "@/lib/ingest/workbook";
import { clientFile, hasClientFiles } from "@/lib/ingest/test-workbooks";
import { xstr } from "@/lib/ingest/cells";
import { formatMn } from "./fy-spend";
import { CHANNEL_PAGES, barScale, cellText, changeNote, channelSubline, channelView, columnText, footnoteText, formatBdt, parseRowsParam, pctText, tintPct, shareText, spanNote, topNote, updatedDay } from "./channel";

const z = (...v: number[]) => [...v, ...Array(12 - v.length).fill(0)];
const NULL8 = Array(8).fill(null);
// Four reported months (Jul to Oct'26); "Ghost" never has spend; "Late" only in Oct.
const SHEET: ChannelSheet = {
  rows: [
    { sl: 1, n: "Asian TV", m: z(100_000, 200_000, 0, 300_000) },
    { sl: 2, n: "Ghost TV ", m: z() },
    { sl: 3, n: "Somoy TV", m: z(1_000_000, 500_000, 250_000, 1_250_000.5) },
    { sl: 4, n: "Late", m: z(0, 0, 0, 50_000) },
  ],
  notes: [["Somoy TV", 3_000_001, null], ["Asian TV", 600_000, 500_000]],
};
const all = (sheet: ChannelSheet = SHEET, fyStart = 2026) => channelView({ sheet, fyStart, rows: "all" });

describe("CHANNEL_PAGES", () => {
  it("names the three pages with their codes, routes and row nouns", () => {
    expect(CHANNEL_PAGES.elec).toEqual({ code: "4.1", title: "Electronic Media", href: "/channel/electronic", sub: "TV spend by channel", noun: "Channel", plural: "Channels" });
    expect(CHANNEL_PAGES.dig).toEqual({ code: "4.2", title: "Digital Media", href: "/channel/digital", sub: "Digital spend by platform", noun: "Platform", plural: "Platforms" });
    expect(CHANNEL_PAGES.press).toEqual({ code: "4.3", title: "Press & Radio", href: "/channel/press-radio", sub: "Newspaper and radio spend by name", noun: "Newspaper / station", plural: "Newspapers / stations" });
  });
});

describe("parseRowsParam and formatBdt", () => {
  it("accepts only the exact text spend; anything else means all", () => {
    expect(parseRowsParam("spend")).toBe("spend");
    expect(parseRowsParam("all")).toBe("all");
    expect(parseRowsParam("SPEND")).toBe("all");
    expect(parseRowsParam(["spend"])).toBe("all");
    expect(parseRowsParam(undefined)).toBe("all");
    expect(parseRowsParam("<script>")).toBe("all");
  });
  it("shows whole BDT with en-US grouping, 0 as 0, never a negative zero", () => {
    expect(formatBdt(0)).toBe("0");
    expect(formatBdt(1234567.5)).toBe("1,234,568");
    expect(formatBdt(1234567.49)).toBe("1,234,567");
    expect(formatBdt(-0.4)).toBe("0");
    expect(formatBdt(-1500.6)).toBe("-1,501");
  });
});

describe("channelView: months", () => {
  it("labels the FY from fyStart and counts reported months up to the last with any spend", () => {
    const v = all();
    expect(v.fyLabel).toBe("2026-27");
    expect(v.monthLabels).toHaveLength(12);
    expect(v.monthLabels[0]).toBe("Jul'26");
    expect(v.monthLabels[11]).toBe("Jun'27");
    expect(v.reported).toBe(4);
    expect(v.lastLabel).toBe("Oct'26");
    expect(v.prevLabel).toBe("Sep'26");
    expect(all(SHEET, 2027).fyLabel).toBe("2027-28");
    expect(all(SHEET, 2027).monthLabels[0]).toBe("Jul'27");
  });
  it("keeps 0 in a reported month and blanks months after the last reported one", () => {
    const v = all();
    expect(v.rows[0].m).toEqual([100_000, 200_000, 0, 300_000, ...NULL8]);
    expect(v.rows[1].m).toEqual([0, 0, 0, 0, ...NULL8]);
    expect(v.totals.m).toEqual([1_100_000, 700_000, 250_000, 1_600_000.5, ...NULL8]);
    expect(v.contribution.slice(4)).toEqual(NULL8);
  });
  it("counts a month as reported when a later month has spend, even if this month is all zero", () => {
    const v = all({ rows: [{ sl: 1, n: "A", m: z(5, 0, 0, 7) }], notes: [] });
    expect(v.reported).toBe(4);
    expect(v.rows[0].m.slice(0, 5)).toEqual([5, 0, 0, 7, null]);
    expect(v.chart.map((c) => c.label)).toEqual(["Jul'26", "Aug'26", "Sep'26", "Oct'26"]);
  });
  it("counts each sheet on its own: one month of spend gives one reported month and no change", () => {
    const v = all({ rows: [{ sl: 1, n: "A", m: z(2_000_000) }], notes: [] });
    expect(v.reported).toBe(1);
    expect(v.lastLabel).toBe("Jul'26");
    expect(v.prevLabel).toBeNull();
    expect(v.cards.last).toBe(2);
    expect(v.cards.changePct).toBeNull();
  });
});

describe("channelView: cards", () => {
  it("FY spend, last month and its change, rows with spend, and the top row, in BDT Mn", () => {
    const v = all();
    expect(v.listed).toBe(4);
    expect(v.withSpend).toBe(3);
    expect(formatMn(v.cards.fytd)).toBe("3.65 BDT Mn"); // 3,650,000.5 BDT
    expect(formatMn(v.cards.last!)).toBe("1.60 BDT Mn");
    expect(v.cards.changePct).toBe(540); // 250,000 -> 1,600,000.5
    expect(v.cards.top!.name).toBe("Somoy TV");
    expect(formatMn(v.cards.top!.total)).toBe("3.00 BDT Mn");
    expect(v.cards.top!.share).toBe(82); // 3,000,000.5 / 3,650,000.5
  });
  it("a fall shows a negative whole percent, half rounded away from zero, never -0", () => {
    const down = all({ rows: [{ sl: 1, n: "A", m: z(200, 150) }], notes: [] });
    expect(down.cards.changePct).toBe(-25);
    const half = all({ rows: [{ sl: 1, n: "A", m: z(200, 195) }], notes: [] }); // -2.5%
    expect(half.cards.changePct).toBe(-3);
    const tiny = all({ rows: [{ sl: 1, n: "A", m: z(1_000_000, 999_999) }], notes: [] }); // -0.0001%
    expect(Object.is(tiny.cards.changePct, 0)).toBe(true);
    const up = all({ rows: [{ sl: 1, n: "A", m: z(200, 205) }], notes: [] }); // +2.5%
    expect(up.cards.changePct).toBe(3);
  });
  it("no change when the month before had no spend", () => {
    const v = all({ rows: [{ sl: 1, n: "A", m: z(5, 0, 7) }], notes: [] });
    expect(v.prevLabel).toBe("Aug'26");
    expect(v.cards.changePct).toBeNull();
  });
  it("the top row is the first of equal biggest rows, in sheet order", () => {
    const v = all({ rows: [{ sl: 1, n: "B", m: z(5) }, { sl: 2, n: "A", m: z(5) }], notes: [] });
    expect(v.cards.top!.name).toBe("B");
    expect(v.cards.top!.share).toBe(50);
  });
  it("no spend at all: zero cards, no last month, no top row, nothing reported", () => {
    const v = all({ rows: [{ sl: 1, n: "A", m: z() }, { sl: 2, n: "B", m: z() }], notes: [] });
    expect(v.reported).toBe(0);
    expect(v.lastLabel).toBeNull();
    expect(v.prevLabel).toBeNull();
    expect(v.cards).toEqual({ fytd: 0, last: null, changePct: null, top: null });
    expect(v.withSpend).toBe(0);
    expect(v.listed).toBe(2);
    expect(v.chart).toEqual([]);
    expect(v.share).toEqual([]);
    expect(v.rows[0].m).toEqual(Array(12).fill(null));
    expect(v.rows[0].pct).toBe(0);
    expect(v.totals).toEqual({ m: Array(12).fill(null), total: 0, mn: 0 });
    expect(v.contribution).toEqual(Array(12).fill(null));
    expect(v.maxCell).toBe(0);
    expect(v.empty).toBe(false);
  });
});

describe("channelView: table", () => {
  it("rows keep his order, names and SL as stored, with total, % to 1 decimal and Mn", () => {
    const v = all();
    expect(v.rows.map((r) => r.name)).toEqual(["Asian TV", "Ghost TV ", "Somoy TV", "Late"]);
    expect(v.rows.map((r) => r.sl)).toEqual(["1", "2", "3", "4"]);
    expect(v.rows.map((r) => r.total)).toEqual([600_000, 0, 3_000_000.5, 50_000]);
    expect(v.rows.map((r) => r.pct)).toEqual([16.4, 0, 82.2, 1.4]);
    expect(formatMn(v.rows[2].mn)).toBe("3.00 BDT Mn");
    expect(v.rows[0].mn).toBeCloseTo(0.6, 9);
  });
  it("an SL that is not a number is kept as text, a missing one is blank", () => {
    const v = all({ rows: [{ sl: "a", n: "A", m: z(1) }, { sl: null, n: "B", m: z(1) }], notes: [] });
    expect(v.rows.map((r) => r.sl)).toEqual(["a", ""]);
  });
  it("totals, the contribution row and the tint scale", () => {
    const v = all();
    expect(v.totals.total).toBe(3_650_000.5);
    expect(v.totals.mn).toBeCloseTo(3.6500005, 9);
    expect(v.contribution.slice(0, 4)).toEqual([30, 19, 7, 44]);
    expect(v.maxCell).toBe(1_250_000.5);
  });
  it("With spend hides rows with no spend; totals follow the shown rows; cards, chart, share and footnote do not change", () => {
    const a = all();
    const s = channelView({ sheet: SHEET, fyStart: 2026, rows: "spend" });
    expect(s.rows.map((r) => r.name)).toEqual(["Asian TV", "Somoy TV", "Late"]);
    expect(s.listed).toBe(4);
    expect(s.withSpend).toBe(3);
    expect(s.totals).toEqual(a.totals);
    expect(s.contribution).toEqual(a.contribution);
    expect(s.cards).toEqual(a.cards);
    expect(s.chart).toEqual(a.chart);
    expect(s.share).toEqual(a.share);
    expect(s.footnote).toEqual(a.footnote);
  });
  it("With spend: maxCell is the biggest cell of the shown rows only", () => {
    const sheet: ChannelSheet = { rows: [{ sl: 1, n: "A", m: z(10, 20) }, { sl: 2, n: "B", m: z(0, 0) }], notes: [] };
    expect(channelView({ sheet, fyStart: 2026, rows: "spend" }).maxCell).toBe(20);
    expect(channelView({ sheet, fyStart: 2026, rows: "spend" }).rows).toHaveLength(1);
  });
  it("a row shorter than 12 months reads the missing months as 0", () => {
    const v = all({ rows: [{ sl: 1, n: "A", m: [5, 6] }, { sl: 2, n: "B", m: z(1, 2, 3) }], notes: [] });
    expect(v.rows[0].m.slice(0, 4)).toEqual([5, 6, 0, null]);
    expect(v.rows[0].total).toBe(11);
  });
});

describe("channelView: charts and footnote", () => {
  it("the monthly chart has one column per reported month, in BDT Mn", () => {
    const v = all();
    expect(v.chart.map((c) => c.label)).toEqual(["Jul'26", "Aug'26", "Sep'26", "Oct'26"]);
    expect(v.chart.map((c) => formatMn(c.value))).toEqual(["1.10 BDT Mn", "0.70 BDT Mn", "0.25 BDT Mn", "1.60 BDT Mn"]);
  });
  it("share lists rows with spend, biggest first, in BDT Mn, with a 1-decimal % of total", () => {
    const v = all();
    expect(v.share.map((s) => s.name)).toEqual(["Somoy TV", "Asian TV", "Late"]);
    expect(v.share.map((s) => formatMn(s.value))).toEqual(["3.00 BDT Mn", "0.60 BDT Mn", "0.05 BDT Mn"]);
    expect(v.share.map((s) => s.pct)).toEqual([82.2, 16.4, 1.4]);
  });
  it("the footnote comes from the sheet's notes, in their order", () => {
    expect(all().footnote).toEqual([
      { name: "Somoy TV", sum: 3_000_001, sheetTotal: null },
      { name: "Asian TV", sum: 600_000, sheetTotal: 500_000 },
    ]);
    expect(all({ rows: SHEET.rows, notes: [] }).footnote).toEqual([]);
  });
});

describe("channelView: empty sheet", () => {
  it("a sheet with no rows is empty, with nothing to show", () => {
    const v = all({ rows: [], notes: [] });
    expect(v.empty).toBe(true);
    expect(v.listed).toBe(0);
    expect(v.withSpend).toBe(0);
    expect(v.reported).toBe(0);
    expect(v.rows).toEqual([]);
    expect(v.cards).toEqual({ fytd: 0, last: null, changePct: null, top: null });
    expect(v.totals).toEqual({ m: Array(12).fill(null), total: 0, mn: 0 });
    expect(v.chart).toEqual([]);
    expect(v.share).toEqual([]);
    expect(v.footnote).toEqual([]);
    expect(all().empty).toBe(false);
  });
});

describe("page text", () => {
  it("the updated date is the publish day in Dhaka", () => {
    expect(updatedDay(new Date("2026-11-11T06:00:00Z"))).toBe("11 Nov 2026");
    expect(updatedDay(new Date("2026-11-10T19:30:00Z"))).toBe("11 Nov 2026"); // 01:30 on the 11th in Dhaka
    expect(updatedDay(new Date("2026-09-03T06:00:00Z"))).toBe("3 Sep 2026");
  });
  it("the subline names the page, the FY, the unit and the publish day", () => {
    const at = new Date("2026-11-11T06:00:00Z");
    expect(channelSubline("elec", "2026-27", at)).toBe("TV spend by channel · FY 2026-27 · BDT · updated 11 Nov 2026");
    expect(channelSubline("dig", "2026-27", at)).toBe("Digital spend by platform · FY 2026-27 · BDT · updated 11 Nov 2026");
    expect(channelSubline("press", "2027-28", at)).toBe("Newspaper and radio spend by name · FY 2027-28 · BDT · updated 11 Nov 2026");
  });
  it("the FY card note gives the months with spend, or No spend yet", () => {
    expect(spanNote(all())).toBe("Jul'26 to Oct'26 · FY 2026-27");
    expect(spanNote(all({ rows: [{ sl: 1, n: "A", m: z(5) }], notes: [] }))).toBe("Jul'26 · FY 2026-27");
    expect(spanNote(all({ rows: [{ sl: 1, n: "A", m: z() }], notes: [] }))).toBe("No spend yet");
  });
  it("the last month note gives the whole-percent change with its arrow, or nothing", () => {
    expect(changeNote(all())).toBe("▲ 540% vs Sep'26");
    expect(changeNote(all({ rows: [{ sl: 1, n: "A", m: z(200, 150) }], notes: [] }))).toBe("▼ 25% vs Jul'26");
    expect(changeNote(all({ rows: [{ sl: 1, n: "A", m: z(1_000_000, 999_999) }], notes: [] }))).toBe("0% vs Jul'26");
    expect(changeNote(all({ rows: [{ sl: 1, n: "A", m: z(5, 0, 7) }], notes: [] }))).toBe("");
    expect(changeNote(all({ rows: [{ sl: 1, n: "A", m: z(5) }], notes: [] }))).toBe("");
  });
  it("the top row note gives its Mn and its whole-percent share", () => {
    expect(topNote(all().cards.top!)).toBe("3.00 BDT Mn · 82% of total");
  });
  it("month cells: blank when not reported, the dash for exactly 0, else whole BDT", () => {
    expect(cellText(null)).toBe("");
    expect(cellText(0)).toBe("–");
    expect(cellText(0.4)).toBe("0");
    expect(cellText(1_250_000.5)).toBe("1,250,001");
  });
  it("a share to 1 decimal", () => {
    expect(pctText(82.2)).toBe("82.2%");
    expect(pctText(18)).toBe("18.0%");
    expect(pctText(0)).toBe("0.0%");
  });
  it("screen-reader lines for a chart column and a share bar", () => {
    const v = all();
    expect(columnText(v.chart[3])).toBe("Oct'26: 1.60 BDT Mn");
    expect(shareText(v.share[0])).toBe("Somoy TV: 3.00 BDT Mn, 82.2% of total");
  });
  it("bar lengths are a % of the biggest value", () => {
    expect(barScale([1.1, 0.7, 0.25, 1.6])).toEqual([68.75, 43.75, 15.625, 100]);
    expect(barScale([0, 0])).toEqual([0, 0]);
    expect(barScale([])).toEqual([]);
  });
  it("tint strength is 8% plus up to 55% of the biggest cell, to 1 decimal; none for blank, zero or no max", () => {
    expect(tintPct(100, 100)).toBe(63);
    expect(tintPct(50, 100)).toBe(35.5);
    expect(tintPct(1, 3)).toBe(26.3);
    expect(tintPct(0, 100)).toBeNull();
    expect(tintPct(null, 100)).toBeNull();
    expect(tintPct(5, 0)).toBeNull();
  });
  it("the footnote names each row whose sheet Total differs, with its month sum, or is absent", () => {
    expect(footnoteText(all())).toBe(
      "Totals here add up every month. In the sheet, the Total column is blank or different for Somoy TV (3,000,001), Asian TV (600,000).",
    );
    expect(footnoteText(all({ rows: SHEET.rows, notes: [] }))).toBeNull();
  });
});

// ---- His real Channel Cost file -----------------------------------------------------------------------------------

const FILE = "Channel_Cost_26-27_Nov26_Updated_V5_11.11.26.xlsx";
const SHEETS = [["Electronic", "elec"], ["Digital", "dig"], ["Press & Radio", "press"]] as const;

describe.skipIf(!hasClientFiles)("channelView with his real Channel Cost file", () => {
  const wb = hasClientFiles ? openWorkbook(new Uint8Array(clientFile(FILE))) : null;
  const data = wb ? readChannel(wb).data : null;
  const num = (x: unknown) => (typeof x === "number" ? x : 0);

  /** His cells, read straight from the sheet: each named row's 12 month cells and column 15, and his Total row. */
  function hisCells(name: string) {
    const ws = wb!.sheet(name)!;
    let totalRow = 0;
    const rows: { name: string; m: number[]; col15: number | null }[] = [];
    for (let r = 3; r <= ws.maxRow; r++) {
      const a = xstr(ws.v(r, 1)), b = xstr(ws.v(r, 2));
      if (/^total$/i.test(a) || /^total$/i.test(b)) { totalRow = r; break; }
      if (!b) continue;
      const m: number[] = [];
      for (let c = 3; c <= 14; c++) m.push(num(ws.v(r, c)));
      const t = ws.v(r, 15);
      rows.push({ name: b, m, col15: typeof t === "number" ? t : null });
    }
    expect(totalRow, `${name}: his Total row`).toBeGreaterThan(0);
    const total: number[] = [];
    for (let c = 3; c <= 14; c++) total.push(num(ws.v(totalRow, c)));
    return { rows, total, totalCol15: num(ws.v(totalRow, 15)) };
  }
  const plain = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

  for (const [name, key] of SHEETS) {
    it(`${name}: Totals row months and grand total match his Total row; every row adds up its own month cells`, () => {
      const his = hisCells(name);
      const v = channelView({ sheet: data![key], fyStart: 2026, rows: "all" });
      const last = his.total.reduce((k, x, i) => (his.rows.some((r) => r.m[i] !== 0) ? i + 1 : k), 0);
      expect(v.reported).toBe(last);
      expect(v.reported).toBeGreaterThan(0);
      expect(v.rows).toHaveLength(his.rows.length);

      // His Total row agrees with his own rows month by month (checked, no disagreement found in this file).
      for (let i = 0; i < 12; i++) expect(formatBdt(plain(his.rows.map((r) => r.m[i]))), `${name} month ${i + 1}: his rows vs his Total row`).toBe(formatBdt(his.total[i]));

      // Page text vs his cells: the reader keeps 6 decimals, so every total must equal his cells as whole-BDT text.
      const same = (label: string, page: number, cells: number) => expect(formatBdt(page), label).toBe(formatBdt(cells));
      for (let i = 0; i < 12; i++) {
        if (i < v.reported) same(`month ${i + 1}`, v.totals.m[i]!, his.total[i]);
        else { expect(v.totals.m[i]).toBeNull(); expect(his.total[i]).toBe(0); }
      }
      same("grand total", v.totals.total, plain(his.total));
      expect(formatMn(v.cards.fytd)).toBe(formatMn(plain(his.total) / 1e6));
      expect(formatMn(v.chart.reduce((t, c) => t + c.value, 0))).toBe(formatMn(plain(his.total) / 1e6));

      v.rows.forEach((row, k) => {
        const mine = his.rows[k];
        expect(row.name).toBe(mine.name);
        for (let i = 0; i < v.reported; i++) same(`${mine.name} month ${i + 1}`, row.m[i]!, mine.m[i]);
        same(`${mine.name} total`, row.total, plain(mine.m));
      });
      expect(v.withSpend).toBe(his.rows.filter((r) => r.m.some((x) => x !== 0)).length);
    });

    it(`${name}: where his Total column differs from the months, the footnote names the row and the page follows the months`, () => {
      const his = hisCells(name);
      const v = channelView({ sheet: data![key], fyStart: 2026, rows: "all" });
      const differs = his.rows.filter((r) => Math.abs(plain(r.m) - (r.col15 ?? 0)) > 1);
      expect(v.footnote.map((f) => f.name)).toEqual(differs.map((r) => r.name));
      differs.forEach((r) => {
        const f = v.footnote.find((x) => x.name === r.name)!;
        expect(formatBdt(f.sum)).toBe(formatBdt(plain(r.m)));
        expect(f.sheetTotal).toBe(r.col15);
        const row = v.rows.find((x) => x.name === r.name)!;
        expect(formatBdt(row.total)).toBe(formatBdt(plain(r.m)));
      });
    });
  }

  it("his file's known Total-column gaps: Digital and Press & Radio, not Electronic", () => {
    // Recorded 29 Nov 2026 from his cells. His Total column (15) is blank for Instagram and Online App (Digital) and
    // for Naya Diganta and Ittefaq (Press & Radio), so his Total row's column 15 leaves them out:
    //   Digital: his Total row col 15 = 26,674,187; his Total row months add to 29,819,484 (Jul to Oct'26).
    //   Press & Radio: his Total row col 15 = 2,163,400; his Total row months add to 2,339,400 (Jul to Oct'26).
    // His Total row month cells match his rows in every month. The page follows the months.
    const ft = (key: "elec" | "dig" | "press") => channelView({ sheet: data![key], fyStart: 2026, rows: "all" });
    expect(ft("elec").footnote).toEqual([]);
    expect(ft("dig").footnote.map((f) => f.name)).toEqual(["Instagram", "Online App"]);
    expect(ft("press").footnote.map((f) => f.name)).toEqual(["Naya Diganta", "Ittefaq"]);
    const dig = hisCells("Digital"), press = hisCells("Press & Radio");
    expect(formatBdt(dig.totalCol15)).toBe("26,674,187");
    expect(formatBdt(plain(dig.total))).toBe("29,819,484");
    expect(formatBdt(press.totalCol15)).toBe("2,163,400");
    expect(formatBdt(plain(press.total))).toBe("2,339,400");
    expect(formatBdt(ft("press").totals.total)).toBe(formatBdt(plain(press.total)));
    expect([ft("elec").reported, ft("dig").reported, ft("press").reported]).toEqual([5, 4, 4]);
  });

  it("Digital grand total: the page shows his 29,819,484 (Facebook Oct'26 kept at 3,048,101.538)", () => {
    const his = hisCells("Digital");
    const v = channelView({ sheet: data!.dig, fyStart: 2026, rows: "all" });
    expect(plain(his.total)).toBeCloseTo(29_819_484.498, 3);
    expect(v.totals.total).toBeCloseTo(plain(his.total), 4);
    expect(formatBdt(v.totals.total)).toBe("29,819,484");
  });
});
