import { getDb } from "@/db/client";
import { todayDhaka } from "@/lib/month";
import { spendWorkbook, XLSX_TYPE } from "@/server/export";
import { parseSpendQuery } from "@/server/filters";
import { routeGate } from "@/server/route-access";

/** The old Spend page's Excel export: same rule as that page (the admin, and visitors unless sign-in is required). */
export async function GET(req: Request) {
  const { refused } = await routeGate("/spend");
  if (refused) return refused;
  const q = parseSpendQuery(Object.fromEntries(new URL(req.url).searchParams), todayDhaka());
  const data = await spendWorkbook(getDb(), q);
  return new Response(Buffer.from(data), {
    headers: { "Content-Type": XLSX_TYPE, "Content-Disposition": `attachment; filename="aci-spend-${q.month}.xlsx"`, "Cache-Control": "no-store" },
  });
}
