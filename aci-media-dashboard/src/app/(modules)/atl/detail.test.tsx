import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { withoutPhoneMore } from "@/lib/test-support/table-html";
import { Detail } from "./detail";
import { testView } from "./test-view";
import { hiddenValue, renderSpied } from "@/lib/test-support/form-select-spy";

vi.mock("@/components/ui/form-select", async () => (await import("@/lib/test-support/form-select-spy")).spyModule());

// The detail section only renders atlView's detail; these check the markup contract.

const render = (p: Parameters<typeof testView>[0] = {}) => {
  const v = testView(p);
  return withoutPhoneMore(renderToStaticMarkup(<Detail view={v} detail={v.detail!} />));
};
const text = (s: string) => s.replace(/<[^>]+>/g, "").replace(/&#x27;/g, "'").replace(/&amp;/g, "&");
/** The element with this test id, up to its own closing tag (nested tags of the same name counted). */
const byTestId = (html: string, id: string) => {
  const m = html.match(new RegExp(`<(\\w+)[^>]*data-testid="${id}"[^>]*>`));
  if (!m) return null;
  const start = html.indexOf(m[0]);
  const tag = new RegExp(`<(/?)${m[1]}\\b[^>]*>`, "g");
  tag.lastIndex = start;
  let depth = 0;
  for (let t = tag.exec(html); t; t = tag.exec(html)) {
    depth += t[1] ? -1 : 1;
    if (depth === 0) return html.slice(start, t.index + t[0].length);
  }
  return null;
};

describe("Detail", () => {
  it("is the atl-detail card, titled by the category, with the sub line", () => {
    const html = render();
    expect(html).toMatch(/^<section id="atl-detail" data-testid="atl-detail"/);
    expect(html).toContain("Savlon Soap · TV competitive monitoring");
    expect(text(html)).toContain("Category: Soap · TG Female 25+ · population 60.5 Mn · Aug'26 to Oct'26");
  });

  it("one GET form to /atl#atl-detail: category grouped by business, month newest first, focus ours first, a 40px Show button", () => {
    const html = render({ month: "2026-09" });
    const form = html.match(/<form[^>]*>[\s\S]*?<\/form>/)![0];
    expect(form).toMatch(/action="\/atl#atl-detail"/);
    expect(form).toContain('<input type="hidden" name="month" value="2026-09"/>');
    expect(form).toContain('<input type="hidden" name="from" value="soap"/>');
    const r = renderSpied(() => render({ month: "2026-09" }));
    const groups = r.props("cat").groups!.map((g) => [g.label, g.options.map((o) => o.value)]);
    expect(groups).toEqual([["Toiletries", ["soap", "septex"]], ["Hygiene", ["freedom", "dead"]]]);
    expect(hiddenValue(form, "cat")).toBe("soap");
    expect(r.options("cmonth").map(([v]) => v)).toEqual(["2026-10", "2026-09", "2026-08"]);
    expect(hiddenValue(form, "cmonth")).toBe("2026-10");
    expect(r.options("focus")).toEqual([
      ["", "Savlon Soap (ours)"], ["Lux", "Lux"], ["Septex", "Septex"], ["Savlon Soap", "Savlon Soap"], ["Dettol", "Dettol"],
    ]);
    expect(hiddenValue(form, "focus")).toBe("");
    // three comboboxes, each a 40px design-system trigger, labelled for the page and for a screen reader
    expect([...form.matchAll(/<button[^>]*data-slot="select-trigger"[^>]*class="[^"]*\bh-10\b/g)]).toHaveLength(3);
    expect(form).not.toContain("<select");
    expect(form).toMatch(/<label[^>]*>[\s\S]*?Category[\s\S]*?data-slot="select-trigger"/);
    expect(form).toMatch(/<label[^>]*>[\s\S]*?Month[\s\S]*?aria-label="Detail month"/);
    expect(form).toMatch(/<label[^>]*>[\s\S]*?Focus brand[\s\S]*?data-slot="select-trigger"/);
    expect(form).toMatch(/<button type="submit" aria-label="Show detail" class="[^"]*\bh-10\b[^"]*">Show<\/button>/);
  });

  it("the GRP and SOV charts each take a full-width row, never two to a row", () => {
    const html = render();
    expect(html).not.toMatch(/\b(sm|md|lg|xl|2xl):grid-cols-2\b/);
    const grp = html.indexOf('data-testid="atl-grp-chart"'), sov = html.indexOf('data-testid="atl-sov-chart"');
    expect(grp).toBeGreaterThan(0);
    expect(sov).toBeGreaterThan(grp);
  });

  it("six cards for the focus brand and month", () => {
    const html = render();
    const card = (k: string) => text(byTestId(html, `atl-card-${k}`)!);
    expect(card("grp")).toBe("GRP100NGRP 100 · ACD 10.0 s");
    expect(card("spend")).toBe("Spend2.00 BDT Mncategory 10.00 BDT Mn");
    expect(card("sov")).toBe("Share of voice25.0%rank 3 of 4 brands on air");
    expect(card("soe")).toBe("Share of spend (SOE)20.0%of category TV spend");
    expect(card("reach")).toBe("1+ reach50%50 spots");
    expect(card("cprp")).toBe("CPRP20,000 BDTBDT per rating point");
    expect(html).not.toContain('data-testid="atl-not-on-air"');
  });

  it("zero reach and CPRP show –", () => {
    const html = render({ focus: "Dettol" });
    expect(text(byTestId(html, "atl-card-reach")!)).toBe("1+ reach–0 spots");
    expect(text(byTestId(html, "atl-card-cprp")!)).toBe("CPRP–BDT per rating point");
  });

  it("focus not on air: one card instead of six", () => {
    const html = render({ cmonth: "2026-08" });
    expect(html).not.toContain('data-testid="atl-card-grp"');
    expect(text(byTestId(html, "atl-not-on-air")!)).toBe("Savlon Soap · Not on airNo TV activity in Aug'26 · 1 competitor brand on air, 1.00 BDT Mn spend");
  });

  it("competitive set: titled by the month, sorted by GRP, Ours and ACI tags, – for zero ACD, reach and CPRP, a Total row", () => {
    const html = render();
    const set = html.slice(html.indexOf('data-testid="atl-set"'));
    expect(html).toContain("Competitive set · Oct&#x27;26");
    expect(html).toContain("Sorted by GRP · ACI brands highlighted");
    const heads = [...set.matchAll(/<th(?:\s[^>]*)?>([\s\S]*?)<\/th>/g)].map((m) => m[1]);
    expect(heads).toEqual(["Brand", "GRP", "ACD", "Spend (BDT Mn)", "SOV", "SOE", "1+ reach", "Spots", "CPRP"]);
    const rows = [...set.matchAll(/<tr[^>]*data-testid="atl-set-row"[^>]*>([\s\S]*?)<\/tr>/g)].map((m) => [...m[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((c) => text(c[1])));
    expect(rows).toEqual([
      ["Lux", "200", "20.0", "6.00", "50.0%", "60.0%", "70%", "100", "30,000"],
      ["SeptexACI", "100", "10.0", "2.00", "25.0%", "20.0%", "30%", "40", "20,000"],
      ["Savlon SoapOurs", "100", "10.0", "2.00", "25.0%", "20.0%", "50%", "50", "20,000"],
      ["Dettol", "1", "–", "0.00", "0.0%", "0.0%", "–", "0", "–"],
    ]);
    expect(set).toMatch(/<span[^>]*class="[^"]*\bbg-emerald-50\b[^"]*"[^>]*>Ours<\/span>/);
    expect(set).toMatch(/<span[^>]*class="[^"]*\bbg-blue-50\b[^"]*"[^>]*>ACI<\/span>/);
    const total = byTestId(html, "atl-set-total")!;
    expect([...total.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((c) => text(c[1]))).toEqual(["Total", "401", "", "10.00", "100%", "100%", "", "190", ""]);
  });

  it("no brand on air: the set says so", () => {
    const html = render({ cat: "dead" });
    expect(html).toContain("No brand was on air this month.");
    expect(html).not.toContain('data-testid="atl-set-total"');
  });
});
