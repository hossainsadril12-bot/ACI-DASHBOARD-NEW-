import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { CalendarData, CalendarRow } from "@/lib/ingest/readers/calendar";
import { FY_MEDIA } from "@/lib/manual/rules";
import { calendarView, type CalendarParams } from "@/lib/pages/calendar";
import { phoneKeysAt, phoneTitleAt } from "@/lib/test-support/phone-keys";
import { Gantt } from "./gantt";
import { Sheet } from "./sheet";

vi.mock("@/components/ui/table", async (orig) => (await import("@/lib/test-support/phone-keys")).phoneKeysModule(await orig()));

// Phone cards (under 640 px) on 3.1. The Gantt: each row's first 5 months with spend, plus FYTD, worked out per row from
// the page's own data (column 0 is Brand, 1 to 12 the months, 13 FYTD). The Sheet: the brand as the title (column 1;
// column 0 names the business on its first brand only), with every field: four media and the Total, so the blank
// ones (no activity) drop out of the card on their own.

const row = (biz: string, b: string, ...v: number[]): CalendarRow => ({ biz, b, v, t: v.reduce((a, x) => a + x, 0) });
const month = (m: string, rows: CalendarRow[]) => ({ m, label: m, rows, notes: {} });
const BIZ = [{ slug: "toiletries", name: "Toiletries" }];
// v = [TV, Digital, Print, OOH]; Jul to Jan uploaded. Savlon is off air in Aug; Lux only in Sep.
const DATA: CalendarData = {
  months: ["2026-07", "2026-08", "2026-09", "2026-10", "2026-11", "2026-12", "2027-01"].map((m, i) =>
    month(m, [row("Toiletries", "Savlon", i === 1 ? 0 : i + 1, 0, 0, 0), row("Toiletries", "Lux", i === 2 ? 2 : 0, 0, 0, 0)]),
  ),
};
const view = (params: CalendarParams) => calendarView({
  data: DATA, fyStart: 2026, today: "2027-01", params, business: null,
  businessOf: (n) => BIZ.find((b) => b.name === n) ?? null, brandOf: () => null,
});
const GANTT: CalendarParams = { view: "gantt", media: [...FY_MEDIA], inactive: false, sheet: null };
const gantt = renderToStaticMarkup(<Gantt view={view(GANTT)} params={GANTT} />);
const SHEET: CalendarParams = { ...GANTT, view: "sheet" };
const sheet = renderToStaticMarkup(<Sheet view={view(SHEET)} params={SHEET} />);
/** The opening tag of the row with this testid whose text holds `name`. */
const rowTag = (html: string, testId: string, name: string) =>
  html.split("<tr").find((r) => r.includes(`data-testid="${testId}"`) && r.includes(`>${name}<`))?.split(">")[0] ?? "";
const rowKeys = (tag: string) => /data-phone-row-keys="([^"]*)"/.exec(tag)?.[1] ?? null;

describe("3.1 Gantt phone keys", () => {
  it("the table's keys are FYTD", () => {
    expect(phoneKeysAt(gantt, "calendar-gantt")).toBe("13");
  });
  it("a brand: its first 5 months with spend (Aug off air is skipped), then FYTD", () => {
    expect(rowKeys(rowTag(gantt, "gantt-brand-row", "Savlon"))).toBe("1,3,4,5,6,13");
  });
  it("a brand on air one month: that month and FYTD", () => {
    expect(rowKeys(rowTag(gantt, "gantt-brand-row", "Lux"))).toBe("3,13");
  });
  it("the business and Total rows: their first 5 months with spend, then FYTD", () => {
    expect(rowKeys(rowTag(gantt, "gantt-business-row", "Toiletries"))).toBe("1,3,4,5,6,13");
    expect(rowKeys(rowTag(gantt, "gantt-total-row", "Total"))).toBe("1,3,4,5,6,13");
  });
  it("on a phone card the lanes hide and the cell's media names show; the current-month outline goes", () => {
    const savlon = gantt.split("<tr").find((r) => r.includes('data-testid="gantt-brand-row"') && r.includes(">Savlon<"))!;
    const jul = savlon.split("<td").find((c) => c.includes('data-month="2026-07"'))!;
    const cls = (tag: string) => /class="([^"]*)"/.exec(tag)![1].replace(/&amp;/g, "&").replace(/&gt;/g, ">").split(" ");
    expect(cls(jul.split(">")[0])).toEqual(expect.arrayContaining(["in-data-[phone-table]:[&>.sr-only]:not-sr-only"]));
    const lanes = jul.match(/<div class="([^"]*flex-col[^"]*)"/)![1].split(" ");
    expect(lanes).toContain("in-data-[phone-table]:hidden");
    const current = gantt.split(/<t[hd]/).filter((c) => c.includes('data-current="true"'));
    expect(current.length, "positive control").toBeGreaterThan(0);
    for (const c of current) expect(cls(c.split(">")[0])).toContain("in-data-[phone-table]:after:hidden");
  });
});

describe("3.1 Gantt Total row", () => {
  it("is a total row like the other grids' (bold on a phone card, no gliding highlight); business and brand rows are not", () => {
    expect(rowTag(gantt, "gantt-total-row", "Total")).toMatch(/\sdata-total-row=""/);
    expect(rowTag(gantt, "gantt-business-row", "Toiletries")).not.toContain("data-total-row");
    expect(rowTag(gantt, "gantt-brand-row", "Savlon")).not.toContain("data-total-row");
  });
});

describe("3.1 Sheet phone keys", () => {
  it("every field, with the brand as the card title", () => {
    expect(phoneKeysAt(sheet, "calendar-sheet")).toBe("all");
    expect(phoneTitleAt(sheet, "calendar-sheet")).toBe("1");
  });
  /** The class list of each <td> in a row, HTML escapes undone. */
  const tdClasses = (rowHtml: string) =>
    rowHtml.split("<td").slice(1).map((c) => (/class="([^"]*)"/.exec(c.split(">")[0])?.[1] ?? "").replace(/&amp;/g, "&").split(" "));
  const rowsOf = (testId: string) => sheet.split("<tr").filter((r) => r.includes(`data-testid="${testId}"`));
  it("the Business field is left off every brand card, not only the later brands of a group (the cards are grouped)", () => {
    const brands = rowsOf("sheet-brand-row");
    expect(brands.length, "positive control: two brands").toBe(2);
    for (const b of brands) expect(tdClasses(b)[0]).toContain("in-data-[phone-table]:hidden");
    // The Brand (the title) and the figures stay.
    for (const b of brands) for (const cls of tdClasses(b).slice(1)) expect(cls).not.toContain("in-data-[phone-table]:hidden");
  });
  it("a group's Total card names its business on a phone (Toiletries Total); the wide table still reads Total", () => {
    const [total] = rowsOf("sheet-total-row");
    const title = total.split("<td")[1];
    const phoneOnly = /<span class="([^"]*)">([^<]*)<\/span>/.exec(title)!;
    expect(phoneOnly[1].split(" ")).toEqual(expect.arrayContaining(["hidden", "in-data-[phone-table]:inline"]));
    expect(phoneOnly[2]).toBe("Toiletries ");
    expect(title.slice(title.indexOf(">") + 1, title.indexOf("</td>")).replace(/<span[^>]*>[^<]*<\/span>/, "")).toBe("Total");
    // The Grand Total names nothing more.
    expect(rowsOf("sheet-grand-total")[0]).not.toContain("in-data-[phone-table]:inline");
  });
});
