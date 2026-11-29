import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { SHEET_NOTE, SHEET_NUMBER_COLUMNS, TABLE_EMPTY } from "@/lib/pages/billing";
import { columnClass, labelClass } from "@/lib/pages/billing-sheet-columns";
import { BillingControls } from "../billing-controls";
import { allByTestId, byTestId, cellTags, headings, rows, text } from "../test-html";
import { SALT, SHEET_HEADINGS, sheetView } from "../test-view";
import { SheetBody } from "./sheet-body";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {} }) }));
vi.mock("next/link", () => ({
  default: ({ href, prefetch, children, ...p }: { href: string; prefetch?: boolean; children?: ReactNode }) =>
    <a href={href} data-prefetch={String(prefetch)} {...p}>{children}</a>,
}));

// The 5.3 components only render billingSheet; these check the markup contract.

const render = (v = sheetView()) => renderToStaticMarkup(<SheetBody view={v} />);
const amp = (s: string) => s.replace(/&amp;/g, "&");

describe("5.3 FY form", () => {
  it("is a GET form to /billing/sheet that keeps the search and the Unbilled only switch", () => {
    const v = sheetView({ q: "alpha", unbilled: true });
    const html = renderToStaticMarkup(<BillingControls path="/billing/sheet" fy={v.fy} fyOptions={v.fyOptions} keep={[["q", v.q], ["unbilled", "1"]]} />);
    expect(html).toMatch(/<form[^>]*action="\/billing\/sheet"/);
    expect(html).toContain('<input type="hidden" name="q" value="alpha"/>');
    expect(html).toContain('<input type="hidden" name="unbilled" value="1"/>');
    expect(html).toMatch(/<label[^>]*>\s*Financial year\s*<select[^>]*name="fy"/);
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
    for (const a of nav.match(/<a [^>]*>/g)!) expect(a).toMatch(/\bh-10\b/);
  });

  it("has the Columns menu button", () => {
    const btn = byTestId(render(), "bs-columns")!;
    expect(text(btn)).toBe("Columns");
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
    const tags = cellTags(allByTestId(card, "bs-row")[0]);
    for (const i of SHEET_NUMBER_COLUMNS) expect(tags[i], String(i)).toMatch(/text-right/);
    expect(tags[18]).toMatch(/text-right/);
    expect(tags[1]).not.toMatch(/text-right/);
    for (const i of [20, 21]) expect(tags[i]).toMatch(/whitespace-normal/);
  });

  it("gives every heading and cell its column's class, so the Columns menu can hide it without changing the markup", () => {
    const card = byTestId(render(), "bs-table")!;
    const head = card.match(/<thead[\s\S]*?<\/thead>/)![0];
    const th = cellTags(head);
    const row = cellTags(allByTestId(card, "bs-row")[0]);
    const total = cellTags(byTestId(card, "bs-total-row")!);
    for (const tags of [th, row, total]) {
      expect(tags).toHaveLength(22);
      tags.forEach((t, i) => expect(amp(t.match(/class="([^"]*)"/)![1]).split(" "), String(i)).toContain(columnClass(i)));
    }
    // The totals row stays in sight at the foot of the 640px scroller, on a solid background, like the sticky header.
    for (const t of total) expect(t).toMatch(/class="[^"]*\bsticky bottom-0\b[^"]*\bbg-gray-200\b/);
    // The scope around the table starts with every column shown; the totals label sits in the SL column.
    expect(byTestId(render(), "bs-scope")).toMatch(/^<div data-testid="bs-scope" class="bs-label-0"/);
  });

  it("totals row: the label in each text column (shown in the first shown one) and whole-number totals under the 9 number columns", () => {
    const total = byTestId(byTestId(render(), "bs-table")!, "bs-total-row")!;
    const tds = [...total.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((m) => m[1]);
    const numbers = Object.fromEntries(SHEET_NUMBER_COLUMNS.map((i) => [i, text(tds[i])]));
    expect(numbers).toEqual({ 7: "1,001", 8: "3,650", 10: "3,000", 11: "1,234,568", 12: "0", 13: "0", 14: "0", 15: "300", 16: "150" });
    tds.forEach((td, i) => {
      if (SHEET_NUMBER_COLUMNS.includes(i)) return expect(td).not.toContain("Column totals");
      expect(amp(td), String(i)).toBe(`<span class="${labelClass(i)}">Column totals (as in the sheet)</span>`);
    });
  });

  it("no paging button for 100 lines or fewer; above that it switches between all and the first 100, keeping the rest", () => {
    expect(render()).not.toContain("Show all");
    const many = { ...sheetView({ q: "a" }), matched: 150, shown: 100 };
    const more = render(many).match(/<a href="([^"]+)"[^>]*>(Show all 150 lines)<\/a>/)!;
    expect(amp(more[1])).toBe("/billing/sheet?fy=2026&q=a&all=1");
    expect(more[0]).toMatch(/\bmin-h-10\b/);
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
