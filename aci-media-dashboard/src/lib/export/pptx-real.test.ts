import os from "node:os";
import path from "node:path";
import fs from "node:fs";
import JSZip from "jszip";
import { beforeAll, describe, expect, it } from "vitest";
import { ATL_CATEGORIES, atlBrands, readAtl, readAtlTitle } from "@/lib/ingest/readers/atl";
import { readBillboard } from "@/lib/ingest/readers/billboard";
import { readBilling } from "@/lib/ingest/readers/billing";
import { readCalendar } from "@/lib/ingest/readers/calendar";
import { readChannel } from "@/lib/ingest/readers/channel";
import { readDigital } from "@/lib/ingest/readers/digital";
import { readFy } from "@/lib/ingest/readers/fy";
import { readOohSites } from "@/lib/ingest/readers/ooh-sites";
import { suggestAtlCategory, suggestOwnBrands } from "@/lib/ingest/suggestions";
import { clientFile, clientFiles, hasClientFiles } from "@/lib/ingest/test-workbooks";
import { openWorkbook } from "@/lib/ingest/workbook";
import { OOH_SITES_KEY, siteFromRow } from "@/lib/ooh/site";
import { DOWNLOAD_PAGE_IDS, buildReport } from "@/server/download/pages";
import { applyCatalogChanges, createBrand, getCatalog } from "@/store/catalog";
import type { Store } from "@/store/client";
import { publishVersion } from "@/store/datasets";
import { setUsdRate } from "@/store/settings";
import { createTestStore } from "@/store/test-store";
import { pdfMeasure } from "./pdf";
import { SLIDE, TABLE_BOTTOM, TABLE_TOP, planPptx } from "./pptx-plan";
import { reportPptx } from "./pptx";

const TODAY = "2026-12-07";
const FY_FILE = "CB_media_Spent_Report_2026-27_V4_-_Oct_26_Updated_27.10.26.xlsx";
const DIGITAL = [
  ["Toiletries_Business_Digital_Media_Data_FY_26-27.xlsx", "toiletries", "Toiletries"],
  ["Hygiene_Business.xlsx", "hygiene", "Hygiene"],
  ["Salt_Business.xlsx", "salt", "Salt"],
] as const;
const OUT = path.join(os.tmpdir(), "p5c-real-times.txt");
const CONTENT = SLIDE.width - 2 * SLIDE.margin;

const pub = (store: Store, datasetKey: string, kind: string, label: string, data: unknown, summary: Record<string, unknown> = {}) =>
  publishVersion(store, { datasetKey, kind, label, source: "upload", summary, data, file: { name: `${label}.xlsx`, bytes: Buffer.from("x") } });
const open = (name: string, styles = false) => openWorkbook(new Uint8Array(clientFile(name)), styles ? { styles: true } : undefined);

