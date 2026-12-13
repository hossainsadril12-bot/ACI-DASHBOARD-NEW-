import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { withoutPhoneMore } from "@/lib/test-support/table-html";
import { Overview } from "./overview";
import { opensRow } from "./row-link";
import { testView } from "./test-view";
import { hiddenValue, renderSpied } from "@/lib/test-support/form-select-spy";

// The row's click handler needs the app router; markup tests only draw it. Link is drawn plainly, showing its prefetch.
vi.mock("@/components/ui/form-select", async () => (await import("@/lib/test-support/form-select-spy")).spyModule());
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {} }) }));
vi.mock("next/link", () => ({
  default: ({ href, prefetch, children, ...p }: { href: string; prefetch?: boolean; children?: ReactNode }) =>
    <a href={href} data-prefetch={String(prefetch)} {...p}>{children}</a>,
}));

// The overview only renders atlView's rows; these check the markup contract.

const render = (p: Parameters<typeof testView>[0] = {}) => withoutPhoneMore(renderToStaticMarkup(<Overview view={testView(p)} />));
const rows = (html: string) => Object.fromEntries(
  [...html.matchAll(/<tr [^>]*data-testid="atl-overview-row"[^>]*data-slug="([^"]+)"[^>]*>([\s\S]*?)<\/tr>/g)].map((m) => [m[1], m[0]]),
);
const cells = (tr: string) => [...tr.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((m) => m[1].replace(/<[^>]+>/g, "").replace(/&#x27;/g, "'"));

describe("Overview", () => {
  it("titles the card with its sub line and the column heads", () => {
    const html = render();
    expect(html).toContain('data-testid="atl-overview"');
    expect(html).toContain("All ATL categories at a glance");
    expect(html).toContain("Our brand&#x27;s TV weight against its category · click a row to open it");
    const heads = [...html.matchAll(/<th(?:\s[^>]*)?>([\s\S]*?)<\/th>/g)].map((m) => m[1]);
    expect(heads).toEqual(["Category (our brand)", "Business", "GRP", "Spend (BDT Mn)", "SOV", "SOE", "SOV rank", "Category leader (SOV)", "Category spend (BDT Mn)"]);
  });

  it("a GET form to /atl picks the month, newest first, keeps the detail choice, and has a 40px Show button", () => {
    const html = render({ month: "2026-09", cat: "septex" });
    const form = html.match(/<form[^>]*>[\s\S]*?<\/form>/)![0];
    expect(form).toMatch(/action="\/atl"/);
    expect(form).not.toMatch(/method="post"/i);
    const r = renderSpied(() => render({ month: "2026-09", cat: "septex" }));
    expect(r.options("month").map(([v, l]) => [v, v === "2026-09", String(l).replace(/&#x27;/g, "'")])).toEqual([["2026-10", false, "Oct'26"], ["2026-09", true, "Sep'26"], ["2026-08", false, "Aug'26"]]);
    expect(hiddenValue(form, "month")).toBe("2026-09");
    expect(form).not.toContain("<select");
    expect(form).toMatch(/<button[^>]*data-slot="select-trigger"[^>]*aria-label="Overview month"[^>]*class="[^"]*\bh-10\b/);
    // distinct names from the detail form's month and Show; the visible words stay "Month" and "Show"
    expect(form).toMatch(/<label[^>]*>\s*Month\s*<button[^>]*aria-label="Overview month"/);
    expect(form).toContain('<input type="hidden" name="cat" value="septex"/>');
    expect(form).toContain('<input type="hidden" name="cmonth" value="2026-09"/>');
    expect(form).not.toContain('name="focus"'); // ours is the default, left out
    expect(form).toMatch(/<button type="submit" aria-label="Show month" class="[^"]*\bh-10\b[^"]*">Show<\/button>/);
  });

  it("on air: whole GRP, 2-decimal spend, bold SOV, rank, leader with its whole percent, category spend", () => {
    const tr = rows(render()).soap;
    expect(cells(tr)).toEqual(["Savlon Soap", "Toiletries", "100", "2.00", "25.0%", "20.0%", "#3 of 4", "Lux50%", "10.00"]);
    expect(tr).toMatch(/<span class="font-semibold[^"]*">25.0%<\/span>/);
    expect(tr).not.toContain("ACI leads");
  });

  it("our brand leading shows the green ACI leads tag", () => {
    const tr = rows(render()).freedom;
    expect(cells(tr)[7]).toBe("Freedom80%ACI leads");
    expect(tr).toMatch(/<span[^>]*class="[^"]*\bbg-emerald-50\b[^"]*"[^>]*>ACI leads<\/span>/);
  });

  it("not on air: a grey tag in the SOV cell and – in our other columns; leader and category spend still shown", () => {
    const tr = rows(render({ month: "2026-08" })).soap;
    expect(cells(tr)).toEqual(["Savlon Soap", "Toiletries", "–", "–", "Not on air", "–", "–", "Lux100%", "1.00"]);
    expect(tr).toMatch(/<span[^>]*class="[^"]*\bbg-muted\b[^"]*"[^>]*>Not on air<\/span>/);
  });

  it("no leader (only hidden brands ahead): – in the leader cell, so category spend stays under its own heading", () => {
    const noLeader = (v: ReturnType<typeof testView>) =>
      ({ ...v, overview: { ...v.overview, rows: v.overview.rows.map((r) => (r.slug === "soap" ? { ...r, leader: null } : r)) } });
    const html = (p: Parameters<typeof testView>[0]) => rows(withoutPhoneMore(renderToStaticMarkup(<Overview view={noLeader(testView(p))} />))).soap;
    expect(cells(html({}))).toEqual(["Savlon Soap", "Toiletries", "100", "2.00", "25.0%", "20.0%", "#3 of 4", "–", "10.00"]);
    expect(cells(html({ month: "2026-08" }))).toEqual(["Savlon Soap", "Toiletries", "–", "–", "Not on air", "–", "–", "–", "1.00"]);
  });

  it("no data that month: one merged cell naming the month and the latest", () => {
    const r = rows(render());
    expect(r.septex).toMatch(/<td[^>]*colSpan="7"[^>]*>No TV monitoring for Oct&#x27;26 · latest Sep&#x27;26<\/td>/i);
    expect(cells(r.dead)[2]).toBe("No TV monitoring for Oct'26");
  });

  it("rows link to their detail, keeping the overview month; the selected row is outlined", () => {
    const html = render({ month: "2026-09", cat: "freedom" });
    const r = rows(html);
    expect(r.soap).toContain('href="/atl?month=2026-09&amp;cat=soap#atl-detail"');
    expect(r.freedom).toMatch(/data-selected="true"/);
    expect(r.freedom).toMatch(/class="[^"]*\boutline-primary\b/);
    expect(r.freedom).toContain('aria-current="true"');
    expect(Object.values(r).filter((tr) => tr.includes("data-selected")).length).toBe(1);
    // each link is a 40px target
    for (const tr of Object.values(r)) expect(tr).toMatch(/<a [^>]*class="[^"]*\bmin-h-10\b/);
  });

  it("one link per row, the name: no cover link, no relative row; the row shows it is clickable", () => {
    const r = rows(render({ month: "2026-09" }));
    for (const [slug, tr] of Object.entries(r)) {
      expect(tr).toMatch(/^<tr [^>]*class="[^"]*\bcursor-pointer\b/);
      // the table's gliding highlight shows the hover: no instant tint of the row's own
      expect(tr).not.toMatch(/^<tr [^>]*class="[^"]*\bhover:bg-gray-50\b/);
      expect(tr).not.toMatch(/^<tr [^>]*class="[^"]*\brelative\b/);
      expect(tr).not.toMatch(/\binset-0\b/);
      const links = [...tr.matchAll(/<a [^>]*>/g)].map((m) => m[0]);
      expect(links).toHaveLength(1);
      // the name link: the no-script, keyboard and screen reader path; not prefetched (one per category)
      expect(links[0]).toContain(`href="/atl?month=2026-09&amp;cat=${slug}${slug === "soap" ? "&amp;cmonth=2026-10" : ""}#atl-detail"`);
      expect(links[0]).not.toMatch(/aria-hidden|tabindex/i);
      expect(links[0]).toContain('data-prefetch="false"');
    }
  });

  it("a row click opens its detail unless it was on a link or form control, with a modifier, or selecting text", () => {
    // a fake target: closest() answers from the selectors its ancestors match
    const at = (...inside: string[]) => ({ closest: (sel: string) => (sel.split(",").some((s) => inside.includes(s.trim())) ? {} : null) }) as unknown as EventTarget;
    const click = (o: Partial<Parameters<typeof opensRow>[0]> = {}) =>
      ({ button: 0, metaKey: false, ctrlKey: false, shiftKey: false, altKey: false, defaultPrevented: false, target: at(), ...o });
    expect(opensRow(click(), "")).toBe(true);
    expect(opensRow(click({ target: at("a") }), "")).toBe(false);
    for (const c of ["button", "input", "select", "textarea", "label"]) expect(opensRow(click({ target: at(c) }), ""), c).toBe(false);
    expect(opensRow(click(), "Savlon")).toBe(false);
    for (const k of ["metaKey", "ctrlKey", "shiftKey", "altKey"] as const) expect(opensRow(click({ [k]: true }), ""), k).toBe(false);
    expect(opensRow(click({ button: 1 }), "")).toBe(false);
    expect(opensRow(click({ defaultPrevented: true }), "")).toBe(false);
  });

  it("the selected row's link keeps the detail month and focus; the other rows start at their defaults", () => {
    const r = rows(render({ month: "2026-09", cat: "soap", cmonth: "2026-09", focus: "Lux" }));
    expect(r.soap).toContain('href="/atl?month=2026-09&amp;cat=soap&amp;cmonth=2026-09&amp;focus=Lux#atl-detail"');
    expect(r.septex).toContain('href="/atl?month=2026-09&amp;cat=septex#atl-detail"');
    expect(r.freedom).toContain('href="/atl?month=2026-09&amp;cat=freedom#atl-detail"');
  });
});
