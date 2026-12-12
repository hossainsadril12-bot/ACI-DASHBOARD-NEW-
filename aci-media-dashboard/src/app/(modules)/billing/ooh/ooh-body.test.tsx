import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { withoutPhoneMore } from "@/lib/test-support/table-html";
import { CHECK_TIP, OOH_EMPTY, OOH_HEADINGS, OOH_NOTE, OOH_STATUS_CAPTION, OOH_VENDOR_CAPTION } from "@/lib/pages/ooh-bills";
import { UnitValue } from "@/components/data/stat-card";
import { BillingControls } from "../billing-controls";
import { allByTestId, byTestId, cellTags, cells, headings, rows, text } from "../test-html";
import { SALT, oohView } from "../test-view";
import { OohBody } from "./ooh-body";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {} }) }));
vi.mock("next/link", () => ({
  default: ({ href, prefetch, children, ...p }: { href: string; prefetch?: boolean; children?: ReactNode }) =>
    <a href={href} data-prefetch={String(prefetch)} {...p}>{children}</a>,
}));

// The 5.4 components only render oohBills; these check the markup contract.

const render = (v = oohView()) => withoutPhoneMore(renderToStaticMarkup(<OohBody view={v} />));
const amp = (s: string) => s.replace(/&amp;/g, "&");

describe("5.4 FY form", () => {
  it("is labelled by submit date and keeps the search and the status chip", () => {
    const v = oohView({ q: "vision", status: "open" });
    const html = renderToStaticMarkup(
      <BillingControls path="/billing/ooh" fy={v.fy} fyOptions={v.fyOptions} fyLabel="Financial year (by submit date)" keep={[["q", v.q], ["status", "open"]]} />,
    );
    expect(html).toMatch(/<form[^>]*action="\/billing\/ooh"/);
    expect(html).toMatch(/<label[^>]*>\s*Financial year \(by submit date\)\s*<button[^>]*data-slot="select-trigger"/);
    expect(html).toMatch(/<input[^>]*name="fy" value="2026"/);
    expect(html).toContain('<input type="hidden" name="q" value="vision"/>');
    expect(html).toContain('<input type="hidden" name="status" value="open"/>');
  });
});

