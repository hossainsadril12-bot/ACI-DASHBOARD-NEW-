import { beforeEach, describe, expect, it, vi } from "vitest";
import { clientFile, hasClientFiles } from "@/lib/ingest/test-workbooks";
import { openWorkbook } from "@/lib/ingest/workbook";
import { readOohSites } from "@/lib/ingest/readers/ooh-sites";
import { OOH_SITES_KEY, siteFromRow } from "@/lib/ooh/site";
import type { Store } from "@/store/client";
import { createBrand, createBusiness } from "@/store/catalog";
import { publishVersion } from "@/store/datasets";
import { createTestStore } from "@/store/test-store";

const h = vi.hoisted(() => ({ store: undefined as unknown as Store, cookie: undefined as string | undefined }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: (n: string) => (n === "aci-business" && h.cookie ? { name: n, value: h.cookie } : undefined) }) }));
vi.mock("next/server", async (o) => ({ ...(await o<typeof import("next/server")>()), connection: async () => {} }));
vi.mock("@/store/client", async (o) => ({ ...(await o<typeof import("@/store/client")>()), getStore: async () => h.store }));

const { GET } = await import("./route");
const { resetNamedRateLimiters } = await import("@/server/rate-limit");
const call = (page: string, format: string, query = "", ip = "1.1.1.1") =>
  GET(new Request(`http://x/api/download/${page}/${format}${query}`, { headers: { "x-forwarded-for": ip } }), { params: Promise.resolve({ page, format }) });

const MASTER = "ACI_CB_Media_Billboard_Master_Sheet_02_Nov_Updated_2026.xlsx";
async function seed(store: Store) {
  await createBusiness(store, "Salt");
  await createBrand(store, "salt", "ACI Pure Salt");
  const read = readOohSites(openWorkbook(new Uint8Array(clientFile(MASTER))));
  await publishVersion(store, {
    datasetKey: OOH_SITES_KEY, kind: "ooh-sites", label: read.label, source: "upload", summary: {},
    data: read.data.map((r, i) => siteFromRow(r, `s${i + 1}`)),
  });
}

beforeEach(async () => { h.store = await createTestStore(); h.cookie = undefined; resetNamedRateLimiters(); });

describe("GET /api/download/:page/:format", () => {
  it("404s for an unknown page or format, with a plain message", async () => {
    for (const [p, f] of [["nope", "xlsx"], ["ooh", "docx"], ["OOH", "xlsx"], ["ooh/../x", "csv"], ["__proto__", "csv"], ["ooh", "XLSX"], ["ooh", "PDF"], ["ooh", "PPTX"], ["ooh", "ppt"]]) {
      const res = await call(p, f);
      expect(res.status, `${p}/${f}`).toBe(404);
      expect(await res.text()).toBe("Not found.");
    }
  });
  it("404s with No data yet on an empty store, and for a page with no builder yet", async () => {
    for (const p of ["ooh", "home"]) {
      const res = await call(p, "xlsx");
      expect(res.status).toBe(404);
      expect(await res.text()).toBe("No data yet.");
    }
  });
  it("429s on the 121st call in a minute from one IP, not for another IP", async () => {
    for (let i = 0; i < 120; i++) expect((await call("ooh", "xlsx")).status).toBe(404);
    const res = await call("ooh", "xlsx");
    expect(res.status).toBe(429);
    expect(Number(res.headers.get("retry-after"))).toBeGreaterThan(0);
    expect((await call("ooh", "xlsx", "", "2.2.2.2")).status).toBe(404);
  });

  describe.skipIf(!hasClientFiles)("with his master sheet", () => {
    beforeEach(async () => { await seed(h.store); });
    it("gives an xlsx with the file name pattern and safe headers", async () => {
      const res = await call("ooh", "xlsx");
      expect(res.status).toBe(200);
      expect(res.headers.get("content-type")).toBe("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
      expect(res.headers.get("content-disposition")).toMatch(/filename="MediaMind_OOH-Media-Performance_All_\d{4}-\d{2}-\d{2}\.xlsx"/);
      expect(res.headers.get("cache-control")).toBe("no-store");
      expect(res.headers.get("x-content-type-options")).toBe("nosniff");
      const bytes = Buffer.from(await res.arrayBuffer());
      expect(bytes.subarray(0, 2).toString()).toBe("PK");
    });
    it("gives a csv that starts with the BOM", async () => {
      const res = await call("ooh", "csv");
      expect(res.status).toBe(200);
      expect(res.headers.get("content-type")).toBe("text/csv; charset=utf-8");
      expect(res.headers.get("content-disposition")).toMatch(/\.csv"/);
      const bytes = Buffer.from(await res.arrayBuffer());
      expect([...bytes.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
      expect(bytes.toString("utf8")).toContain("FY 2026-27");
    });
    it("gives a pdf with the PDF headers and the .pdf file name", async () => {
      const res = await call("ooh", "pdf");
      expect(res.status).toBe(200);
      expect(res.headers.get("content-type")).toBe("application/pdf");
      expect(res.headers.get("content-disposition")).toMatch(/attachment; filename="MediaMind_OOH-Media-Performance_All_\d{4}-\d{2}-\d{2}\.pdf"/);
      expect(res.headers.get("cache-control")).toBe("no-store");
      expect(res.headers.get("x-content-type-options")).toBe("nosniff");
      expect(Buffer.from(await res.arrayBuffer()).subarray(0, 5).toString("latin1")).toBe("%PDF-");
    });
    it("gives a pptx with the PowerPoint headers and the .pptx file name", async () => {
      const res = await call("ooh", "pptx");
      expect(res.status).toBe(200);
      expect(res.headers.get("content-type")).toBe("application/vnd.openxmlformats-officedocument.presentationml.presentation");
      expect(res.headers.get("content-disposition")).toMatch(/attachment; filename="MediaMind_OOH-Media-Performance_All_\d{4}-\d{2}-\d{2}\.pptx"/);
      expect(res.headers.get("cache-control")).toBe("no-store");
      expect(res.headers.get("x-content-type-options")).toBe("nosniff");
      expect(Buffer.from(await res.arrayBuffer()).subarray(0, 2).toString("latin1")).toBe("PK");
    });
    it("takes the filters from the query string", async () => {
      const a = await (await call("ooh", "csv", "?fy=2027")).text();
      expect(a).toContain("FY 2027-28");
      expect(a).not.toContain("FY 2026-27");
    });
    it("takes the business from the cookie, and ignores a cookie for no known business", async () => {
      h.cookie = "salt";
      const res = await call("ooh", "csv");
      expect(res.headers.get("content-disposition")).toContain("_Salt_");
      expect(await res.text()).toContain("Business: Salt");
      h.cookie = "no-such-business";
      expect(await (await call("ooh", "csv")).text()).toContain("Business: All");
    });
    it("gives a plain 500 without detail when the build throws", async () => {
      const spy = vi.spyOn(console, "error").mockImplementation(() => {});
      const real = h.store.select;
      h.store.select = (() => { throw new Error("SELECT secret FROM sql"); }) as unknown as typeof real;
      const res = await call("ooh", "xlsx");
      h.store.select = real;
      expect(res.status).toBe(500);
      expect(await res.text()).toBe("Could not build this download.");
      expect(spy).toHaveBeenCalled();
      spy.mockRestore();
    });
  });
});
