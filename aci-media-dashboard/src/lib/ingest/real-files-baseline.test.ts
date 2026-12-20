import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { detectFileType } from "./detect";
import type { ReaderContext } from "./read-result";
import { READERS, READER_NEEDS_STYLES } from "./readers";
import { ATL_CATEGORIES, atlBrands, readAtlTitle } from "./readers/atl";
import { suggestAtlCategory, suggestOwnBrands } from "./suggestions";
import { openWorkbook, type Workbook } from "./workbook";
import { clientFiles, hasClientFiles } from "./test-workbooks";

/** What every reader gave for the client's 22 files on main 46f473f, before the upload checks. Gitignored: client data. */
const BASELINE = path.resolve("Asset/reader-baseline-2026-12-15.json");
const NOW = new Date("2026-12-15T06:00:00Z");
const DIGITAL_BIZ: Record<string, { slug: string; name: string }> = {
  "Hygiene_Business.xlsx": { slug: "hygiene", name: "Hygiene" },
  "Salt_Business.xlsx": { slug: "salt", name: "Salt" },
  "Toiletries_Business_Digital_Media_Data_FY_26-27.xlsx": { slug: "toiletries", name: "Toiletries" },
};

/** Files whose data changes on purpose, with the reason (a clean text number now read as its number). */
const CHANGED_DATA: Record<string, string> = {};
/** New warning lines each real file is expected to give, after its old warnings. */
const NEW_WARNINGS: Record<string, string[]> = {};

type Snap = { type: string; datasetKey: string; label: string; summary: string; months: string[]; rowCount: number; data: unknown; warnings: string[] };

function context(rel: string, wb: Workbook): ReaderContext {
  if (!rel.startsWith("atl/")) return { fileName: path.basename(rel), now: NOW, business: DIGITAL_BIZ[rel] ?? null };
  const title = readAtlTitle(wb);
  const c = ATL_CATEGORIES.find((x) => x[1] === suggestAtlCategory(title)!.name)!;
  return { fileName: "x.xlsx", now: NOW, atlCategory: { slug: c[0], name: c[1], business: c[2], ownBrands: suggestOwnBrands(title, atlBrands(wb)) } };
}

function readAll(): Record<string, Snap> {
  const out: Record<string, Snap> = {};
  for (const { rel, bytes } of clientFiles()) {
    const d = detectFileType(openWorkbook(new Uint8Array(bytes)));
    if (d.status !== "sure") throw new Error(`${rel}: not detected for sure`);
    const wb = openWorkbook(new Uint8Array(bytes), { styles: READER_NEEDS_STYLES.has(d.type) });
    const r = READERS[d.type]!(wb, context(rel, wb));
    out[rel] = JSON.parse(JSON.stringify({ type: r.type, datasetKey: r.datasetKey, label: r.label, summary: r.summary, months: r.months, rowCount: r.rowCount, data: r.data, warnings: r.warnings })) as Snap;
  }
  return out;
}

describe.skipIf(!hasClientFiles)("the client's real files read as they did before the upload checks", () => {
  if (process.env.WRITE_BASELINE === "1") {
    it("writes the baseline", () => {
      fs.writeFileSync(BASELINE, JSON.stringify(readAll()));
      expect(fs.existsSync(BASELINE)).toBe(true);
    });
    return;
  }
  it("has a baseline (run once on unchanged readers with WRITE_BASELINE=1)", () => expect(fs.existsSync(BASELINE), BASELINE).toBe(true));
  const base = fs.existsSync(BASELINE) ? (JSON.parse(fs.readFileSync(BASELINE, "utf8")) as Record<string, Snap>) : {};
  const now = fs.existsSync(BASELINE) ? readAll() : {};
  it.each(Object.keys(base))("%s", (rel) => {
    const { warnings: oldW, ...oldData } = base[rel];
    const { warnings: newW, ...newData } = now[rel];
    if (!CHANGED_DATA[rel]) expect(newData).toEqual(oldData);
    expect(newW).toEqual([...oldW, ...(NEW_WARNINGS[rel] ?? [])]);
  });
});
