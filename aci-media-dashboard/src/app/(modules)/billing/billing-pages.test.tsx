import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { withoutPhoneMore } from "@/lib/test-support/table-html";
import { BILLING_NOTE, NO_UNBILLED, TABLE_EMPTY, VENDOR_EMPTY } from "@/lib/pages/billing";
import { UnitValue } from "@/components/data/stat-card";
import { BillingControls } from "./billing-controls";
import { OverviewBody } from "./overview/overview-body";
import { VendorBody } from "./vendors/vendor-body";
import { SALT, overviewView, vendorView } from "./test-view";
import { hiddenValue, renderSpied } from "@/lib/test-support/form-select-spy";
import { allByTestId, byTestId, cellTags, cells, headings, rows, text } from "./test-html";

vi.mock("@/components/ui/form-select", async () => (await import("@/lib/test-support/form-select-spy")).spyModule());
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {} }) }));
vi.mock("next/link", () => ({
  default: ({ href, prefetch, children, ...p }: { href: string; prefetch?: boolean; children?: ReactNode }) =>
    <a href={href} data-prefetch={String(prefetch)} {...p}>{children}</a>,
}));

// The 5.1 and 5.2 components only render billingOverview and vendorStatement; these check the markup contract.


describe("BillingControls", () => {
  const draw = (el: () => ReactNode) => renderSpied(() => renderToStaticMarkup(<>{el()}</>));
  const opts = (r: ReturnType<typeof draw>, name: string) =>
    r.options(name).map(([v, l]) => [v, hiddenValue(r.html, name) === v, String(l)]);
  it("5.1: one GET form to /billing/overview with a 40px Financial year select and a Show button", () => {
    const v = overviewView();
    const r = draw(() => <BillingControls path="/billing/overview" fy={v.fy} fyOptions={v.fyOptions} />);
    const html = r.html;
    expect(html).toMatch(/<form[^>]*action="\/billing\/overview"/);
    expect(html).not.toMatch(/method="post"/i);
    expect(html).not.toContain("<select");
    expect(opts(r, "fy")).toEqual([["all", false, "All years"], ["2026", true, "FY 2026-27"], ["2025", false, "FY 2025-26"]]);
    expect(html).toMatch(/<label[^>]*>\s*Financial year\s*<button[^>]*data-slot="select-trigger"[^>]*class="[^"]*\bh-10\b/);
    expect(html).not.toContain('name="vendor"');
    expect(html).toMatch(/<button type="submit" class="[^"]*\bh-10\b[^"]*">Show<\/button>/);
  });
  it("5.2: adds a Vendor select, largest PO value first, the chosen vendor selected; names stay text", () => {
    const v = vendorView({ fy: "all", vendor: "Alpha Media" });
    const r = draw(() => <BillingControls path="/billing/vendors" fy={v.fy} fyOptions={v.fyOptions} vendors={v.vendors.map((x) => x.name)} vendor={v.vendor} />);
    expect(r.html).toMatch(/<form[^>]*action="\/billing\/vendors"/);
    expect(opts(r, "fy")[0]).toEqual(["all", true, "All years"]);
    expect(opts(r, "vendor")).toEqual([["Beta Ads", false, "Beta Ads"], ["Alpha Media", true, "Alpha Media"], ["Gamma <b>Ads</b>", false, "Gamma <b>Ads</b>"]]);
    expect(r.html).not.toContain("<b>");
    expect(r.html).toMatch(/<label[^>]*>\s*Vendor\s*<button[^>]*data-slot="select-trigger"[^>]*class="[^"]*\bh-10\b/);
  });
});

