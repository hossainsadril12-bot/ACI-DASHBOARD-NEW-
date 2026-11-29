import { describe, expect, it } from "vitest";
import { digitalBrands, readDigital, type DigitalData } from "./digital";
import { NeedsBusinessError, ReadError } from "../read-result";
import { openWorkbook } from "../workbook";
import { answerKey, clientFile, hasClientFiles, makeXlsx } from "../test-workbooks";

const open = (b: Buffer) => openWorkbook(new Uint8Array(b));
/** A moment in FY 2026-27, the FY his files are about. */
const NOW = new Date("2026-11-29T06:00:00Z");
const FILES = [
  ["Toiletries_Business_Digital_Media_Data_FY_26-27.xlsx", "Toiletries"],
  ["Hygiene_Business.xlsx", "Hygiene"],
  ["Salt_Business.xlsx", "Salt"],
] as const;

type KeyRow = DigitalData["raw"]["Meta"][number] & { ob?: string };

/**
 * digraw.json was made by his source/scripts/digraw.py, not by parseDigital. Two known differences:
 * - digraw.py line 48 adds `ob` (the brand as written in the sheet); template.html never produces or reads it, so it is dropped.
 * - template.html line 602 fills an empty Content Type with "Master TVC – …" for Savlon rows; digraw.py does not.
 *   That hits exactly these 3 Toiletries YouTube rows, so their expected Content Type is patched to his live upload's value.
 * Every other raw row must be equal as is.
 * Our one change from his reader: the filled-in text uses " - ", not his en dash (the en dash is ours, not his sheet's).
 */
const LINE_602_FILL: Record<string, string> = {
  "Savlon Relaunch - All Placement": "Master TVC - All Placement",
  "Savlon Relaunch - TV": "Master TVC - TV",
  "Savlon Relaunch - Mobile": "Master TVC - Mobile",
};
/** His built-in data with the filled-in Content Type written with " - " instead of his en dash. */
const plainDash = (rows: DigitalData["dig"]) => rows.map((o) => (o.content?.startsWith("Master TVC – ") ? { ...o, content: o.content.replace("Master TVC – ", "Master TVC - ") } : o));
function expectedRaw(rows: KeyRow[], biz: string, plat: string): DigitalData["raw"]["Meta"] {
  return rows.filter((x) => x.bz === biz).map(({ ob, ...row }) => {
    const fill = biz === "Toiletries" && plat === "YouTube" && ob ? LINE_602_FILL[ob] : undefined;
    if (!fill) return row;
    expect(row.r[2], `${ob}: the key's Content Type`).toBeNull();
    return { ...row, r: row.r.map((v, i) => (i === 2 ? fill : v)) };
  });
}

describe.skipIf(!hasClientFiles)("Digital: the 3 real files match his built-in data", () => {
  const dig3 = hasClientFiles ? answerKey<DigitalData["dig"]>("dig3.json") : [];
  const digraw = hasClientFiles ? answerKey<{ rows: Record<"Meta" | "YouTube" | "TikTok", KeyRow[]> }>("digraw.json") : { rows: { Meta: [], YouTube: [], TikTok: [] } };
  it("patches exactly the 3 known line-602 rows", () => {
    const hits = digraw.rows.YouTube.filter((x) => x.bz === "Toiletries" && x.ob && x.ob in LINE_602_FILL);
    expect(hits.map((x) => x.ob)).toEqual(Object.keys(LINE_602_FILL));
  });
  it.each(FILES)("%s is %s and equals his data", (file, biz) => {
    // A name without an FY and a "now" in FY 2026-27: the months his built-in data has.
    const r = readDigital(open(clientFile(file)), { fileName: "renamed.xlsx", business: { slug: biz.toLowerCase(), name: biz }, now: NOW });
    expect(r.datasetKey).toBe(`digital:${biz.toLowerCase()}`);
    expect(r.label).toMatch(new RegExp(`^Digital, ${biz}, \\w{3}'\\d{2} to \\w{3}'\\d{2}$`));
    expect(r.data.dig).toEqual(plainDash(dig3.filter((x) => x.bz === biz)));
    for (const p of ["Meta", "YouTube", "TikTok"] as const) expect(r.data.raw[p], p).toEqual(expectedRaw(digraw.rows[p], biz, p));
  });
  it.each(FILES)("reads %s's months from its month cells, whatever today is and whatever its name", (file, biz) => {
    const later = new Date("2028-09-01T06:00:00Z"); // FY 2028-29
    for (const fileName of [file, "renamed.xlsx", "renamed FY 28-29.xlsx"]) {
      const r = readDigital(open(clientFile(file)), { fileName, business: { slug: biz.toLowerCase(), name: biz }, now: later });
      expect(r.data.dig, fileName).toEqual(plainDash(dig3.filter((x) => x.bz === biz)));
      expect(r.months, fileName).toEqual([...new Set(dig3.filter((x) => x.bz === biz).map((x) => x.m!))].sort());
      expect(r.warnings, fileName).toContain("Months read from the month cells");
      expect(r.warnings.filter((w) => w.startsWith("Months read")), fileName).toHaveLength(1);
    }
  });
});

