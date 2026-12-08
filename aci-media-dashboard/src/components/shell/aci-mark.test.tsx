import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { AciMark } from "./aci-mark";
import { Sidebar } from "./sidebar";
import { DIALOG_CONTENT, DIALOG_OVERLAY } from "../ui/dialog";
import { NoDataYet } from "../data/no-data-yet";

describe("AciMark", () => {
  const html = renderToStaticMarkup(<AciMark className="size-9" />);
  it("is a decorative 450 px square svg with the green circle and white letters", () => {
    expect(html).toContain('viewBox="25 25 450 450"');
    expect(html).toContain('aria-hidden="true"');
    expect(html.match(/<path /g)?.length).toBe(8);
    expect(html.match(/fill="#00A55D"/g)?.length).toBe(4);
    expect(html.match(/fill="#FFFFFF"/g)?.length).toBe(4);
    expect(html).not.toMatch(/\bid=/);
  });
});

describe("dialog", () => {
  it("overlay is navy 45% with a black dark mode, content is rounded-lg with the navy shadow", () => {
    expect(DIALOG_OVERLAY.split(/\s+/)).toContain("bg-[#0E2A47]/45");
    expect(DIALOG_OVERLAY.split(/\s+/)).toContain("dark:bg-black/60");
    const c = DIALOG_CONTENT.split(/\s+/);
    expect(c).toContain("rounded-lg");
    expect(c).toContain("shadow-[0_24px_48px_-12px_rgb(14_42_71/0.35)]");
    expect(c).not.toContain("ring-1");
  });
});

describe("empty state", () => {
  it("NoDataYet uses the dashed navy-grey edge on a card", () => {
    const html = renderToStaticMarkup(<NoDataYet fileName="X" card={null} admin={false} />);
    for (const c of ["border-dashed", "border-[#AEBCCB]", "bg-card", "dark:border-input"]) expect(html).toContain(c);
  });
});

describe("Sidebar source", () => {
  it("home link holds the mark and no A tile", async () => {
    const fs = await import("node:fs");
    const src = fs.readFileSync(new URL("./sidebar.tsx", import.meta.url), "utf8");
    expect(src).toContain('<AciMark className="size-9 shrink-0" />');
    expect(src).not.toContain("bg-sidebar-primary text-sm font-bold");
    expect(typeof Sidebar).toBe("function");
  });
});
