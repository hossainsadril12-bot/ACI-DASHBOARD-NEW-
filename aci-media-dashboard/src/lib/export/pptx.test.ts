import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import { reportPptx } from "./pptx";
import type { Report } from "./report";

const r: Report = {
  title: "Billing Overview", subtitle: "Billed and unbilled", business: "Salt", filters: ["Business: Salt", "FY 2025-26"],
  downloadedOn: "2026-12-08",
  keys: [{ label: "Billed", value: 1234.5, unit: "BDT Mn", kind: "dec" }],
  tables: [
    { title: "By month", columns: [{ heading: "Month", kind: "text" }, { heading: "Billed (BDT Mn)", kind: "dec" }, { heading: "Unbilled (BDT Mn)", kind: "dec" }],
      rows: [{ cells: ["Jul", 1, 2] }, { cells: ["Aug", 3, 4] }, { cells: ["Total", 4, 6], total: true }] },
    { title: "Lines", columns: [{ heading: "Month", kind: "text" }, { heading: "TV", kind: "dec" }], rows: [{ cells: ["Jul", 1] }, { cells: ["Aug", 2] }] },
    { title: "Status", columns: [{ heading: "Status", kind: "text" }, { heading: "Bills", kind: "int" }], rows: [{ cells: ["Paid", 3] }, { cells: ["Awaiting", 2] }] },
  ],
  charts: [
    { title: "Billed vs unbilled", unit: "BDT Mn", kind: "columns", table: 0, label: 0, series: [1, 2], colors: [null, "#f59e0b"] },
    { title: "TV by month", unit: "BDT Mn", kind: "lines", table: 1, label: 0, series: [1] },
    { title: "Bills by status", unit: "bills", kind: "bars", table: 2, label: 0, series: [1], labelColors: ["#16a34a", "#d97706"] },
  ],
};

async function open(rep: Report) {
  const buf = await reportPptx(rep);
  expect(buf.subarray(0, 2).toString("latin1")).toBe("PK");
  return JSZip.loadAsync(buf);
}
const files = (zip: JSZip, re: RegExp) => Object.keys(zip.files).filter((n) => re.test(n)).sort((a, b) => a.localeCompare(b, "en", { numeric: true }));
const text = (zip: JSZip, name: string) => zip.file(name)!.async("string");