describe("OverviewBody (5.1)", () => {
  const render = (v = overviewView()) => withoutPhoneMore(renderToStaticMarkup(<OverviewBody view={v} />));

  it("prints the four cards with their test ids", () => {
    const html = render();
    const card = (id: string) => text(byTestId(html, `bo-card-${id}`)!);
    expect(card("po")).toBe("PO value6.50 BDT Mn4 POs · 4 invoices");
    expect(card("billed")).toBe("Billed3.50 BDT Mn54% of PO value");
    expect(card("unbilled")).toBe("Unbilled balance2.50 BDT Mn2 lines still open");
    expect(card("asf")).toBe("ASF + VAT on bills0.40 BDT MnASF 0.10 · VAT 0.30");
    // billed is the accent colour, unbilled amber
    expect(byTestId(html, "bo-card-billed")).toMatch(/bg-primary/);
    expect(byTestId(html, "bo-card-unbilled")).toMatch(/bg-amber-500/);
  });

  it("sets each card's number and BDT Mn apart with the shared card value, as Home and 2.4 do", () => {
    const html = render();
    for (const id of ["po", "billed", "unbilled", "asf"]) {
      const card = byTestId(html, `bo-card-${id}`)!;
      const figure = text(card).match(/([\d,.]+) BDT Mn/)![1];
      expect(card, id).toContain(renderToStaticMarkup(<UnitValue value={figure} unit="BDT Mn" />));
    }
  });

  it("stacks By media and By business full width, side by side only from 2xl, so Billed % is never cut at 1280", () => {
    const html = render();
    const grid = html.match(/<div class="([^"]*)"><div[^>]*data-testid="bo-table-media"/)![1].split(" ");
    expect(grid).toContain("2xl:grid-cols-2");
    expect(grid.filter((c) => /^(sm|md|lg|xl):grid-cols-/.test(c))).toEqual([]);
  });

  it("draws the FY chart: one column per month, billed below unbilled, his sum above, the PO value in the tooltip and sr text", () => {
    const chart = byTestId(render(), "bo-chart-fy")!;
    expect(text(chart)).toContain("Billed vs unbilled by month · FY 2026-27");
    expect(text(chart)).toContain("BDT Mn · billed and unbilled");
    const cols = allByTestId(chart, "bo-column");
    expect(cols).toHaveLength(4); // Jul'26 to Oct'26, the last month with lines
    const sep = cols[2];
    expect(sep).toContain("title=\"Sep&#x27;26 · Billed 1.00 · Unbilled 2.00 · Total 3.00 BDT Mn · PO value 3.50 BDT Mn\"");
    expect(text(byTestId(sep, "bo-column-total")!)).toBe("3.00");
    expect(sep).toMatch(/<span class="sr-only">Sep&#x27;26 · Billed 1.00 · Unbilled 2.00 · Total 3.00 BDT Mn · PO value 3.50 BDT Mn<\/span>/);
    // Billed is drawn first (bottom of a flex-col-reverse stack), Unbilled on top.
    expect(sep.indexOf('data-part="billed"')).toBeLessThan(sep.indexOf('data-part="unbilled"'));
    expect(sep).toMatch(/data-part="billed"[^>]*class="[^"]*bg-primary|class="[^"]*bg-primary[^"]*"[^>]*data-part="billed"/);
    expect(sep).toMatch(/bg-amber-500/);
    // Sep is the tallest column (3.00), Aug 2.00 is two thirds of it.
    expect(sep).toContain("height:100%");
    expect(cols[1]).toMatch(/height:66\.6666\d*%/);
    // A month whose lines add to nothing has no total above it, and no bars.
    expect(byTestId(cols[3], "bo-column-total")).toBeNull();
    expect(cols[3]).not.toContain("data-part");
    expect(text(chart)).toMatch(/Billed.*Unbilled/); // the legend
  });

  it("an earlier month without lines is drawn empty and says No lines in its tooltip and sr text; no month after the last line", () => {
    const cols = allByTestId(byTestId(render(overviewView({ fy: 2025 })), "bo-chart-fy")!, "bo-column");
    expect(cols.map((c) => c.match(/title="([^"]+)"/)![1])).toEqual([
      "Jul&#x27;25 · No lines", "Aug&#x27;25 · No lines", "Sep&#x27;25 · No lines", "Oct&#x27;25 · No lines", "Nov&#x27;25 · No lines",
      "Dec&#x27;25 · Billed 0.80 · Unbilled 0.00 · Total 0.80 BDT Mn · PO value 0.80 BDT Mn",
    ]);
    expect(cols[0]).toContain('<span class="sr-only">Jul&#x27;25 · No lines</span>');
    expect(cols[0]).not.toContain("data-part");
  });

  it("a negative Unbilled month never draws the billed part past its column", () => {
    const v = overviewView();
    const sep = v.chart.columns[2];
    v.chart.columns[2] = { ...sep, billed: 1, unbilled: -0.5, total: 0.5 };
    const col = allByTestId(byTestId(render(v), "bo-chart-fy")!, "bo-column")[2];
    const billed = col.match(/<div data-part="billed"[^>]*>/)![0];
    expect(billed).toContain("height:100%");
    expect(col).not.toContain('data-part="unbilled"');
    // Positive control: a normal month splits its column between the two parts.
    const aug = allByTestId(byTestId(render(), "bo-chart-fy")!, "bo-column")[1];
    expect(aug.match(/<div data-part="billed"[^>]*>/)![0]).toMatch(/height:75%/);
  });

  it("with no lines for the filters the chart says so instead of drawing empty columns", () => {
    const chart = byTestId(render(overviewView({}, SALT)), "bo-chart-fy")!;
    expect(text(chart)).toContain(TABLE_EMPTY);
    expect(byTestId(chart, "bo-column")).toBeNull();
    expect(text(byTestId(render(), "bo-chart-fy")!)).not.toContain(TABLE_EMPTY);
  });

  it("on a phone the month chart opens on the newest months: the scroller runs right to left, its columns left to right", () => {
    const chart = byTestId(render(), "bo-chart-fy")!;
    expect(chart).toMatch(/<div tabindex="0" role="region"[^>]*class="[^"]*overflow-x-auto[^"]*\[direction:rtl\]/);
    expect(chart).toMatch(/<div class="[^"]*min-w-max[^"]*\[direction:ltr\]/);
  });

  it("All years: one column per FY, oldest first", () => {
    const chart = byTestId(render(overviewView({ fy: "all" })), "bo-chart-fy")!;
    expect(text(chart)).toContain("Billed vs unbilled by financial year");
    expect(allByTestId(chart, "bo-column").map((c) => c.match(/title="([^·"]+) ·/)![1])).toEqual(["FY 2025-26", "FY 2026-27"]);
  });

  it("lists unbilled by media, largest first, in amber, with the billed amount in the tooltip", () => {
    const chart = byTestId(render(), "bo-chart-media")!;
    expect(text(chart)).toContain("Unbilled balance by media");
    expect(text(chart)).toContain("BDT Mn · what vendors still have to bill");
    const bars = allByTestId(chart, "bo-media-bar");
    expect(bars.map((b) => text(b.match(/<span class="sr-only">([^<]+)</)![1]))).toEqual(["Print: 2.00 BDT Mn unbilled, billed 1.00 BDT Mn", "TV: 0.50 BDT Mn unbilled, billed 1.50 BDT Mn"]);
    expect(bars[0]).toContain('title="Billed 1.00 BDT Mn"');
    expect(bars[0]).toMatch(/bg-amber-500/);
    expect(chart).not.toContain(NO_UNBILLED);
    expect(text(byTestId(render(overviewView({ fy: 2025 })), "bo-chart-media")!)).toContain(NO_UNBILLED);
  });

  it("tables By media and By business: BDT Mn, his columns, a small bar and a whole Billed %, the dash with no base", () => {
    const html = render();
    const media = byTestId(html, "bo-table-media")!;
    expect(text(media)).toMatch(/^By mediaBDT Mn/);
    expect(headings(media)).toEqual(["Media", "PO value", "Billed", "Unbilled", "Billed %"]);
    expect(rows(media, "bo-row")).toEqual([
      ["Print", "3.50", "1.00", "2.00", "29%"], ["TV", "2.00", "1.50", "0.50", "75%"], ["Digital", "1.00", "1.00", "0.00", "100%"],
    ]);
    const biz = byTestId(html, "bo-table-business")!;
    expect(text(biz)).toMatch(/^By businessBDT Mn/);
    expect(headings(biz)[0]).toBe("Business");
    expect(rows(biz, "bo-row")).toEqual([
      ["Foods", "3.50", "1.00", "2.00", "29%"], ["Toiletries", "2.00", "1.50", "0.50", "75%"], ["Hygiene", "1.00", "1.00", "0.00", "100%"], ["Rice", "0.00", "0.00", "0.00", "–"],
    ]);
    expect(allByTestId(biz, "bo-row")[1]).toContain("width:75%");
    // scrolls inside its card with the header kept on top
    for (const t of [media, biz]) {
      expect(t).toMatch(/max-h-\[640px\] overflow-auto/);
      expect(t).toMatch(/<th[^>]*class="[^"]*sticky top-0/);
    }
    expect(text(html)).toContain(BILLING_NOTE);
  });

  it("with nothing in the filters: zero cards and the tables say so", () => {
    const html = render(overviewView({}, SALT));
    expect(text(byTestId(html, "bo-card-po")!)).toBe("PO value0.00 BDT Mn0 POs · 0 invoices");
    expect(text(byTestId(html, "bo-table-media")!)).toContain(TABLE_EMPTY);
    expect(text(byTestId(html, "bo-table-business")!)).toContain(TABLE_EMPTY);
    expect(byTestId(html, "bo-row")).toBeNull();
  });
});

