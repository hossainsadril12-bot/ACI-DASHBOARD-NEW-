import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { PRD_PAGES } from "@/components/shell/nav-items";
import { CHANNEL_COLORS, MEDIUM_BG } from "@/lib/channel-colors";
import { dataSourceRows } from "@/lib/pages/settings";
import type { ActiveVersion } from "@/store/datasets";
import { DataSourcesBody } from "./data-sources";
import { RateNote, rateFieldValue, withTyped } from "./rate-form";

vi.mock("next/link", () => ({
  default: ({ href, prefetch, children, ...p }: { href: string; prefetch?: boolean; children?: ReactNode }) =>
    <a href={href} data-prefetch={String(prefetch)} {...p}>{children}</a>,
}));
// The form posts to the server action; the markup tests never call it.
vi.mock("./actions", () => ({ saveUsdRateAction: vi.fn() }));

// The 7.2 body only maps dataSourceRows and the rate to markup; these check the markup contract.

const catalog = { businesses: [{ slug: "toiletries", name: "Toiletries", hidden: false, names: ["Toiletries"] }] };
const v = (datasetKey: string, more: Partial<ActiveVersion> = {}): ActiveVersion => ({
  datasetKey, kind: datasetKey.split(":")[0], label: datasetKey, fileName: `${datasetKey}.xlsx`, createdAt: new Date("2026-10-20T05:00:00Z"), source: "upload", ...more,
});
const rows = (active: ActiveVersion[] = []) => dataSourceRows(active, PRD_PAGES, catalog);
/** `admin`: the rate form, and the upload card links unless `links` says otherwise (an editor: links, no form). */
const render = (admin: boolean, active: ActiveVersion[] = [], rate = 123, links = admin) =>
  renderToStaticMarkup(<DataSourcesBody rows={rows(active)} rate={rate} admin={admin} links={links} />);
const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
const block = (html: string, id: string) => {
  const m = html.match(new RegExp(`<(\\w+)[^>]*data-testid="${id}"[^>]*>`));
  if (!m) return null;
  const re = new RegExp(`<(/?)${m[1]}\\b[^>]*>`, "g");
  re.lastIndex = m.index!;
  let depth = 0;
  for (let x = re.exec(html); x; x = re.exec(html)) {
    depth += x[1] ? -1 : 1;
    if (!depth) return html.slice(m.index!, x.index + x[0].length);
  }
  return null;
};
const KEYS = ["atl", "digital", "fy", "channel", "billing", "calendar", "billboard"];

