import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { OUTSIDE_MAP } from "@/lib/ooh/edits";
import { STALE_MESSAGE } from "@/lib/messages";
import { PickBanner } from "./pick-banner";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

// The pick-mode banner over the map, as it renders (the Esc key is wired in an effect and checked in the browser).

const banner = (p: Partial<Parameters<typeof PickBanner>[0]> = {}) =>
  renderToStaticMarkup(<PickBanner location="Trishal Bus Stand" error={null} saving={false} onCancel={() => {}} onDismiss={() => {}} {...p} />);
const text = (html: string) => html.replace(/<[^>]+>/g, "").replace(/&#x27;/g, "'").replace(/&amp;/g, "&");

describe("pick banner", () => {
  it("asks for a click with the site's name, gives the zoom hint and a Cancel button", () => {
    const html = banner();
    expect(text(html)).toBe("Click on the map to place 'Trishal Bus Stand'Zoom in with + / − or scroll for an exact spot.Cancel");
    expect(html).toMatch(/<button[^>]*>Cancel<\/button>/);
  });
  it("is a white panel with a 1px amber border all round that keeps 3:1 in both modes (amber-600 light, amber-400 dark), no side stripe", () => {
    const panel = banner().match(/<div[^>]*data-testid="ooh-pick-banner"[^>]*>/)![0];
    expect(panel).toMatch(/\bbg-white\b/);
    expect(panel).toMatch(/\bdark:bg-card\b/);
    expect(panel).toMatch(/\bborder-amber-600\b/);
    expect(panel).toMatch(/\bdark:border-amber-400\b/);
    expect(panel).not.toMatch(/\bborder-l-4\b/);
  });
  it("on a narrow map (under 18rem, e.g. 236 px at an 800 px window) drops only the icon, keeps the hint and the exact title", () => {
    const html = banner();
    expect(html).toMatch(/class="@container\b/);
    const hint = html.match(/<p[^>]*>Zoom in with[^<]*<\/p>/)![0];
    expect(hint).not.toMatch(/\bhidden\b/);
    expect(hint).not.toMatch(/@2xs:block\b/);
    expect(html.match(/<svg[^>]*>/)![0]).toMatch(/\bhidden\b[^"]*@2xs:block|@2xs:block[^"]*\bhidden\b/);
    expect(html.match(/<p[^>]*>Click on the map[^<]*<\/p>/)![0]).toMatch(/\btext-xs\b[^"]*@2xs:text-sm|@2xs:text-sm[^"]*\btext-xs\b/);
  });
  it("drops the hint while an error shows", () => {
    expect(text(banner({ error: OUTSIDE_MAP }))).not.toContain("Zoom in with");
  });
  it("shows the outside message and stays open", () => {
    const html = banner({ error: OUTSIDE_MAP });
    expect(text(html)).toContain(OUTSIDE_MAP);
    expect(html).toContain('role="alert"');
    expect(html).not.toMatch(/>Reload</);
  });
  it("shows a stale refusal with Reload", () => {
    const html = banner({ error: STALE_MESSAGE });
    expect(text(html)).toContain(STALE_MESSAGE);
    expect(html).toMatch(/<button[^>]*>Reload<\/button>/);
  });
  it("while saving, says so and Cancel waits", () => {
    const html = banner({ saving: true });
    expect(text(html)).toContain("Saving the pin…");
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>Cancel<\/button>/);
  });
});
