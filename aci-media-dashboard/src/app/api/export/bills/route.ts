import { getDb } from "@/db/client";
import { todayDhaka } from "@/lib/month";
import { billsWorkbook, XLSX_TYPE } from "@/server/export";
import { parseBillFilter } from "@/server/filters";
import { routeGate } from "@/server/route-access";

/** The old Billing page's Excel export: same rule as that page (the admin, and visitors unless sign-in is required). */
export async function GET(req: Request) {
  const { refused } = await routeGate("/billing");
  if (refused) return refused;
  const today = todayDhaka();
  const data = await billsWorkbook(getDb(), today, parseBillFilter(Object.fromEntries(new URL(req.url).searchParams)));
  return new Response(Buffer.from(data), {
    headers: { "Content-Type": XLSX_TYPE, "Content-Disposition": `attachment; filename="aci-bills-${today}.xlsx"`, "Cache-Control": "no-store" },
  });
}
