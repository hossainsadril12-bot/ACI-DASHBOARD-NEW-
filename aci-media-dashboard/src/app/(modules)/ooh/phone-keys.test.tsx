import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { OohSite } from "@/lib/ooh/site";
import { parsePaste } from "@/lib/ooh/edits";
import { oohView, type OohInput } from "@/lib/pages/ooh";
import { phoneKeysAt, phoneKeysIn } from "@/lib/test-support/phone-keys";
import { OohAdminProvider } from "./admin/admin-context";
import { PasteExample, PastePreview } from "./admin/paste-dialog";
import { OohBody } from "./ooh-body";

vi.mock("@/components/ui/table", async (orig) => (await import("@/lib/test-support/phone-keys")).phoneKeysModule(await orig()));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("./actions", () => ({ saveOohSiteAction: vi.fn() }));
vi.mock("next/link", () => ({
  default: ({ href, prefetch, children, ...p }: { href: string; prefetch?: boolean; children?: ReactNode }) =>
    <a href={href} data-prefetch={String(prefetch)} {...p}>{children}</a>,
}));

// Phone cards (under 640 px): the columns each 2.3 table shows on the card face, by column index (0 is the title).

const site = (o: Partial<OohSite> & { id: string }): OohSite => ({
  sl: null, location: o.id, city: "", brand: "", size: "", start: "", end: "", cost: null, vendor: "", lat: null, lng: null, photos: [], ...o,
});
const catalog: OohInput["catalog"] = { businesses: [], brandOf: () => null, businessOf: () => null };
const SITES = [
  site({ id: "a", sl: 1, location: "Trishal", brand: "ACI Pure Salt", start: "2026-05-04", end: "2027-05-03", cost: 326094, lat: 24.5826, lng: 90.3948 }),
  site({ id: "c", location: "No pin", brand: "Mystery", cost: 5000 }),
];
const html = renderToStaticMarkup(
  <OohAdminProvider data={null}>
    <OohBody view={oohView({ sites: SITES, catalog, business: null, fy: null, params: { fy: null, metric: "sites" }, today: "2026-12-02" })} />
  </OohAdminProvider>,
);

describe("2.3 phone keys", () => {
  it("all sites: location, brand, status, period and the FY cost", () => {
    expect(phoneKeysAt(html, "ooh-sites-table")).toBe("2,4,8,9,12");
  });
  it("all sites: the map pin's View, pin and Move pin wrap in a half-width card field", () => {
    const pin = html.match(/<span class="([^"]*)"><button[^>]*aria-label="View Trishal on the map"/)![1].split(" ");
    expect(pin).toEqual(expect.arrayContaining(["flex", "max-sm:flex-wrap"]));
  });
  it("cost by business: the FY cost and share", () => {
    expect(phoneKeysAt(html, "ooh-cost-business")).toBe("1,2");
  });
  it("by division: on the shared Table, every field (six short ones, so no Show all inside a row that selects)", () => {
    expect(phoneKeysAt(html, "ooh-division-table")).toBe("all");
    expect(html).toMatch(/<table[^>]*data-testid="ooh-division-table"[^>]*>/);
    // The region that scrolls it is the Table's own scroll box.
    expect(html).toMatch(/<div[^>]*data-slot="table-container"[^>]*role="region"[^>]*aria-label="Billboard sites by division"[^>]*>\s*<table[^>]*data-testid="ooh-division-table"/);
  });
});

describe("paste from Excel phone keys", () => {
  it("the preview and the example show every column, and their rows are shared TableRows", () => {
    const preview = renderToStaticMarkup(<PastePreview result={parsePaste("1\tGulshan 1\tACI Pure Salt\t20x10 ft\t2026-12-01\t2026-12-31\t31,000")} />);
    const example = renderToStaticMarkup(<PasteExample />);
    for (const h of [preview, example]) {
      expect(phoneKeysIn(h)).toEqual(["all"]);
      const rows = [...h.matchAll(/<tr\b[^>]*>/g)].map((m) => m[0]);
      expect(rows, "a header row and one body row").toHaveLength(2);
      for (const r of rows) expect(r).toContain('data-slot="table-row"');
    }
  });
});
