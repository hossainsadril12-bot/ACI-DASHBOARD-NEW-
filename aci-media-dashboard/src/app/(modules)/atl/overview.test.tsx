import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { Overview } from "./overview";
import { testView } from "./test-view";

// The overview only renders atlView's rows; these check the markup contract.

const render = (p: Parameters<typeof testView>[0] = {}) => renderToStaticMarkup(<Overview view={testView(p)} />);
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
    const opts = [...form.matchAll(/<option value="([^"]+)"( selected="")?>([^<]+)</g)].map((m) => [m[1], !!m[2], m[3].replace(/&#x27;/g, "'")]);
    expect(opts).toEqual([["2026-10", false, "Oct'26"], ["2026-09", true, "Sep'26"], ["2026-08", false, "Aug'26"]]);
    expect(form).toMatch(/<select[^>]*name="month"[^>]*class="[^"]*\bh-10\b/);
    expect(form).toContain('<input type="hidden" name="cat" value="septex"/>');
    expect(form).toContain('<input type="hidden" name="cmonth" value="2026-09"/>');
    expect(form).not.toContain('name="focus"'); // ours is the default, left out
    expect(form).toMatch(/<button type="submit" class="[^"]*\bh-10\b[^"]*">Show<\/button>/);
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
    expect(tr).toMatch(/<span[^>]*class="[^"]*\bbg-gray-100\b[^"]*"[^>]*>Not on air<\/span>/);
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

  it("the whole row opens the detail without script: the row is relative and one hidden, untabbable link covers it", () => {
    const r = rows(render({ month: "2026-09" }));
    for (const [slug, tr] of Object.entries(r)) {
      expect(tr).toMatch(/^<tr [^>]*class="[^"]*\brelative\b/);
      const links = [...tr.matchAll(/<a [^>]*>/g)].map((m) => m[0]);
      expect(links).toHaveLength(2);
      const href = `href="/atl?month=2026-09&amp;cat=${slug}${slug === "soap" ? "&amp;cmonth=2026-10" : ""}#atl-detail"`;
      // the name link: the one a keyboard reaches and a screen reader reads
      expect(links[0]).toContain(href);
      expect(links[0]).not.toMatch(/aria-hidden|tabindex/i);
      // the cover: the same address, stretched over the row, out of the tab order and the reading order
      expect(links[1]).toContain(href);
      expect(links[1]).toMatch(/aria-hidden="true"/);
      expect(links[1]).toMatch(/tabindex="-1"/i);
      expect(links[1]).toMatch(/class="[^"]*\babsolute\b[^"]*\binset-0\b/);
      expect(tr).toMatch(/<a [^>]*aria-hidden="true"[^>]*><\/a>/); // empty: nothing to read twice
    }
  });

  it("the selected row's link keeps the detail month and focus; the other rows start at their defaults", () => {
    const r = rows(render({ month: "2026-09", cat: "soap", cmonth: "2026-09", focus: "Lux" }));
    expect(r.soap).toContain('href="/atl?month=2026-09&amp;cat=soap&amp;cmonth=2026-09&amp;focus=Lux#atl-detail"');
    expect(r.septex).toContain('href="/atl?month=2026-09&amp;cat=septex#atl-detail"');
    expect(r.freedom).toContain('href="/atl?month=2026-09&amp;cat=freedom#atl-detail"');
  });
});