describe("Digital months come from the month cells when they hold a year", () => {
  const head = ["Brand", "Month", "Content Type", "Content Link", "Bid Type", "Reach", "Impressions", "Spent (USD)"];
  const row = (m: string) => ["Mystery Brand", m, "Video", "https://facebook.com/x", "CPV", 10, 100, 5];
  const read = (months: string[], fileName: string, now = NOW) => readDigital(openWorkbook(new Uint8Array(makeXlsx([
    { name: "Meta", rows: [head, [], ...months.map(row)] }, { name: "YouTube", rows: [head] }, { name: "TikTok", rows: [head] },
  ]))), { fileName, business: { slug: "salt", name: "Salt" }, now });

  it("takes the cell's year over the file name's FY", () => {
    const r = read(["Jul'25"], "Salt_FY_26-27.xlsx");
    expect(r.months).toEqual(["2025-07"]);
    expect(r.data.raw.Meta[0].m).toBe("2025-07");
    expect(r.warnings).toContain("Months read from the month cells");
    expect(r.warnings.filter((w) => w.startsWith("Months read"))).toHaveLength(1);
  });
  it.each([
    ["Jul'26", "2026-07"], [" July '26 ", "2026-07"], ["Sept'26", "2026-09"], ["September'26", "2026-09"], ["July'26 \n\n\n", "2026-07"],
    ["Jul’26", "2026-07"], ["Jan ‘ 27", "2027-01"], ["Jul 2026", "2026-07"], ["Mar'2029", "2029-03"], ["Dec'24", "2024-12"],
  ])("reads %j as %s whatever the name and today", (cell, month) => {
    expect(read([cell], "Salt_FY_27-28.xlsx", new Date("2031-01-01T00:00:00Z")).months).toEqual([month]);
  });
  it("uses the fallback FY for a cell without a year, and says so in one line", () => {
    const r = read(["Jul'25", "Dec"], "Salt_FY_27-28.xlsx");
    expect(r.months).toEqual(["2025-07", "2027-12"]);
    expect(r.warnings).toContain("Months read as FY 2027-28 (from the file name)");
    expect(r.warnings.filter((w) => w.startsWith("Months read"))).toHaveLength(1);
    expect(read(["Dec"], "Salt.xlsx").warnings).toContain("Months read as FY 2026-27 (from today's date)");
  });
});

