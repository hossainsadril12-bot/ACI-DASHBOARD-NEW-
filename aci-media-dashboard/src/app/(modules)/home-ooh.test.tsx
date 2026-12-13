import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { HomeOoh } from "@/lib/pages/home-ooh";
import { phoneKeysAt } from "@/lib/test-support/phone-keys";
import { OohSnapshot } from "./home-ooh";

vi.mock("@/components/ui/table", async (orig) => (await import("@/lib/test-support/phone-keys")).phoneKeysModule(await orig()));

vi.mock("next/link", () => ({
  default: ({ href, prefetch, children, ...p }: { href: string; prefetch?: boolean; children?: ReactNode }) =>
    <a href={href} data-prefetch={String(prefetch)} {...p}>{children}</a>,
}));

const BASE = { title: "OOH snapshot · FY 2026-27", sub: "Billboard sites · contracts spread by day, BDT Mn" };
const FULL: HomeOoh = {
  ...BASE, hasData: true, message: null,
  figures: [
    { label: "Sites", value: "7", sub: "3 on the map", raw: 0 },
    { label: "FY 2026-27 cost", value: "0.96", unit: "BDT Mn", sub: "contracts spread by day", raw: 0 },
    { label: "Running cost per month", value: "0.26", unit: "BDT Mn", sub: "Dec'26 share, 4 live sites", raw: 0 },
    { label: "Ending in 60 days", value: "4", sub: "sites", warn: true, raw: 0 },
  ],
  ending: { rows: [{ id: "e", location: "Mirpur <10>", brand: "ACI Pure Salt", ends: "today" }], more: "+3 more on the OOH page" },
  endingAll: [],
  map: { pins: [{ id: "a", x: 500, y: 400, label: "Gulshan 1, ACI Pure Salt" }], label: "Map of 1 billboard site by division. Opens OOH Media Performance." },
};
const html = (snap: HomeOoh, admin = false) => renderToStaticMarkup(<OohSnapshot snap={snap} admin={admin} />);

describe("OohSnapshot", () => {
  it("figures: four, the ending count amber, its table and the '+n more' line", () => {
    const h = html(FULL);
    expect(h.match(/data-testid="home-ooh-figure"/g)).toHaveLength(4);
    expect(h).toContain("Running cost per month");
    expect(h.match(/data-warn="true"/g)).toHaveLength(1);
    expect(h).toMatch(/data-warn="true"[^>]*class="[^"]*text-amber-700[^"]*dark:text-amber-400/);
    expect(h).toContain('aria-label="Sites ending in 60 days"');
    for (const head of [">Site<", ">Brand<", ">Ends<"]) expect(h).toContain(head);
    expect(h).toContain("Mirpur &lt;10&gt;"); // his names are text, never HTML
    expect(h).toContain("+3 more on the OOH page");
  });
  it("ending in 60 days: the shared Table in the named region, its phone cards showing brand and end date", () => {
    const h = html(FULL);
    expect(h).toMatch(/<div[^>]*data-slot="table-container"[^>]*data-testid="home-ooh-ending"[^>]*role="region"[^>]*aria-label="Sites ending in 60 days"/);
    expect(phoneKeysAt(h, "home-ooh-ending")).toBe("1,2");
    // Six rows at most here (the rest are "+n more"), too few for the table search.
    expect(h).not.toContain('type="search"');
  });
  it("no amber at 0 and no table when nothing is ending", () => {
    const h = html({ ...FULL, figures: FULL.figures!.map((f, i) => (i === 3 ? { ...f, value: "0", warn: false } : f)), ending: null });
    expect(h).not.toContain('data-warn="true"');
    expect(h).not.toContain("home-ooh-ending");
  });
  it("mini map: a link to 2.3 named for screen readers, 8 divisions, one pin with its label, no controls", () => {
    const h = html(FULL);
    expect(h).toMatch(/<a[^>]*href="\/ooh"[^>]*data-testid="home-ooh-map"|<a[^>]*data-testid="home-ooh-map"[^>]*href="\/ooh"/);
    expect(h).toContain('aria-label="Map of 1 billboard site by division. Opens OOH Media Performance."');
    expect(h.match(/<path /g)).toHaveLength(8);
    expect(h).toContain('data-pin="a"');
    expect(h).toContain("<title>Gulshan 1, ACI Pure Salt</title>");
    expect(h).not.toContain("<button");
  });
  it("a message shows in place of the figures and the map", () => {
    const h = html({ ...BASE, hasData: true, message: "No billboard sites for Hygiene.", figures: null, ending: null, endingAll: [], map: null });
    expect(h).toContain("No billboard sites for Hygiene.");
    expect(h).not.toContain("home-ooh-figure");
    expect(h).not.toContain("home-ooh-map");
    expect(h).toContain("Open OOH Media Performance");
    expect(h.match(/<a[^>]*href="\/ooh"[^>]*>Open OOH Media Performance<\/a>/)![0]).toMatch(/\bmax-sm:min-h-11\b/);
  });
  it("no dataset: the shared empty state, with the note for a viewer and for the admin", () => {
    const empty: HomeOoh = { ...BASE, hasData: false, message: null, figures: null, ending: null, endingAll: [], map: null };
    expect(html(empty)).toContain("This page needs the Billboard master sheet file.");
    expect(html(empty)).toContain("Not uploaded yet. The admin uploads it on the OOH page.");
    expect(html(empty, true)).toContain("Upload it on the OOH page.");
    expect(html(empty, true)).not.toContain("Upload it</a>"); // no Data Entry link: the master sheet is uploaded on 2.3
  });
});