describe("VendorBody (5.2)", () => {
  const render = (v = vendorView()) => withoutPhoneMore(renderToStaticMarkup(<VendorBody view={v} />));

  it("prints the four cards for the largest vendor by default", () => {
    const html = render();
    const card = (id: string) => text(byTestId(html, `vs-card-${id}`)!);
    expect(card("po")).toBe("PO value3.50 BDT Mn1 PO / invoice line");
    expect(card("billed")).toBe("Billed1.00 BDT Mn29% of PO value");
    expect(card("unbilled")).toBe("Unbilled balance2.00 BDT Mn1 line open");
    expect(card("share")).toBe("Share of all POs54%rank 1 of 3 vendors");
    for (const [id, figure] of [["po", "3.50"], ["billed", "1.00"], ["unbilled", "2.00"]]) {
      expect(byTestId(html, `vs-card-${id}`), id).toContain(renderToStaticMarkup(<UnitValue value={figure} unit="BDT Mn" />));
    }
  });

  it("prints the statement: title, caption, his 12 columns in whole BDT, the dash for zero, and a Total row", () => {
    const st = byTestId(render(vendorView({ vendor: "Alpha Media" })), "vs-statement")!;
    expect(text(st)).toMatch(/^Alpha Media · statement · FY 2026-27One line per PO and invoice · running unbilled balance on the right/);
    expect(headings(st)).toEqual(["Month", "PO no.", "Invoice", "Business", "Brand(s)", "Media", "PO amount", "Billed", "Unbilled", "ASF", "VAT", "Running unbilled"]);
    expect(rows(st, "vs-line")).toEqual([
      ["Jul'26", "P2", "I2", "Hygiene", "Freedom", "Digital", "1,000,000", "1,000,000", "–", "–", "–", "0"],
      ["Aug'26", "P1", "I1", "Toiletries", "Savlon Soap", "TVC", "2,000,000", "1,500,000", "500,000", "100,000", "200,000", "500,000"],
    ]);
    const total = byTestId(st, "vs-total-row")!;
    expect(cells(total)).toEqual(["Total", "3,000,000", "2,500,000", "500,000", "100,000", "200,000", ""]);
    expect(total).toMatch(/colSpan="6"|colspan="6"/);
    // The Total row stays in sight at the foot of the scroller, on a solid background, like the sticky header.
    for (const td of cellTags(total)) expect(td).toMatch(/class="[^"]*\bsticky bottom-0\b[^"]*\bbg-muted-strong\b/);
    for (const td of cellTags(total)) expect(td).not.toMatch(/bg-gray-200|slate-700/);
    expect(st).toMatch(/max-h-\[640px\] overflow-auto/);
    // Relative, so the cells' sr-only text is placed and clipped inside the scroller, not past the page's right edge.
    expect(st).toMatch(/role="region"[^>]*class="[^"]*\brelative\b[^"]*\boverflow-auto\b/);
    expect(st).toMatch(/<th[^>]*class="[^"]*sticky top-0/);
  });

  it("lists all vendors, each row linking to its statement with the FY kept; the open one is marked", () => {
    const html = render(vendorView({ fy: 2026, vendor: "Alpha Media" }));
    const list = byTestId(html, "vs-vendors")!;
    expect(text(list)).toMatch(/^All vendorsClick a vendor to open its statement · BDT Mn/);
    expect(headings(list)).toEqual(["Vendor", "Lines", "PO value", "Billed", "Unbilled", "Billed %"]);
    expect(rows(list, "vs-vendor-row")).toEqual([
      ["Beta Ads", "1", "3.50", "1.00", "2.00", "29%"], ["Alpha Media", "2", "3.00", "2.50", "0.50", "83%"], ["Gamma <b>Ads</b>", "1", "0.00", "0.00", "0.00", "–"],
    ]);
    const links = [...list.matchAll(/<a href="([^"]+)"[^>]*>/g)].map((m) => m[0]);
    expect(links.map((a) => a.match(/href="([^"]+)"/)![1].replace(/&amp;/g, "&"))).toEqual([
      "/billing/vendors?fy=2026&vendor=Beta%20Ads", "/billing/vendors?fy=2026&vendor=Alpha%20Media", "/billing/vendors?fy=2026&vendor=Gamma%20%3Cb%3EAds%3C%2Fb%3E",
    ]);
    for (const a of links) expect(a).toMatch(/\bmin-h-10\b/);
    expect(links[1]).toContain('aria-current="true"');
    expect(links[0]).not.toContain("aria-current");
    expect(list).not.toContain("<b>Ads");
  });

  it("with nothing in the filters: the empty line instead of the cards and statement, and All vendors still drawn", () => {
    const html = render(vendorView({}, SALT));
    expect(text(html)).toContain(VENDOR_EMPTY);
    expect(byTestId(html, "vs-card-po")).toBeNull();
    expect(byTestId(html, "vs-statement")).toBeNull();
    expect(text(byTestId(html, "vs-vendors")!)).toContain(TABLE_EMPTY);
  });
});