describe("Digital months without a year follow the file's FY", () => {
  const head = ["Brand", "Month", "Content Type", "Content Link", "Bid Type", "Reach", "Impressions", "Spent (USD)"];
  const row = (m: string) => ["Mystery Brand", m, "Video", "https://facebook.com/x", "CPV", 10, 100, 5];
  const book = () => openWorkbook(new Uint8Array(makeXlsx([
    { name: "Meta", rows: [head, [], row("Jul"), row("Dec"), row("January"), row("June")] },
    { name: "YouTube", rows: [head] }, { name: "TikTok", rows: [head] },
  ])));
  const SALT = { slug: "salt", name: "Salt" };
  const read = (fileName: string, now: Date) => readDigital(book(), { fileName, business: SALT, now });

  it.each(["Salt_FY_27-28.xlsx", "Salt FY 27-28.xlsx", "Salt_FY2027-28.xlsx", "Salt 2027-28.xlsx", "salt_fy27-28.xlsx"])("takes FY 2027-28 from %s", (name) => {
    const r = read(name, NOW);
    expect(r.months).toEqual(["2027-07", "2027-12", "2028-01", "2028-06"]);
    expect(r.data.dig.map((o) => o.m)).toEqual(["2027-07", "2027-12", "2028-01", "2028-06"]);
    expect(r.data.raw.Meta.map((o) => o.m)).toEqual(["2027-07", "2027-12", "2028-01", "2028-06"]);
    expect(r.label).toBe("Digital, Salt, Jul'27 to Jun'28");
    expect(r.warnings).toContain("Months read as FY 2027-28 (from the file name)");
  });
  it("uses the FY today falls in, in Dhaka, when the name holds none", () => {
    const r = read("Salt_Business.xlsx", new Date("2027-06-30T18:30:00Z")); // 1 Jul 2027 00:30 in Dhaka: FY 2027-28
    expect(r.months).toEqual(["2027-07", "2027-12", "2028-01", "2028-06"]);
    expect(r.warnings).toContain("Months read as FY 2027-28 (from today's date)");
    const before = read("Salt_Business.xlsx", new Date("2027-06-30T17:30:00Z")); // 30 Jun 2027 23:30 in Dhaka: FY 2026-27
    expect(before.months).toEqual(["2026-07", "2026-12", "2027-01", "2027-06"]);
    expect(before.warnings).toContain("Months read as FY 2026-27 (from today's date)");
  });
  it("ignores a year pair that is not one FY", () => {
    const r = read("Salt FY 27-29.xlsx", NOW);
    expect(r.months).toEqual(["2026-07", "2026-12", "2027-01", "2027-06"]);
    expect(r.warnings).toContain("Months read as FY 2026-27 (from today's date)");
  });
  it.each(["Salt FY 2027-2028.xlsx", "Salt_FY_2027_2028.xlsx", "fy2027-2028.xlsx"])("takes FY 2027-28 from a four-digit end year in %s", (name) => {
    const r = read(name, NOW);
    expect(r.months).toEqual(["2027-07", "2027-12", "2028-01", "2028-06"]);
    expect(r.warnings).toContain("Months read as FY 2027-28 (from the file name)");
  });
  it.each(["Salt FY 2027-2029.xlsx", "Salt FY 2027-2128.xlsx"])("ignores a four-digit pair that is not one FY: %s", (name) => {
    expect(read(name, NOW).warnings).toContain("Months read as FY 2026-27 (from today's date)");
  });
  it.each(["Notify 27-28.xlsx", "Salt_Notify_27-28.xlsx", "SaltFY 27-28.xlsx"])("needs FY to start a word, so %s falls back to today", (name) => {
    const r = read(name, NOW);
    expect(r.months).toEqual(["2026-07", "2026-12", "2027-01", "2027-06"]);
    expect(r.warnings).toContain("Months read as FY 2026-27 (from today's date)");
  });
  it.each(["Salt FY 19-20.xlsx", "Salt FY 1999-00.xlsx", "Salt 2019-20.xlsx", "Salt FY 2100-01.xlsx", "Salt 2150-51.xlsx"])("ignores an implausible FY in %s", (name) => {
    const r = read(name, NOW);
    expect(r.months).toEqual(["2026-07", "2026-12", "2027-01", "2027-06"]);
    expect(r.warnings).toContain("Months read as FY 2026-27 (from today's date)");
  });
  it.each([["Salt FY 20-21.xlsx", "2020-21"], ["Salt FY 2099-2100.xlsx", "2099-00"], ["Salt 2099-00.xlsx", "2099-00"]])("accepts the edge years in %s", (name, fy) => {
    expect(read(name, NOW).warnings).toContain(`Months read as FY ${fy} (from the file name)`);
  });
});

