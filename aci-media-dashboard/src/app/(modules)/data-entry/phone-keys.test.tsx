import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { phoneKeysAt, phoneTitleAt } from "@/lib/test-support/phone-keys";
import { ManualEntry } from "./manual-entry";
import type { ManualEntryData } from "./manual-drafts";

vi.mock("@/components/ui/table", async (orig) => (await import("@/lib/test-support/phone-keys")).phoneKeysModule(await orig()));
vi.mock("@/components/ui/form-select", async () => (await import("@/lib/test-support/form-select-spy")).spyModule());
vi.mock("./actions", () => ({ restoreVersionAction: vi.fn(), saveChannelAction: vi.fn(), saveFyAction: vi.fn(), changeBillboardAction: vi.fn() }));
vi.mock("next/link", () => ({ default: ({ href, children, ...p }: { href: string; children?: ReactNode }) => <a href={href} {...p}>{children}</a> }));

// Phone cards (under 640 px) on Manual Entry: the three editors are edit tables, so every field is on the card face
// (no Show all hiding an input). Each field's label is its column's header, so a month input reads its month.

const z = (...v: number[]) => [...v, ...Array(12 - v.length).fill(0)];
const DATA: ManualEntryData = {
  channel: { versionId: 1, fyStart: 2026, data: { elec: { rows: [{ sl: 1, n: "Asian TV", m: z(100) }], notes: [] }, dig: { rows: [], notes: [] }, press: { rows: [], notes: [] } } },
  fy: { versionId: 1, fyStart: 2026, rows: [{ biz: "Toiletries", b: "Savlon", med: "TV", m: z(1), py: 2 }] },
  billboard: { versionId: 1, data: { legend: [], rows: [] } },
  businesses: [{ slug: "toiletries", name: "Toiletries", brands: ["Savlon"] }],
  brandNames: {},
};
const html = renderToStaticMarkup(<ManualEntry enter lock={null} data={DATA} />);
/** The table with this test id, header to body. */
const table = (id: string) => html.slice(html.indexOf(`data-testid="${id}"`)).split("</table>")[0];
const text = (s: string) => s.replace(/<[^>]+>/g, "").replace(/&#x27;/g, "'");

describe("Manual Entry phone keys", () => {
  it("Channel cost, FY media spend and the OOH bills: every field", () => {
    expect(phoneKeysAt(html, "channel-table")).toBe("all");
    expect(phoneKeysAt(html, "fy-table")).toBe("all");
    expect(phoneKeysAt(html, "manual-bills-table")).toBe("all");
  });
  it("the OOH bills card is titled by the vendor (column 1; column 0 is SL)", () => {
    expect(phoneTitleAt(html, "manual-bills-table")).toBe("1");
    expect(phoneTitleAt(html, "channel-table"), "an edit row keeps its SL as the title").toBeNull();
  });
  it("the Channel cost card's SL title says what it numbers (Channel 1): the name is an input, so it cannot be the title", () => {
    const firstRow = table("channel-table").split("<tbody")[1].split("</tr>")[0];
    const sl = /<td\b([^>]*)>([^<]*)<\/td>/.exec(firstRow)!;
    expect(sl[2]).toBe("1");
    expect(sl[1]).toContain('data-phone-prefix="Channel"');
    // The name stays an input below it, labelled by its column.
    expect(firstRow).toMatch(/<input[^>]*aria-label="Channel 1"/);
  });
  it("the two editors with inputs are marked data-phone-edit (only their cells run the card's input rule); the OOH bills list is not", () => {
    const tag = (id: string) => {
      const at = html.indexOf(`data-testid="${id}"`);
      const open = html.lastIndexOf("<table", at);
      expect(html.slice(open, at), `${id}: the test id sits on the table itself`).not.toContain(">");
      return html.slice(open, html.indexOf(">", at) + 1);
    };
    expect(tag("channel-table")).toContain("data-phone-edit");
    expect(tag("fy-table")).toContain("data-phone-edit");
    expect(tag("manual-bills-table")).not.toContain("data-phone-edit");
  });
  it("each input is full width and 44 px tall on a phone, and its column header names what it edits", () => {
    for (const id of ["channel-table", "fy-table"]) {
      const t = table(id);
      const heads = [...t.split("</thead>")[0].matchAll(/<th\b[^>]*>([\s\S]*?)<\/th>/g)].map((m) => text(m[1]));
      const firstRow = t.split("<tbody")[1].split("</tr>")[0];
      const cells = firstRow.split(/<td\b/).slice(1).filter((c) => !c.includes('data-slot="phone-more"'));
      let inputs = 0;
      cells.forEach((c, i) => {
        const input = /<input\b[^>]*>/.exec(c)?.[0];
        if (!input) return;
        inputs++;
        const cls = /class="([^"]*)"/.exec(input)![1].split(" ");
        expect(cls, id).toEqual(expect.arrayContaining(["w-full", "max-sm:h-11"]));
        const label = /aria-label="([^"]*)"/.exec(input)![1].replace(/&#x27;/g, "'");
        expect(label.endsWith(heads[i]) || label.startsWith(heads[i]), `${id}: "${label}" under "${heads[i]}"`).toBe(true);
      });
      expect(inputs, `${id}: positive control`).toBeGreaterThan(2);
    }
  });
});