describe.skipIf(!hasClientFiles)("PowerPoint on his real files, all 14 pages", () => {
  let store: Store;
  beforeAll(async () => {
    fs.writeFileSync(OUT, "");
    store = await createTestStore();
    const fyStart = 2026;
    const fy = readFy(open(FY_FILE), { fileName: FY_FILE });
    await pub(store, "fy", "fy", fy.label, fy.data, { fyStart });
    const cal = readCalendar(open("All_Activity_Calender_FY_26-27.xlsx"));
    await pub(store, "calendar", "calendar", cal.label, cal.data, { fyStart });
    const ch = readChannel(open("Channel_Cost_26-27_Nov26_Updated_V5_11.11.26.xlsx"));
    await pub(store, "channel", "channel", ch.label, ch.data, { fyStart });
    const bl = readBilling(open("Dashboard_Media_Final_Fixed_26th_October_2026.xlsx"));
    await pub(store, "billing", "billing", bl.label, bl.data);
    const bb = readBillboard(open("Billboard_Billing_Status_Updated_10th_Nov26.xlsx", true));
    await pub(store, "billboard", "billboard", bb.label, bb.data);
    const sites = readOohSites(open("ACI_CB_Media_Billboard_Master_Sheet_02_Nov_Updated_2026.xlsx"));
    await pub(store, OOH_SITES_KEY, "ooh-sites", sites.label, sites.data.map((r, i) => siteFromRow(r, `s${i + 1}`)));
    await setUsdRate(store, 123);

    const atl = clientFiles().filter((f) => f.rel.startsWith("atl/")).map((f) => {
      const wb = openWorkbook(new Uint8Array(f.bytes));
      const title = readAtlTitle(wb);
      const c = ATL_CATEGORIES.find((x) => x[1] === suggestAtlCategory(title)!.name)!;
      const ctx = { fileName: "x.xlsx", atlCategory: { slug: c[0], name: c[1], business: c[2], ownBrands: suggestOwnBrands(title, atlBrands(wb)) } };
      return { data: readAtl(wb, ctx).data, fileName: f.rel.slice(4), biz: c[2], own: ctx.atlCategory.ownBrands };
    });
    const names = new Set<string>([...DIGITAL.map((d) => d[2]), ...atl.map((a) => a.biz), ...fy.data.map((x) => x.biz), "Salt"]);
    await store.transaction((tx) => applyCatalogChanges(tx, [...names].map((name) => ({ op: "addBusiness" as const, name }))));
    const businesses = (await getCatalog(store)).businesses;
    await createBrand(store, businesses.find((b) => b.name === "Salt")!.slug, "ACI Pure Salt").catch(() => undefined);
    await store.transaction((tx) => applyCatalogChanges(tx, atl.map((x) => ({ op: "addAtl" as const, name: x.data.name, businessSlug: businesses.find((b) => b.name === x.biz)!.slug, ownBrands: x.own }))));
    const catalog = await getCatalog(store);
    for (const x of atl) await pub(store, `atl:${catalog.atl.find((a) => a.name === x.data.name)!.slug}`, "atl", x.fileName, x.data);
    for (const [file, slug, name] of DIGITAL) {
      await pub(store, `digital:${slug}`, "digital", slug, readDigital(open(file), { fileName: file, business: { slug, name }, now: new Date() }).data);
    }
  }, 120_000);

  it.each(DOWNLOAD_PAGE_IDS)("%s: plan rules, zip parts, and time", async (id) => {
    const report = await buildReport(id, { store, business: null, query: new URLSearchParams(), today: TODAY });
    expect(report, `${id} has a report`).not.toBeNull();
    const plan = planPptx(report!, await pdfMeasure());
    let charts = 0;
    for (const s of plan.slides) {
      if (s.kind === "table") {
        expect(s.size, `${id} ${s.title} size`).toBeGreaterThanOrEqual(8);
        expect(s.rows.filter((r) => !r.total).length, `${id} ${s.title} rows`).toBeLessThanOrEqual(15);
        const used = s.headerHeight + s.rows.reduce((n, r) => n + r.height, 0);
        expect(used, `${id} ${s.title} height`).toBeLessThanOrEqual(TABLE_BOTTOM - TABLE_TOP + 1e-9);
        expect(Math.abs(s.columns.reduce((n, c) => n + c.width, 0) - CONTENT), `${id} ${s.title} width`).toBeLessThan(0.001);
      } else if (s.kind === "chart") {
        charts++;
        expect(s.series.length, `${id} ${s.title} has series`).toBeGreaterThan(0);
        for (const ser of s.series) expect(ser.values.length, `${id} ${s.title} ${ser.name}`).toBe(s.labels.length);
      }
    }
    if (id === "billing-sheet" || id === "billing-ooh") {
      const sl = plan.slides.flatMap((s) => (s.kind === "table" ? [s] : [])).filter((s) => s.columns.some((c) => c.heading === "SL"));
      expect(sl.length, `${id} has a table with an SL column`).toBeGreaterThan(0);
      const rows = sl.flatMap((s) => s.rows.filter((r) => !r.total).map((r) => r.cells[s.columns.findIndex((c) => c.heading === "SL")]));
      expect(rows.length, `${id} SL rows`).toBeGreaterThan(0);
      for (const cell of rows) expect(cell, `${id} SL cell`).toMatch(/^\d+$/);
    }
    const t0 = performance.now();
    const buf = await reportPptx(report!);
    const ms = Math.round(performance.now() - t0);
    fs.appendFileSync(OUT, `${id}: ${ms} ms, ${buf.length} bytes, ${plan.slides.length} slides, ${charts} charts\n`);
    expect(buf.subarray(0, 2).toString("latin1")).toBe("PK");
    const zip = await JSZip.loadAsync(buf);
    const count = (re: RegExp) => Object.keys(zip.files).filter((n) => re.test(n)).length;
    expect(count(/^ppt\/slides\/slide\d+\.xml$/), `${id} slide parts`).toBe(plan.slides.length);
    expect(count(/^ppt\/charts\/chart\d+\.xml$/), `${id} chart parts`).toBe(charts);
    expect(ms, `${id} under 2 s`).toBeLessThan(2000);
  }, 30_000);
});