describe("Digital platform split and filled-in content", () => {
  const head = ["Brand", "Month", "Content Type", "Content Link", "Bid Type", "Reach", "Impressions", "Spent (USD)"];
  const read = (rows: unknown[][], sheet = "Meta") => readDigital(openWorkbook(new Uint8Array(makeXlsx([
    ...["Meta", "YouTube", "TikTok"].map((name) => ({ name, rows: name === sheet ? [head, [], ...rows] : [head] })),
  ]))), { fileName: "d.xlsx", business: { slug: "salt", name: "Salt" }, now: NOW });
  it("splits Meta into Facebook and Instagram by the link, whatever its case", () => {
    const r = read([
      ["A", "Jul'26", "Video", "https://www.Facebook.com/x", "CPV", 1, 10, 1],
      ["A", "Jul'26", "Video", "https://WWW.INSTAGRAM.COM/p/1", "CPV", 1, 10, 1],
      ["A", "Jul'26", "Video", "https://www.facebook.com/y", "CPV", 1, 10, 1],
      ["A", "Jul'26", "Video", "https://fb.me/z", "CPV", 1, 10, 1],
    ]);
    expect(r.data.dig.map((o) => o.p2)).toEqual(["Facebook", "Instagram", "Facebook", "Meta"]);
    expect(read([["A", "Jul'26", "Video", "https://facebook.com/x", "CPV", 1, 10, 1]], "YouTube").data.dig[0].p2).toBe("YouTube");
  });
  it("fills an empty Savlon Content Type with \"Master TVC - \" and no en dash", () => {
    const r = read([["Savlon Relaunch - TV", "Jul'26", null, "https://facebook.com/x", "CPV", 1, 10, 1], ["Lizol (Kitchen)", "Jul'26", null, null, "CPV", 1, 10, 1]]);
    expect(r.data.dig.map((o) => o.content)).toEqual(["Master TVC - TV", undefined]);
    expect(r.data.raw.Meta[0].r[2]).toBe("Master TVC - TV");
    const other = read([["Lizol - Floor", "Jul'26", null, null, "CPV", 1, 10, 1]]);
    expect(other.data.dig[0].content).toBe("Master TVC - Floor");
  });
});

describe("Digital read errors", () => {
  const sheet = (name: string, rows: unknown[][]) => ({ name, rows });
  const head = ["Brand", "Month", "Content Type", "Content Link", "Bid Type", "Reach", "Impressions", "Spent (USD)"];
  const SALT = { slug: "salt", name: "Salt" };
  it("asks for the business whenever the caller has none, even when the brands would settle it", () => {
    const b = makeXlsx([sheet("Meta", [head, [], ["Freedom Sanitary Napkin", "Jul'26", "Video", "https://facebook.com/x", "CPV", 10, 100, 5]]), sheet("YouTube", [head]), sheet("TikTok", [head])]);
    expect(() => readDigital(open(b), { fileName: "Hygiene_Business.xlsx" })).toThrow(new NeedsBusinessError("Pick the business."));
    expect(() => readDigital(open(b), { fileName: "Hygiene_Business.xlsx", business: null })).toThrow(NeedsBusinessError);
  });
  it("uses the caller's business for the key, label and every row", () => {
    const b = makeXlsx([sheet("Meta", [head, [], ["Mystery Brand", "Jul'26", "Video", "https://facebook.com/x", "CPV", 10, 100, 5]]), sheet("YouTube", [head]), sheet("TikTok", [head])]);
    const r = readDigital(open(b), { fileName: "digital.xlsx", business: { slug: "home-care", name: "Home Care" }, now: NOW });
    expect(r.datasetKey).toBe("digital:home-care");
    expect(r.label).toBe("Digital, Home Care, Jul'26 to Jul'26");
    expect(r.summary).toMatch(/^Home Care: 1 ads/);
    expect(r.data.dig.map((o) => o.bz)).toEqual(["Home Care"]);
    expect(r.data.raw.Meta.map((o) => o.bz)).toEqual(["Home Care"]);
  });
  it("does not throw on a brand cell named like a prototype key", () => {
    const b = makeXlsx([sheet("Meta", [head, [], ["constructor", "Jul'26", "Video", "https://facebook.com/x", "CPV", 10, 100, 5]]), sheet("YouTube", [head]), sheet("TikTok", [head])]);
    expect(readDigital(open(b), { fileName: "digital.xlsx", business: SALT }).datasetKey).toBe("digital:salt");
  });
  it("lists the brands, skipping a percentage sub-header row 2", () => {
    const sub = ["Savlon Soap", null, null, null, null, null, null, 0.25];
    const b = makeXlsx([sheet("Meta", [head, sub, ["Freedom Sanitary Napkin", "Jul'26", "Video", "https://facebook.com/x", "CPV", 10, 100, 5]]), sheet("YouTube", [head]), sheet("TikTok", [head])]);
    expect(digitalBrands(open(b))).toEqual(["Freedom Sanitary Napkin"]);
  });
  it("refuses a file with no ad rows", () => {
    const b = makeXlsx([sheet("Meta", [head]), sheet("YouTube", [head]), sheet("TikTok", [head])]);
    expect(() => readDigital(open(b), { fileName: "Salt.xlsx", business: SALT })).toThrow(new ReadError("No ad rows were found in the Meta, YouTube or TikTok sheets."));
  });
});