describe("OohBody (5.4)", () => {
  it("has a Search GET form keeping the FY and the chip", () => {
    const form = render(oohView({ status: "open" })).match(/<form[^>]*role="search"[\s\S]*?<\/form>/)![0];
    expect(form).toMatch(/action="\/billing\/ooh"/);
    expect(form).toMatch(/<label for="ob-q">Search<\/label>/);
    expect(form.match(/<input id="ob-q"[^>]*>/)![0]).toContain('placeholder="Vendor, PO, bill, brand, location"');
    expect(form).toContain('<input type="hidden" name="fy" value="2026"/>');
    expect(form).toContain('<input type="hidden" name="status" value="open"/>');
    expect(form).toMatch(/>Search<\/button>/);
  });

  it("prints the five cards with their test ids", () => {
    const html = render();
    const card = (id: string) => text(byTestId(html, `ob-card-${id}`)!);
    expect(card("bills")).toBe("Bills32 not yet paid");
    expect(card("po")).toBe("PO amount1.80 BDT Mnfor these bills");
    expect(card("bill")).toBe("Bill amount1.30 BDT MnPaid 0.60 BDT Mn");
    expect(card("awaiting")).toBe("Awaiting payment0.70 BDT Mn2 bills · Finance/Audit, Unmarked");
    expect(card("balance")).toBe("PO balance after these bills0.50 BDT MnBill Difference column");
    expect(byTestId(html, "ob-card-awaiting")).toMatch(/bg-amber-500/);
    for (const [id, figure] of [["po", "1.80"], ["bill", "1.30"], ["awaiting", "0.70"], ["balance", "0.50"]]) {
      expect(byTestId(html, `ob-card-${id}`), id).toContain(renderToStaticMarkup(<UnitValue value={figure} unit="BDT Mn" />));
    }
  });

  it("the status chart: one bar per legend status in legend order, its coloured tag, x.xx BDT Mn · n, and sr text", () => {
    const chart = byTestId(render(), "ob-chart-status")!;
    expect(text(chart)).toMatch(/^Bill amount by status/);
    expect(text(chart)).toContain(OOH_STATUS_CAPTION);
    const bars = allByTestId(chart, "ob-status-bar");
    expect(bars.map((b) => text(b.match(/<span class="sr-only">([^<]+)</)![1]))).toEqual([
      "Payment Done: 0.60 BDT Mn, 1 bill", "Cheque in Hand: 0.00 BDT Mn, 0 bills", "Finance/Audit: 0.50 BDT Mn, 1 bill",
      "Bill Error/DOC Problem: 0.00 BDT Mn, 0 bills", "Cheque in Counter: 0.00 BDT Mn, 0 bills",
    ]);
    expect(text(bars[0])).toContain("0.60 BDT Mn · 1");
    expect(bars[0]).toContain('title="1 bill · 600,000 BDT"');
    // Each bar and its dot in the status colour, as an inline hex background; the status name stays plain text.
    const fills = (b: string) => [...b.matchAll(/style="background-color:(#[0-9a-f]{6})/g)].map((m) => m[1]);
    expect(fills(bars[0])).toEqual(["#ffff00", "#ffff00"]);
    expect(fills(bars[2])).toEqual(["#fbd4b4", "#fbd4b4"]);
    expect(fills(bars[1])).toEqual(["#00b0f0", "#00b0f0"]);
    expect(bars[0]).toMatch(/<span>Payment Done<\/span>/);
    expect(bars[0]).toContain("width:100%");
    expect(bars[2]).toMatch(/width:83\.3333\d*%/);
    // His legend colours, kept with the data, win over the fixed ones.
    const his = allByTestId(byTestId(render(oohView({}, null, { "Payment Done": "#aabbcc" })), "ob-chart-status")!, "ob-status-bar");
    expect(fills(his[0])).toEqual(["#aabbcc", "#aabbcc"]);
  });

  it("the vendor chart: largest first, paid dark and awaiting light, with the amounts in the tooltip and sr text", () => {
    const chart = byTestId(render(), "ob-chart-vendor")!;
    expect(text(chart)).toMatch(/^Bill amount by vendor/);
    expect(text(chart)).toContain(OOH_VENDOR_CAPTION);
    const bars = allByTestId(chart, "ob-vendor-bar");
    expect(bars.map((b) => text(b.match(/<span class="sr-only">([^<]+)</)![1]))).toEqual([
      "Visiontec <i>Ltd</i>: 0.70 BDT Mn, paid 0.00 BDT Mn, awaiting payment 0.70 BDT Mn",
      "Ittadi Ad: 0.60 BDT Mn, paid 0.60 BDT Mn, awaiting payment 0.00 BDT Mn",
    ]);
    expect(chart).not.toContain("<i>Ltd");
    expect(bars[0]).toContain('title="Paid 0 BDT · Awaiting payment 700,000 BDT"');
    expect(bars[0]).not.toContain('data-part="paid"');
    expect(bars[0]).toMatch(/data-part="awaiting"[^>]*class="[^"]*bg-amber-200/);
    expect(bars[1]).toMatch(/data-part="paid"[^>]*class="[^"]*bg-amber-600/);
    expect(bars[1]).toMatch(/width:85\.714\d*%/);
    expect(text(byTestId(render(oohView({}, SALT)), "ob-chart-vendor")!)).toContain(OOH_EMPTY);
    // The list is never cut at the foot of the card: no fixed height and no inner scroller.
    expect(chart).not.toMatch(/max-h-|overflow-y-auto/);
  });

  it("the vendor chart past 15 vendors: the 12 largest, then one Other vendors bar adding the rest", () => {
    const many = Array.from({ length: 17 }, (_, i) => ({ name: `Vendor ${i}`, paid: 1, awaiting: 0, total: 1 }));
    const chart = byTestId(render({ ...oohView(), byVendor: many }), "ob-chart-vendor")!;
    const bars = allByTestId(chart, "ob-vendor-bar");
    expect(bars).toHaveLength(13);
    expect(text(bars[11])).toContain("Vendor 11");
    expect(text(bars[12])).toContain("Other vendors (5)");
    expect(bars[12]).toContain("Other vendors (5): 5.00 BDT Mn, paid 5.00 BDT Mn, awaiting payment 0.00 BDT Mn");
    expect(chart).not.toContain("Vendor 12");
  });

  it("the statement: title, caption, the status chips as links keeping the FY and search, the chosen one marked", () => {
    const st = byTestId(render(oohView({ q: "a" })), "ob-table")!;
    expect(text(st)).toMatch(/^OOH \/ billboard billing statementSame columns as the sheet · newest first · 3 of 3 bills/);
    const nav = st.match(/<nav aria-label="Status"[\s\S]*?<\/nav>/)![0];
    const links = [...nav.matchAll(/<a href="([^"]+)"([^>]*)>([^<]+)</g)].map((m) => [amp(m[1]), text(m[3]), /aria-current/.test(m[2])]);
    expect(links).toEqual([
      ["/billing/ooh?fy=2026&q=a", "All", true],
      ["/billing/ooh?fy=2026&q=a&status=open", "Not yet paid", false],
      ["/billing/ooh?fy=2026&q=a&status=Payment%20Done", "Payment Done (1)", false],
      ["/billing/ooh?fy=2026&q=a&status=Cheque%20in%20Hand", "Cheque in Hand (0)", false],
      ["/billing/ooh?fy=2026&q=a&status=Finance%2FAudit", "Finance/Audit (1)", false],
      ["/billing/ooh?fy=2026&q=a&status=Bill%20Error%2FDOC%20Problem", "Bill Error/DOC Problem (0)", false],
      ["/billing/ooh?fy=2026&q=a&status=Cheque%20in%20Counter", "Cheque in Counter (0)", false],
    ]);
    for (const a of nav.match(/<a [^>]*>/g)!) expect(a).toMatch(/\bh-10\b/);
    expect(render(oohView({ status: "open" }))).toMatch(/<a href="\/billing\/ooh\?fy=2026&amp;status=open"[^>]*aria-current="page"/);
  });

  it("prints the 18 columns, newest first, whole BDT, dates as 1 Jan 2025, the dash for a zero difference and his text as text", () => {
    const st = byTestId(render(), "ob-table")!;
    expect(headings(st)).toEqual(OOH_HEADINGS);
    expect(st).toMatch(/max-h-\[640px\] overflow-auto/);
    expect(st).toMatch(/<th[^>]*class="[^"]*sticky top-0/);
    const lines = rows(st, "ob-row");
    expect(lines.map((r) => r[0])).toEqual(["3", "2", "1"]);
    expect(lines[0]).toEqual([
      "3", "Visiontec <i>Ltd</i>", "PO-1", "B-1", "300,000", "200,000", "100,000", "1 Apr 2026", "31 Mar 2026check", "AI", "Mustard Oil", "5 Sep 2026", "2 Oct 2026",
      "", "", "Dhaka", "", "Unmarked",
    ]);
    expect(lines[1][6]).toBe("–");
    expect(lines[2][16]).toBe("First Payment 50%");
    expect(st).not.toContain("<i>Ltd");
    const tags = cellTags(allByTestId(st, "ob-row")[0]);
    for (const i of [0, 4, 5, 6]) expect(tags[i], String(i)).toMatch(/text-right/);
    expect(allByTestId(st, "ob-row")[0]).toMatch(/<td[^>]*class="[^"]*font-semibold[^"]*"[^>]*>Visiontec/);
  });

  it("marks End before Start with the amber check tag, shows unreadable dates grey, and tints the bills not yet paid", () => {
    const [r3, r2, r1] = allByTestId(byTestId(render(), "ob-table")!, "ob-row");
    expect(r3).toMatch(new RegExp(`<span title="${CHECK_TIP}" class="[^"]*amber[^"]*">check</span>`));
    expect(r2).not.toContain(">check<");
    // Grey that passes contrast, and a screen reader hears that the date is his text as written.
    expect(r2).toMatch(/<span class="text-muted-foreground">Aug&#x27;25<span class="sr-only"> \(as written\)<\/span><\/span>/);
    expect(r3).toMatch(/^<tr[^>]*class="[^"]*bg-amber-50/);
    expect(r2).toMatch(/^<tr[^>]*class="[^"]*bg-amber-50/);
    expect(r1).not.toMatch(/^<tr[^>]*class="[^"]*bg-amber-50/);
    // Dark mode: the tint and the check tag become dark amber, with light amber text that keeps AA.
    expect(r3).toMatch(/^<tr[^>]*class="[^"]*dark:bg-amber-950\/40/);
    expect(r3).toMatch(new RegExp(`<span title="${CHECK_TIP}" class="[^"]*dark:bg-amber-950/60[^"]*dark:text-amber-200[^"]*">check</span>`));
    // All years: his Bill and Cheque cells, and his text for a Submit date he could not read.
    const all = allByTestId(byTestId(render(oohView({ fy: "all" })), "ob-table")!, "ob-row");
    const r4 = all.find((r) => cells(r)[0] === "4")!;
    expect(r4).toMatch(/<span class="text-muted-foreground">5th Oct<span class="sr-only"> \(as written\)<\/span><\/span>/);
    expect(text(r4)).toContain("Full payment 100%");
    expect(text(r4)).toContain("1234");
  });

  it("status tags: a dot in the status colour (an outlined white one for Unmarked) beside the status in normal text", () => {
    const lines = allByTestId(byTestId(render(oohView({ fy: "all" })), "ob-table")!, "ob-row");
    const tag = (sl: string) => lines.find((r) => cells(r)[0] === sl)!.match(/<span data-testid="ob-status"[\s\S]*?<\/span><\/span>/)![0];
    const dot = (sl: string) => tag(sl).match(/<span class="([^"]*)" style="background-color:(#[0-9a-f]{6})" aria-hidden="true"><\/span>/)!;
    expect(dot("1")[2]).toBe("#ffff00");
    expect(dot("2")[2]).toBe("#fbd4b4");
    expect(dot("3")[2]).toBe("#ffffff");
    expect(dot("4")[2]).toBe("#00b0f0");
    for (const sl of ["1", "2", "3", "4"]) expect(dot(sl)[1], sl).toMatch(/\bring-1\b/); // an outline, so white and yellow show on white
    expect(tag("1")).toMatch(/<span>Payment Done<\/span>/);
    expect(tag("1")).not.toMatch(/<span[^>]*style="[^"]*"[^>]*>Payment Done/); // the text is never on the colour
  });

  it("prints a Total row over every matching bill", () => {
    const total = byTestId(byTestId(render(), "ob-table")!, "ob-total-row")!;
    expect(rows(`<x>${total}</x>`, "ob-total-row")[0]).toEqual(["Total (3 bills)", "1,800,000", "1,300,000", "500,000", ""]);
    expect(total).toMatch(/colSpan="4"|colspan="4"/);
    // The one total band of every page, in both themes.
    for (const td of cellTags(total)) expect(td).toMatch(/class="[^"]*\bsticky bottom-0\b[^"]*\bbg-muted-strong\b/);
    for (const td of cellTags(total)) expect(td).not.toMatch(/bg-gray-200|slate-700/);
  });

  it("no paging button for 60 bills or fewer; above that it switches between all and the first 60", () => {
    expect(render()).not.toContain("Show all");
    const many = { ...oohView({ status: "open" }), matched: 70, shown: 60 };
    const more = render(many).match(/<a href="([^"]+)"[^>]*>(Show all 70 bills)<\/a>/)!;
    expect(amp(more[1])).toBe("/billing/ooh?fy=2026&status=open&all=1");
    expect(more[0]).toMatch(/\bmin-h-10\b/);
    expect(amp(render({ ...many, all: true }).match(/<a href="([^"]+)"[^>]*>Show first 60<\/a>/)![1])).toBe("/billing/ooh?fy=2026&status=open");
  });

  it("prints the footnote; a search with no match empties the statement only", () => {
    expect(text(render())).toContain(OOH_NOTE);
    const html = render(oohView({ q: "zzz" }));
    expect(text(byTestId(html, "ob-table")!)).toContain(OOH_EMPTY);
    expect(byTestId(html, "ob-row")).toBeNull();
    expect(byTestId(html, "ob-total-row")).toBeNull();
    expect(text(byTestId(html, "ob-card-bills")!)).toBe("Bills32 not yet paid");
  });
});