describe("reportPptx", () => {
  it("writes one slide per planned slide: cover, keys, 3 charts, 3 tables", async () => {
    const zip = await open(r);
    expect(files(zip, /^ppt\/slides\/slide\d+\.xml$/)).toHaveLength(8);
  });

  it("puts the title, business, filters and date on the cover, in DM Sans, with no footer", async () => {
    const zip = await open(r);
    const cover = await text(zip, "ppt/slides/slide1.xml");
    for (const s of ["Billing Overview", "Salt", "Business: Salt", "FY 2025-26", "Downloaded 8 Dec 2026", "Media Mind · ACI Limited"]) expect(cover).toContain(s);
    expect(cover).toContain('typeface="DM Sans"');
    expect(cover).not.toContain("1 / 8");
  });

  it("has the footer and slide number on the other slides", async () => {
    const zip = await open(r);
    const s2 = await text(zip, "ppt/slides/slide2.xml");
    expect(s2).toContain("Media Mind · Billing Overview · Salt");
    expect(s2).toContain("2 / 8");
    expect(s2).toContain("1,234.50");
  });

  it("makes native charts: stacked columns, a line, and bars with a colour per bar", async () => {
    const zip = await open(r);
    const charts = await Promise.all(files(zip, /^ppt\/charts\/chart\d+\.xml$/).map((n) => text(zip, n)));
    expect(charts).toHaveLength(3);
    const [cols, line, bars] = charts;
    expect(cols).toContain('<c:barDir val="col"/>');
    expect(cols).toContain('<c:grouping val="stacked"/>');
    expect(cols).toContain("007F48");
    expect(cols).toContain("F59E0B");
    expect(cols).not.toContain("Total");
    expect(line).toContain("<c:lineChart>");
    expect(bars).toContain('<c:barDir val="bar"/>');
    expect(bars).toContain("<c:dPt>");
    expect(bars).toContain("16A34A");
    expect(bars).toContain("D97706");
  });

  it("writes tables with the PDF number look and the bold total row", async () => {
    const zip = await open(r);
    const s6 = await text(zip, "ppt/slides/slide6.xml");
    expect(s6).toContain("<a:tbl>");
    expect(s6).toContain("Billed (BDT Mn)");
    expect(s6).toContain("4.00");
    expect(s6).toMatch(/b="1"[^>]*>(?:(?!<\/a:r>)[\s\S])*Total/);
  });

  it("uses DM Sans in every chart (axes, legend, data labels) and on the table cells, never Arial", async () => {
    const zip = await open(r);
    const charts = await Promise.all(files(zip, /^ppt\/charts\/chart\d+\.xml$/).map((n) => text(zip, n)));
    const faces = (x: string) => [...x.matchAll(/<a:latin typeface="([^"]+)"/g)].map((m) => m[1]);
    for (const c of charts) {
      expect(faces(c).length).toBeGreaterThan(0);
      expect(new Set(faces(c))).toEqual(new Set(["DM Sans"]));
    }
    // multi-series chart: the legend block itself carries the font
    expect(charts[0]).toMatch(/<c:legend>[\s\S]*typeface="DM Sans"[\s\S]*<\/c:legend>/);
    const tbl = await text(zip, "ppt/slides/slide6.xml");
    const cells = tbl.match(/<a:tc>[\s\S]*?<\/a:tc>/g)!;
    expect(cells.length).toBeGreaterThan(0);
    for (const c of cells) expect(c).toContain('typeface="DM Sans"');
  });

  it("keeps each colour with its row in horizontal bars, first row at the top", async () => {
    const rep: Report = {
      ...r,
      tables: [{ title: "Status", columns: [{ heading: "Status", kind: "text" }, { heading: "Bills", kind: "int" }],
        rows: [{ cells: ["Paid", 3] }, { cells: ["Awaiting", 2] }, { cells: ["Late", 1] }] }],
      charts: [{ title: "Bills by status", unit: "bills", kind: "bars", table: 0, label: 0, series: [1], labelColors: ["#16a34a", "#d97706", "#dc2626"] }],
    };
    const zip = await open(rep);
    const x = await text(zip, files(zip, /^ppt\/charts\/chart\d+\.xml$/)[0]);
    const cat = x.match(/<c:cat>[\s\S]*?<\/c:cat>/)![0];
    const order = [...cat.matchAll(/<c:v>([^<]*)<\/c:v>/g)].map((m) => m[1]);
    // catAxis minMax draws the first category at the bottom, so the first plan row (Paid) is last in the XML
    expect(order).toEqual(["Late", "Awaiting", "Paid"]);
    const dpt = [...x.matchAll(/<c:dPt>[\s\S]*?<c:idx val="(\d+)"\/>[\s\S]*?srgbClr val="([0-9A-F]{6})"/g)].map((m) => [Number(m[1]), m[2]]);
    expect(dpt).toEqual([[0, "DC2626"], [1, "D97706"], [2, "16A34A"]]);
  });

  it("shows a legend only for more than one series, and uses the plan's value-axis format", async () => {
    const zip = await open(r);
    const [cols, line, bars] = await Promise.all(files(zip, /^ppt\/charts\/chart\d+\.xml$/).map((n) => text(zip, n)));
    expect(cols).toContain("<c:legend>");
    expect(line).not.toContain("<c:legend>");
    expect(bars).not.toContain("<c:legend>");
    expect(cols).toMatch(/<c:valAx>[\s\S]*<c:numFmt formatCode="#,##0.00"/);
    expect(bars).toMatch(/<c:valAx>[\s\S]*<c:numFmt formatCode="#,##0"/);
  });

  it("puts the footer and slide number on every slide except the cover", async () => {
    const zip = await open(r);
    for (let i = 2; i <= 8; i++) {
      const s = await text(zip, `ppt/slides/slide${i}.xml`);
      expect(s).toContain("Media Mind · Billing Overview · Salt");
      expect(s).toContain(`${i} / 8`);
    }
  });

  it("strips characters XML cannot hold from every part of the file", async () => {
    const c = (n: number) => String.fromCharCode(n);
    const BAD = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\uD800-\uDFFF￾￿]/;
    const rep: Report = {
      ...r, title: `Bill${c(1)}ing`, filters: [`Search: a${c(0x0b)}b`],
      tables: [{ title: "By month", columns: [{ heading: "Month", kind: "text" }, { heading: "Billed", kind: "dec" }],
        rows: [{ cells: [`J${c(1)}ul`, 1] }, { cells: [`A${c(0x0b)}ug${c(0xd800)}`, 2] }] }],
      charts: [{ title: "Billed", unit: "BDT Mn", kind: "columns", table: 0, label: 0, series: [1] }],
    };
    const zip = await open(rep);
    let seen = 0;
    for (const n of Object.keys(zip.files).filter((f) => /\.(xml|rels)$/.test(f))) {
      seen += 1;
      expect(BAD.test(await text(zip, n)), n).toBe(false);
    }
    expect(seen).toBeGreaterThan(5);
    expect(await text(zip, "ppt/slides/slide1.xml")).toContain("Search: ab");
    expect(await text(zip, "docProps/core.xml")).toContain("<dc:title>Billing</dc:title>");
  });

  it("is compressed: a deck with a 15-row table stays small", async () => {
    const rows = Array.from({ length: 15 }, (_, i) => ({ cells: [`Month ${i}`, i, i * 2] }));
    const rep: Report = { ...r, tables: [{ ...r.tables[0], rows }], charts: [{ ...r.charts![0], table: 0 }] };
    const buf = await reportPptx(rep);
    expect(buf.length).toBeLessThan(100_000);
  });

  it("sets the deck title and holds no hyperlinks or images", async () => {
    const zip = await open(r);
    expect(await text(zip, "docProps/core.xml")).toContain("<dc:title>Billing Overview</dc:title>");
    expect(files(zip, /^ppt\/media\/.+/)).toHaveLength(0);
    for (const n of files(zip, /^ppt\/slides\/slide\d+\.xml$/)) expect(await text(zip, n)).not.toContain("hlinkClick");
  });
});