describe("DataSourcesBody (7.2)", () => {
  it("lists the seven file types in order, each empty on an empty store", () => {
    const html = render(true);
    expect(text(html)).toContain("Data in this dashboard");
    expect(text(html)).toContain("Update any of these in 6.1 Upload Data or 6.2 Manual Entry");
    expect([...html.matchAll(/data-testid="ds-row-(\w+)"/g)].map((m) => m[1])).toEqual(KEYS);
    for (const k of KEYS) {
      const row = text(block(html, `ds-row-${k}`)!);
      expect(row, k).toContain("Nothing uploaded yet");
      expect(row, k).toContain("Empty");
    }
    expect(text(block(html, "ds-row-atl")!)).toMatch(/^ATL \(TV\) Feeds: 2\.1 ATL Media Performance, 1 Home Nothing uploaded yet Empty/);
  });

  it("marks TV, Digital and OOH in their medium colours, the calendar as 3.1 does, and the rest in hues no channel uses", () => {
    const html = render(true);
    const square = (k: string) => block(html, `ds-row-${k}`)!.match(/<span aria-hidden="true" class="[^"]*\b(bg-[a-z]+-\d{3})\b/)![1];
    expect(square("atl")).toBe(MEDIUM_BG.TV);
    expect(square("digital")).toBe(MEDIUM_BG.Digital);
    expect(square("billboard")).toBe(MEDIUM_BG.OOH);
    // 3.1's sheet heading is emerald-700.
    expect(square("calendar")).toBe("bg-emerald-700");
    const hue = (c: string) => c.match(/^bg-([a-z]+)-/)![1];
    const used = new Set([...Object.values(CHANNEL_COLORS), ...Object.values(MEDIUM_BG)].map((c) => hue(c.split(" ")[0])));
    for (const k of ["fy", "channel", "billing", "calendar"]) expect(used.has(hue(square(k))), `${k}: ${square(k)}`).toBe(false);
    expect(new Set(KEYS.map((k) => hue(square(k)))).size, "seven different hues").toBe(KEYS.length);
  });

  it("shows the file, the tag and the loaded count from the rows", () => {
    const html = render(false, [v("atl:lux", { fileName: "Lux.xlsx" }), v("channel", { source: "manual", fileName: null })]);
    const atl = text(block(html, "ds-row-atl")!);
    expect(atl).toContain("Now showing: Lux.xlsx · 20 Oct 2026");
    expect(atl).toContain("1 category loaded");
    expect(atl).toContain("Uploaded");
    const channel = text(block(html, "ds-row-channel")!);
    expect(channel).toContain("Manual edit · 20 Oct 2026");
    expect(channel).not.toContain("Nothing uploaded yet");
  });

  it("gives each tag a dark pair, so it reads on the dark card", () => {
    const html = render(false, [v("atl:lux", { fileName: "Lux.xlsx" }), v("channel", { source: "manual", fileName: null })]);
    // The badge's own classes, in any order.
    const tag = (k: string) => block(html, `ds-row-${k}`)!.match(/<span[^>]*data-slot="badge"[^>]*class="([^"]*)"|<span[^>]*class="([^"]*)"[^>]*data-slot="badge"/)!.slice(1).find(Boolean)!.split(/\s+/);
    expect(tag("atl")).toEqual(expect.arrayContaining(["bg-muted", "dark:text-foreground"]));
    expect(tag("channel")).toEqual(expect.arrayContaining(["dark:bg-amber-950/40", "dark:text-amber-200"]));
    expect(tag("fy")).toEqual(expect.arrayContaining(["dark:border-input", "bg-card"]));
  });

  it("lets only the file name break anywhere", () => {
    const html = render(false, [v("fy", { fileName: "CB_media_Spent_Report_2026-27_V4.xlsx" })]);
    const row = block(html, "ds-row-fy")!;
    expect(row).toContain('<span class="break-all">CB_media_Spent_Report_2026-27_V4.xlsx</span>');
    expect(row.match(/break-all/g)).toHaveLength(1);
    expect(text(row)).toContain("Now showing: CB_media_Spent_Report_2026-27_V4.xlsx · 20 Oct 2026");
  });

  it("names several active files by count and the latest one", () => {
    const html = render(false, [
      v("atl:lux", { fileName: "Lux.xlsx", createdAt: new Date("2026-10-01T05:00:00Z") }),
      v("atl:neem", { fileName: "Neem.xlsx" }),
    ]);
    const row = block(html, "ds-row-atl")!;
    expect(text(row)).toContain("Now showing: 2 files, latest Neem.xlsx · 20 Oct 2026");
    expect(row).toContain('<span class="break-all">Neem.xlsx</span>');
  });

  it("renders a file name from his files as text", () => {
    const html = render(true, [v("fy", { fileName: "<img src=x onerror=alert(1)>.xlsx" })]);
    expect(html).not.toContain("<img");
    expect(html).toContain("&lt;img src=x onerror=alert(1)&gt;.xlsx");
  });

  it("gives the admin a 40px link to each row's upload card", () => {
    const html = render(true);
    for (const k of KEYS) {
      const link = block(html, `ds-row-${k}`)!.match(/<a [^>]*>/g) ?? [];
      expect(link, k).toHaveLength(1);
      expect(link[0], k).toContain(`href="/data-entry#card-${k}"`);
      expect(link[0], k).toMatch(/\bh-10\b/);
    }
  });

  it("names the row in each upload card link for screen readers, out of sight", () => {
    const html = render(true);
    for (const r of rows()) {
      const link = block(html, `ds-row-${r.key}`)!.match(/<a [^>]*>.*?<\/a>/)![0];
      expect(text(link), r.key).toBe(`Open its upload card for ${r.name}`);
      expect(link, r.key).toContain(`<span class="sr-only"> for ${r.name}</span>`);
    }
  });

  it("gives a viewer no upload card links", () => {
    const html = render(false);
    expect(html).not.toContain("/data-entry#card-");
    for (const k of KEYS) expect(block(html, `ds-row-${k}`), k).not.toBeNull();
  });

  it("gives an editor the upload card links, and the rate as text with no form", () => {
    const html = render(false, [], 123, true);
    for (const k of KEYS) expect(block(html, `ds-row-${k}`)!, k).toContain(`href="/data-entry#card-${k}"`);
    expect(block(html, "ds-rate-form")).toBeNull();
    expect(html).not.toContain("<form");
    expect(html).not.toContain("Save rate");
  });

  it("gives the admin the rate form: a number field with step 0.01, Save rate and a live message", () => {
    const html = render(true, [], 110.5);
    expect(text(html)).toContain("Currency for digital spend");
    expect(text(html)).toContain("Meta, YouTube and TikTok bill in USD; Influencer and Home show it in BDT Mn at this rate");
    expect(text(block(html, "ds-rate")!)).toBe("BDT 110.5 per USD");
    const form = block(html, "ds-rate-form")!;
    expect(form).toMatch(/^<form /);
    const input = form.match(/<input [^>]*>/g)!;
    expect(input).toHaveLength(1);
    expect(input[0]).toContain('name="rate"');
    expect(input[0]).toContain('type="number"');
    expect(input[0]).toContain('step="0.01"');
    expect(input[0]).toContain('value="110.5"');
    expect(input[0]).toMatch(/\bh-10\b/);
    const id = input[0].match(/id="([^"]+)"/)![1];
    expect(form).toContain(`for="${id}"`);
    expect(text(form)).toContain("BDT per 1 USD");
    const button = form.match(/<button [^>]*>[^<]*<\/button>/)![0];
    expect(button).toContain('type="submit"');
    expect(button).toContain(">Save rate<");
    expect(button).toMatch(/\bh-10\b/);
    expect(form).toMatch(/aria-live="polite"/);
  });

  it("gives a viewer the rate as text and no form in the markup", () => {
    const html = render(false);
    expect(text(block(html, "ds-rate")!)).toBe("BDT 123 per USD");
    expect(block(html, "ds-rate-form")).toBeNull();
    expect(html).not.toContain("<form");
    expect(html).not.toContain("<input");
    expect(html).not.toContain('name="rate"');
    expect(html).not.toContain("Save rate");
  });
});

