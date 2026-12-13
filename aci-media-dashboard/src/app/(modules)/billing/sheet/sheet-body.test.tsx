import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { withoutPhoneMore } from "@/lib/test-support/table-html";
import { readBilling } from "@/lib/ingest/readers/billing";
import { clientFile, hasClientFiles } from "@/lib/ingest/test-workbooks";
import { openWorkbook } from "@/lib/ingest/workbook";
import { SHEET_NOTE, SHEET_NUMBER_COLUMNS, TABLE_EMPTY, billingSheet } from "@/lib/pages/billing";
import { SHEET_HIDE_RULES, labelClass } from "@/lib/pages/billing-sheet-columns";
import { BillingControls } from "../billing-controls";
import { allByTestId, byTestId, cellTags, headings, rows, text } from "../test-html";
import { SALT, SHEET_HEADINGS, sheetView } from "../test-view";
import { SheetBody } from "./sheet-body";

// The phone query as the lines' Show all cells read it: off (the server's answer) unless a test turns it on.
const phone = vi.hoisted(() => ({ on: false }));
vi.mock("@/components/ui/use-phone", () => ({ usePhone: () => phone.on }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {} }) }));
vi.mock("next/link", () => ({
  default: ({ href, prefetch, children, ...p }: { href: string; prefetch?: boolean; children?: ReactNode }) =>
    <a href={href} data-prefetch={String(prefetch)} {...p}>{children}</a>,
}));

// The 5.3 components only render billingSheet; these check the markup contract.

/** The markup that ships, phone Show all cells and all: what the size guards measure. */
const raw = (v = sheetView()) => renderToStaticMarkup(<SheetBody view={v} />);
/** The desktop table's markup (no phone Show all cells), for the tests that count and read cells. */
const render = (v = sheetView()) => withoutPhoneMore(raw(v));
const amp = (s: string) => s.replace(/&gt;/g, ">").replace(/&amp;/g, "&");

describe("5.3 FY form", () => {
  it("is a GET form to /billing/sheet that keeps the search and the Unbilled only switch", () => {
    const v = sheetView({ q: "alpha", unbilled: true });
    const html = renderToStaticMarkup(<BillingControls path="/billing/sheet" fy={v.fy} fyOptions={v.fyOptions} keep={[["q", v.q], ["unbilled", "1"]]} />);
    expect(html).toMatch(/<form[^>]*action="\/billing\/sheet"/);
    expect(html).toContain('<input type="hidden" name="q" value="alpha"/>');
    expect(html).toContain('<input type="hidden" name="unbilled" value="1"/>');
    expect(html).toMatch(/<label[^>]*>\s*Financial year\s*<button[^>]*data-slot="select-trigger"/);
    expect(html).toMatch(/<input[^>]*name="fy" value="2026"/);
    expect(html).toMatch(/<button type="submit"[^>]*>Show<\/button>/);
  });
});

