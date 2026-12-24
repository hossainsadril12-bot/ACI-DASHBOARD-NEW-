import { fyMonths } from "@/lib/fy";
import type { FyRow } from "@/lib/ingest/readers/fy";
import { fyStartOf } from "@/lib/manual/rules";
import { budgetStatus, type BudgetLevel } from "@/lib/rules";

// Plan (/plan): the fixed lists, the shapes the page draws and the pure figures. Safe for the browser: no store.

export const PLAN_CHANNELS = [
  { code: "TV", name: "TV" },
  { code: "PRESS", name: "Press" },
  { code: "RADIO", name: "Radio" },
  { code: "OOH", name: "OOH" },
  { code: "DIGITAL", name: "Digital" },
  { code: "META", name: "Meta" },
  { code: "YOUTUBE", name: "YouTube" },
  { code: "TIKTOK", name: "TikTok" },
] as const;
export type PlanChannel = (typeof PLAN_CHANNELS)[number]["code"];

export const CAMPAIGN_STATUSES = ["planned", "live", "done"] as const;
export type CampaignStatus = (typeof CAMPAIGN_STATUSES)[number];

/** Money on Plan: whole taka, 0 or more. The form and the store both ask this. */
export const isTaka = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 0;
export const BAD_PLANNED_AMOUNT = "Planned amounts must be whole taka, 0 or more";

export type CampaignInput = {
  brandId: number; name: string; startDate: string; endDate: string; status: CampaignStatus; notes?: string | null;
  lines: { channel: PlanChannel; plannedAmount: number }[];
};
export type CampaignView = {
  id: number; brandId: number; brandName: string; name: string; startDate: string; endDate: string;
  status: CampaignStatus; notes: string | null; updatedAt: string; total: number;
  lines: { code: PlanChannel; name: string; plannedAmount: number }[];
};
/** "no-spend": there is a budget, but the FY file has no figure for the month yet. */
export type PlanLevel = BudgetLevel | "no-spend";
export type BudgetRow = {
  brandId: number; brandName: string; budget: number | null; reason: string | null; planned: number;
  /** null = unknown (no FY data, another FY, a month not reported yet, or the brand is not in the file). Never shown as 0. */
  actual: number | null; level: PlanLevel; pct: number | null; plannedOverBudget: boolean;
};

type FyActive = { label: string; summary: Record<string, unknown>; data: FyRow[] };

/**
 * Taka spent per brand id in one month, from the active FY data. null when the data says nothing about that month;
 * a brand with no row in the data is not in the map (its spend is unknown).
 */
export function fySpendByBrand(active: FyActive | null, month: string, brandIdOf: (name: string) => number | null, now: Date): Map<number, number> | null {
  if (!active) return null;
  const i = fyMonths(fyStartOf(active, now)).indexOf(month);
  if (i < 0 || !active.data.some((r) => r.m.slice(i).some((x) => x))) return null;
  const mn = new Map<number, number>();
  for (const r of active.data) {
    const id = brandIdOf(r.b);
    if (id !== null) mn.set(id, (mn.get(id) ?? 0) + (r.m[i] ?? 0));
  }
  return new Map([...mn].map(([id, v]) => [id, Math.round(v * 1_000_000)]));
}

/** Budget against spend; unknown spend never reads as "On track". */
export function planStatus(actual: number | null, budget: number | null): { pct: number | null; level: PlanLevel } {
  if (actual === null && budget) return { pct: null, level: "no-spend" };
  return budgetStatus(actual ?? 0, budget);
}
