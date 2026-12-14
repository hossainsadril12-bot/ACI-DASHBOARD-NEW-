import { beforeAll, describe, expect, it } from "vitest";
import { YOUR_BUSINESSES, type BusinessScope } from "@/lib/business-scope";
import type { BillboardRow } from "@/lib/ingest/readers/billboard";
import type { CalendarData } from "@/lib/ingest/readers/calendar";
import type { FyRow } from "@/lib/ingest/readers/fy";
import { createBrand, createBusiness } from "@/store/catalog";
import type { Store } from "@/store/client";
import { publishVersion } from "@/store/datasets";
import { createTestStore } from "@/store/test-store";
import { buildReport } from "./pages";

// Downloads call the page builders with the same scope, so a brand-limited person's file has only their brands.
const TODAY = "2026-12-07";
const z = (...v: number[]) => [...v, ...Array(12 - v.length).fill(0)];
let store: Store;
let scope: BusinessScope;

beforeAll(async () => {
  store = await createTestStore();
  await createBusiness(store, "Toiletries");
  await createBusiness(store, "Hygiene");
  const savlon = (await createBrand(store, "toiletries", "Savlon")).id;
  await createBrand(store, "toiletries", "Lux");
  await createBrand(store, "hygiene", "Angel");
  scope = { slugs: ["toiletries", "hygiene"], name: YOUR_BUSINESSES, brands: { toiletries: [savlon] } };
  const fy: FyRow[] = [
    { biz: "Toiletries", b: "Savlon", med: "TV", m: z(1), py: 1 },
    { biz: "Toiletries", b: "Lux", med: "TV", m: z(4), py: 1 },
    { biz: "Hygiene", b: "Angel", med: "OOH", m: z(2), py: 1 },
  ];
  await publishVersion(store, { datasetKey: "fy", kind: "fy", label: "FY spend, FY 2026-27", source: "upload", summary: { fyStart: 2026 }, data: fy });
  const cal: CalendarData = {
    months: [{
      m: "2026-07", label: "Jul'26",
      rows: [{ biz: "Toiletries", b: "Savlon", v: [1, 0, 0, 0], t: 1 }, { biz: "Toiletries", b: "Lux", v: [5, 0, 0, 0], t: 5 }],
      notes: { tvCount: "Savlon: 3 ; Lux: 7" },
    }],
  };
  await publishVersion(store, { datasetKey: "calendar", kind: "calendar", label: "Calendar", source: "upload", summary: { fyStart: 2026 }, data: cal });
  const bill = (sl: number, b: string): BillboardRow => ({
    sl0: null, v: `V${sl}`, po: "", bill: `B${sl}`, poa: 1000, ba: 1000, diff: 0, st: null, en: null, sb: "2026-09-05", pr: null, stR: null, enR: null,
    biz: "Toiletries", bz: "Toiletries", b, billc: null, chq: null, loc: "", cm: "", show: "", status: "Payment Done", sl,
  });
  await publishVersion(store, { datasetKey: "billboard", kind: "billboard", label: "Billboard billing", source: "upload", summary: {}, data: { legend: ["Payment Done"], rows: [bill(1, "Savlon"), bill(2, "Lux")] } });
});

const build = (page: "home" | "fy-spend" | "calendar" | "billing-ooh", business: BusinessScope) =>
  buildReport(page, { store, business, query: new URLSearchParams(), today: TODAY });

describe("downloads with a brand limit", () => {
  it.each(["home", "fy-spend", "calendar", "billing-ooh"] as const)("%s has only their brands; the positive control has Lux", async (page) => {
    const mine = JSON.stringify(await build(page, scope));
    expect(mine).toContain("Savlon");
    expect(mine).not.toContain("Lux");
    expect(JSON.stringify(await build(page, null))).toContain("Lux");
  });
});
