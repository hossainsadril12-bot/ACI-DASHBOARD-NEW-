import { afterAll, describe, expect, it } from "vitest";
import { applyCatalogChanges, createBrand, createBusiness, setBrandHidden, setBusinessHidden } from "@/store/catalog";
import type { Store } from "@/store/client";
import { publishVersion } from "@/store/datasets";
import { createTestStore as openTestStore } from "@/store/test-store";
import { loadManualEntry } from "./manual-data";

const opened: Store[] = [];
const createTestStore = async () => { const s = await openTestStore(); opened.push(s); return s; };
afterAll(() => { for (const s of opened.splice(0)) s.$client.close(); });

const NOW = new Date("2026-11-19T06:00:00Z");
const EMPTY_SHEET = { rows: [], notes: [] };

describe("loadManualEntry", () => {
  it("starts empty when nothing is published: today's FY and his five statuses", async () => {
    expect(await loadManualEntry(await createTestStore(), NOW)).toEqual({
      channel: { versionId: null, fyStart: 2026, data: { elec: EMPTY_SHEET, dig: EMPTY_SHEET, press: EMPTY_SHEET } },
      fy: { versionId: null, fyStart: 2026, rows: [] },
      billboard: { versionId: null, data: { legend: ["Payment Done", "Cheque in Hand", "Finance/Audit", "Bill Error/DOC Problem", "Cheque in Counter"], rows: [] } },
      businesses: [],
      brandNames: {},
    });
  });

  it("gives each active version with its FY, and the visible businesses with their visible brands", async () => {
    const store = await createTestStore();
    const channelData = { elec: { rows: [{ sl: 1, n: "NTV", m: Array.from({ length: 12 }, () => 0) }], notes: [] }, dig: EMPTY_SHEET, press: EMPTY_SHEET };
    const ch = await publishVersion(store, { datasetKey: "channel", kind: "channel", label: "Channel Cost, Aug'25 to Aug'25", source: "upload", summary: { months: ["2025-08"] }, data: channelData });
    const fy = await publishVersion(store, { datasetKey: "fy", kind: "fy", label: "FY spend, FY 2025-26", source: "upload", summary: {}, data: [] });
    const bb = await publishVersion(store, { datasetKey: "billboard", kind: "billboard", label: "Billboard billing, 0 bills", source: "upload", summary: {}, data: { legend: ["Paid"], rows: [] } });
    await createBusiness(store, "Toiletries");
    await createBusiness(store, "Hygiene");
    await createBusiness(store, "Old Co");
    await setBusinessHidden(store, "old-co", true);
    await createBrand(store, "toiletries", "Savlon");
    const old = await createBrand(store, "toiletries", "Old Brand");
    await setBrandHidden(store, old.id, true);

    expect(await loadManualEntry(store, NOW)).toEqual({
      channel: { versionId: ch.versionId, fyStart: 2025, data: channelData },
      fy: { versionId: fy.versionId, fyStart: 2025, rows: [] },
      billboard: { versionId: bb.versionId, data: { legend: ["Paid"], rows: [] } },
      businesses: [{ slug: "hygiene", name: "Hygiene", brands: [] }, { slug: "toiletries", name: "Toiletries", brands: ["Savlon"] }],
      brandNames: { savlon: "Savlon", "old brand": "Old Brand" },
    });
  });

  it("gives every spelling the brand list matches, hidden brands too, with the official name to show", async () => {
    const store = await createTestStore();
    await createBusiness(store, "Toiletries");
    await store.transaction((tx) => applyCatalogChanges(tx, [{ op: "addBrand", name: "Savlon Handwash", businessSlug: "toiletries", alsoMatches: ["Savlon HW"] }]));
    const old = await createBrand(store, "toiletries", "Old Brand");
    await setBrandHidden(store, old.id, true);
    expect((await loadManualEntry(store, NOW)).brandNames).toEqual({ "savlon handwash": "Savlon Handwash", "savlon hw": "Savlon Handwash", "old brand": "Old Brand" });
  });

  it("opens only a limited person's own rows, businesses and brands", async () => {
    const store = await createTestStore();
    await createBusiness(store, "Toiletries");
    await createBusiness(store, "Hygiene");
    await createBrand(store, "toiletries", "Savlon");
    await createBrand(store, "hygiene", "Septex");
    const m = Array.from({ length: 12 }, () => 1);
    const fyRows = [
      { biz: "Toiletries", b: "Savlon", med: "TV", m, py: 0 },
      { biz: "Hygiene", b: "Septex", med: "TV", m, py: 0 },
      { biz: "Mystery Co", b: "Odd", med: "TV", m, py: 0 }, // business unknown
    ];
    await publishVersion(store, { datasetKey: "fy", kind: "fy", label: "FY spend, FY 2025-26", source: "upload", summary: {}, data: fyRows });
    const bill = (sl: number, biz: string) => ({
      sl0: sl, v: `Vendor ${sl}`, po: "", bill: `U-${sl}`, poa: 0, ba: 0, diff: 0, st: null, en: null, sb: null, pr: null, stR: null, enR: null,
      biz, bz: "Others", b: "", billc: null, chq: null, loc: "", cm: "", show: "", status: "Paid", sl,
    });
    await publishVersion(store, {
      datasetKey: "billboard", kind: "billboard", label: "Billboard billing, 3 bills", source: "upload", summary: {},
      data: { legend: ["Paid"], rows: [bill(1, "Hygiene"), bill(2, "toiletries"), bill(3, "")] },
    });

    const mine = await loadManualEntry(store, NOW, { slugs: ["toiletries"], name: "Your businesses" });
    expect(mine.fy.rows.map((r) => r.b)).toEqual(["Savlon"]);
    expect(mine.billboard.data.rows.map((r) => r.sl)).toEqual([2]);
    expect(mine.businesses).toEqual([{ slug: "toiletries", name: "Toiletries", brands: ["Savlon"] }]);
    expect(mine.brandNames).toEqual({ savlon: "Savlon" });
    expect(JSON.stringify(mine)).not.toMatch(/Hygiene|Septex|Mystery/);

    // All businesses: every row, as before (positive control).
    const all = await loadManualEntry(store, NOW, null);
    expect(all.fy.rows).toHaveLength(3);
    expect(all.billboard.data.rows).toHaveLength(3);
    expect(all.businesses).toHaveLength(2);
  });

  it("opens only a brand-limited person's own brands: rows, bills, brand lists", async () => {
    const store = await createTestStore();
    await createBusiness(store, "Toiletries");
    const savlon = (await createBrand(store, "toiletries", "Savlon")).id;
    await createBrand(store, "toiletries", "Lux");
    const row = (b: string) => ({ biz: "Toiletries", b, med: "TV", m: Array.from({ length: 12 }, () => 0), py: 0 });
    await publishVersion(store, { datasetKey: "fy", kind: "fy", label: "FY spend, FY 2026-27", source: "upload", summary: {}, data: [row("Savlon"), row("Lux")] });
    const billOf = (sl: number, b: string) => ({
      sl0: sl, v: `V${sl}`, po: "", bill: "", poa: 0, ba: 0, diff: 0, st: null, en: null, sb: null, pr: null, stR: null, enR: null,
      biz: "Toiletries", bz: "Toiletries", b, billc: null, chq: null, loc: "", cm: "", show: "", status: "Paid", sl,
    });
    await publishVersion(store, { datasetKey: "billboard", kind: "billboard", label: "Billboard billing", source: "upload", summary: {}, data: { legend: ["Paid"], rows: [billOf(1, "Savlon"), billOf(2, "Lux"), billOf(3, "")] } });
    const d = await loadManualEntry(store, NOW, { slugs: ["toiletries"], name: "Your businesses", brands: { toiletries: [savlon] } });
    expect(d.fy.rows.map((r) => r.b)).toEqual(["Savlon"]);
    expect(d.billboard.data.rows.map((r) => r.b)).toEqual(["Savlon"]);
    expect(d.businesses).toEqual([{ slug: "toiletries", name: "Toiletries", brands: ["Savlon"] }]);
    expect(d.brandNames).toEqual({ savlon: "Savlon" });
  });
});