describe("SheetBody (5.3)", () => {
  it("has a Search GET form with its label, placeholder and a Search button, keeping the FY and the switch", () => {
    const form = render(sheetView({ unbilled: true })).match(/<form[^>]*role="search"[\s\S]*?<\/form>/)![0];
    expect(form).toMatch(/action="\/billing\/sheet"/);
    expect(form).not.toMatch(/method="post"/i);
    expect(form).toMatch(/<label for="bs-q">Search<\/label>/);
    const box = form.match(/<input id="bs-q"[^>]*>/)![0];
    expect(box).toContain('name="q"');
    expect(box).toContain('placeholder="Vendor, brand, media, PO, invoice"');
    expect(box).toMatch(/class="[^"]*\bh-10\b/);
    expect(form).toContain('<input type="hidden" name="fy" value="2026"/>');
    expect(form).toContain('<input type="hidden" name="unbilled" value="1"/>');
    expect(form).toMatch(/<button type="submit" class="[^"]*\bh-10\b[^"]*">Search<\/button>/);
    // The search text goes back into the box as text.
    expect(render(sheetView({ q: '"><b>x' }))).toContain('value="&quot;&gt;&lt;b&gt;x"');
  });

  it("All lines | Unbilled only are links that keep the FY and the search; the chosen one is marked", () => {
    const html = render(sheetView({ q: "alpha", unbilled: true }));
    const nav = html.match(/<nav aria-label="Lines shown"[\s\S]*?<\/nav>/)![0];
    const links = [...nav.matchAll(/<a href="([^"]+)"([^>]*)>([^<]+)</g)].map((m) => [amp(m[1]), m[3], /aria-current/.test(m[2])]);
    expect(links).toEqual([
      ["/billing/sheet?fy=2026&q=alpha", "All lines", false],
      ["/billing/sheet?fy=2026&q=alpha&unbilled=1", "Unbilled only", true],
    ]);
    // The shared segmented control: a 40px group (44px items on a phone).
    expect(nav).toMatch(/<nav aria-label="Lines shown" class="[^"]*\bh-10\b/);
  });

  it("has the Columns menu button in the shared look, with how many columns show", () => {
    const btn = byTestId(render(), "bs-columns")!;
    expect(text(btn)).toBe("Columns22 of 22");
    expect(btn).toMatch(/\bh-10\b/);
  });

  it("prints the card: title, caption, his 22 headings in his order, scrolling inside the card with a sticky header", () => {
    const card = byTestId(render(), "bs-table")!;
    expect(text(card)).toMatch(/^Billing linesSame order as the sheet · 3 of 3 lines shown/);
    expect(headings(card)).toEqual(SHEET_HEADINGS);
    expect(card).toMatch(/max-h-\[640px\] overflow-auto/);
    expect(card).toMatch(/<th[^>]*class="[^"]*sticky top-0/);
  });

  it("prints each line as the builder gives it: numbers right-aligned, Bill qty as a percent, Remarks and Location wrapping", () => {
    const card = byTestId(render(), "bs-table")!;
    const lines = rows(card, "bs-row");
    expect(lines.map((r) => r[0])).toEqual(["1", "2", "3"]);
    expect(lines[0]).toEqual([
      "1", "Alpha Media", "Toiletries", "Savlon Soap", "Aug'26", "TVC", "2601000001", "1,000.5", "1,150.25", "I1", "1,000", "", "", "", "", "", "150.25", "", "100.0%", "",
      "Provision pending", "Dhaka",
    ]);
    expect(lines[2][1]).toBe("Gamma <b>Ads</b>"); // his text stays text
    expect(card).not.toContain("<b>Ads");
    // Each line cell is a bare <td>, with at most one short class: the number columns' alignment or the wrap marker.
    const tags = cellTags(allByTestId(card, "bs-row")[0]);
    tags.forEach((t, i) => {
      const want = SHEET_NUMBER_COLUMNS.includes(i) || i === 18 ? '<td class="text-right">' : i === 20 || i === 21 ? '<td class="bs-wrap">' : "<td>";
      expect(t, String(i)).toBe(want);
    });
    // The shared look sits once on the body: padding, the line under each row, no wrapping except the wrap columns.
    const body = amp(card.match(/<tbody[^>]*class="([^"]*)"/)![1]).split(" ");
    for (const c of ["[&>tr>td]:px-3", "[&>tr>td]:py-2", "[&>tr>td]:whitespace-nowrap", "[&>tr>td]:tabular-nums", "[&>tr:not(:last-child)>td]:border-b",
      "[&_td.bs-wrap]:min-w-40", "[&_td.bs-wrap]:whitespace-normal"]) expect(body, c).toContain(c);
  });

  it("hides columns from the scope by position, so no heading or cell carries a column class", () => {
    const card = byTestId(render(), "bs-table")!;
    const head = card.match(/<thead[\s\S]*?<\/thead>/)![0];
    const th = cellTags(head);
    const row = cellTags(allByTestId(card, "bs-row")[0]);
    const total = cellTags(byTestId(card, "bs-total-row")!);
    for (const tags of [th, row, total]) {
      expect(tags).toHaveLength(22);
      for (const t of tags) expect(t).not.toContain("bs-hide");
    }
    const scope = amp(byTestId(render(), "bs-scope")!.match(/^<div[^>]*>/)![0]);
    expect(scope).toContain(SHEET_HIDE_RULES);
    // The totals row stays in sight at the foot of the 640px scroller, on a solid background, like the sticky header.
    for (const t of total) expect(t).toMatch(/class="[^"]*\bsticky bottom-0\b[^"]*\bbg-muted-strong\b/);
    for (const t of total) expect(t).not.toMatch(/bg-gray-200|slate-700/);
    // The scope around the table starts with every column shown; the totals label sits in the SL column.
    expect(scope).toMatch(/class="[^"]* bs-label-0"/);
    expect(scope).not.toMatch(/ bs-hide-\d/);
  });

  it("keeps Show all light: 100 lines take under 60 KB of markup, the whole body under 80 KB (phone Show all cells included)", () => {
    const v = sheetView();
    const many = { ...v, rows: Array.from({ length: 100 }, (_, n) => v.rows[n % v.rows.length]), shown: 100, matched: 100 };
    const html = raw(many);
    const lines = allByTestId(html, "bs-row");
    expect(lines, "positive control: 100 lines drawn").toHaveLength(100);
    expect(html, "positive control: the shipped markup, phone Show all cells not stripped").toContain('data-slot="phone-more"');
    console.log(`5.3 100 lines: ${Buffer.byteLength(lines.join(""))} bytes, body ${Buffer.byteLength(html)} bytes`);
    // About 540 bytes a line today; a class on every cell would add 22 times its length to each line.
    expect(Buffer.byteLength(lines.join(""))).toBeLessThan(60_000);
    expect(Buffer.byteLength(html)).toBeLessThan(80_000);
  });

  it("the server draws no Show all cell on a line: the shipped and desktop markup stay lean", () => {
    const lines = allByTestId(raw(), "bs-row");
    expect(lines, "positive control: the lines are drawn").toHaveLength(3);
    for (const line of lines) expect(line).not.toContain("phone-more");
    // The header and totals rows are `TableRow`s: they keep theirs (the totals card opens its other fields).
    expect(byTestId(raw(), "bs-total-row")).toMatch(/<td data-slot="phone-more">[\s\S]*?<\/td><\/tr>$/);
  });

  it("on a phone each line ends with the lean phone Show all cell, so a phone card can open the other fields; it adds under 9 KB per 100 lines", () => {
    const v = sheetView();
    const many = { ...v, rows: Array.from({ length: 100 }, (_, n) => v.rows[n % v.rows.length]), shown: 100, matched: 100 };
    phone.on = true;
    let lines: string[];
    try {
      lines = allByTestId(raw(many), "bs-row");
    } finally {
      phone.on = false;
    }
    expect(lines, "positive control: 100 lines drawn").toHaveLength(100);
    for (const line of lines) expect(line).toMatch(/<td data-slot="phone-more">[\s\S]*?<\/td><\/tr>$/);
    // The line itself stays a plain <tr> (no row class list: 22 cells x 2,956 lines under Show all).
    for (const line of lines) expect(line).toMatch(/^<tr data-testid="bs-row">/);
    const cells = lines.map((l) => l.match(/<td data-slot="phone-more">[\s\S]*?<\/td>/)![0]);
    expect(Buffer.byteLength(cells.join(""))).toBeLessThan(9_000);
  });

  it("totals row: the label in each text column (shown in the first shown one) and whole-number totals under the 9 number columns", () => {
    const total = byTestId(byTestId(render(), "bs-table")!, "bs-total-row")!;
    const tds = [...total.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((m) => m[1]);
    const numbers = Object.fromEntries(SHEET_NUMBER_COLUMNS.map((i) => [i, text(tds[i])]));
    expect(numbers).toEqual({ 7: "1,001", 8: "3,650", 10: "3,000", 11: "1,234,568", 12: "0", 13: "0", 14: "0", 15: "300", 16: "150" });
    tds.forEach((td, i) => {
      if (SHEET_NUMBER_COLUMNS.includes(i)) return expect(td).not.toContain("Column totals");
      expect(amp(td), String(i)).toBe(`<span class="${labelClass(i)}">Column totals (as in the sheet)</span>`);
      // `hidden` but in the first text column shown: a phone card reads it as blank (table-phone.ts), no bare label.
      expect(labelClass(i).split(" "), String(i)).toContain("hidden");
    });
  });

  it("no paging button for 100 lines or fewer; above that it switches between all and the first 100, keeping the rest", () => {
    expect(render()).not.toContain("Show all");
    const many = { ...sheetView({ q: "a" }), matched: 150, shown: 100 };
    const more = render(many).match(/<a href="([^"]+)"[^>]*>(Show all 150 lines)<\/a>/)!;
    expect(amp(more[1])).toBe("/billing/sheet?fy=2026&q=a&all=1");
    expect(more[0]).toMatch(/\bmin-h-10\b/);
    expect(more[0]).toMatch(/\bmax-sm:min-h-11\b/);
    const back = render({ ...many, all: true, shown: 150 }).match(/<a href="([^"]+)"[^>]*>(Show first 100)<\/a>/)!;
    expect(amp(back[1])).toBe("/billing/sheet?fy=2026&q=a");
  });

  it("prints the footnote", () => {
    expect(text(render())).toContain(SHEET_NOTE);
  });

  it("with nothing in the filters the card says so", () => {
    const card = byTestId(render(sheetView({}, SALT)), "bs-table")!;
    expect(text(card)).toContain(TABLE_EMPTY);
    expect(text(card)).toContain("0 of 0 lines shown");
    expect(byTestId(card, "bs-row")).toBeNull();
  });
});

describe.skipIf(!hasClientFiles)("SheetBody (5.3) with his billing file", () => {
  it("All years, Show all: every one of his 2,956 lines in under 3 MB of markup", () => {
    const br = readBilling(openWorkbook(new Uint8Array(clientFile("Dashboard_Media_Final_Fixed_26th_October_2026.xlsx")))).data.br;
    const v = billingSheet({ br, businessOf: () => null, brandOf: () => null, business: null, params: { fy: "all", q: null, unbilled: false, all: true } });
    expect(v.rows, "positive control: every line shown").toHaveLength(2956);
    const bytes = Buffer.byteLength(raw(v)); // the markup that ships, phone Show all cells included
    console.log(`5.3 fy=all&all=1 markup: ${bytes} bytes`);
    expect(bytes).toBeLessThan(3_000_000);
  }, 120_000);
});