describe("the rate field after a save", () => {
  const fd = (rate: string) => { const f = new FormData(); f.set("rate", rate); return f; };

  it("keeps what the admin typed with each refusal, so the reset puts it back in the field", async () => {
    const step = withTyped(async () => ({ error: "Enter a rate between 50 and 500." }));
    const first = await step({ error: null, typed: "" }, fd("500"));
    expect(first).toEqual({ error: "Enter a rate between 50 and 500.", typed: "500" });
    expect(rateFieldValue(first, 123)).toBe("500");
    const second = await step(first, fd("50"));
    expect(rateFieldValue(second, 123)).toBe("50");
  });

  it("shows the stored rate after a save and before any", async () => {
    const step = withTyped(async () => ({ error: null, ok: true, message: "Saved. Digital spend now uses BDT 110 per USD." }));
    const saved = await step({ error: null, typed: "" }, fd(" 110 "));
    expect(saved.ok).toBe(true);
    expect(rateFieldValue(saved, 110)).toBe("110");
    expect(rateFieldValue({ error: null, typed: "" }, 123.5)).toBe("123.5");
  });
});

describe("RateNote", () => {
  it("is an empty live region before a save", () => {
    const html = renderToStaticMarkup(<RateNote state={{ error: null }} />);
    expect(html).toMatch(/aria-live="polite"/);
    expect(text(html)).toBe("");
  });
  it("shows the refusal in red", () => {
    const html = renderToStaticMarkup(<RateNote state={{ error: "Enter a rate between 50 and 500." }} />);
    expect(text(html)).toBe("Enter a rate between 50 and 500.");
    expect(html).toMatch(/text-red-700/);
  });
  it("shows the saved message", () => {
    const html = renderToStaticMarkup(<RateNote state={{ error: null, ok: true, message: "Saved. Digital spend now uses BDT 110.5 per USD." }} />);
    expect(text(html)).toBe("Saved. Digital spend now uses BDT 110.5 per USD.");
    expect(html).not.toMatch(/text-red-700/);
  });
});
