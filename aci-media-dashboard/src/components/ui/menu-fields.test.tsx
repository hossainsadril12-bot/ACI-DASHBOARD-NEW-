import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { MENU_POPUP } from "./dropdown-menu";
import { Input } from "./input";
import { Textarea } from "./textarea";
import { SELECT } from "@/app/(modules)/atl/controls";

const classesOf = (html: string) => (/class="([^"]*)"/.exec(html)?.[1] ?? "").split(/\s+/);

describe("MENU_POPUP", () => {
  const cls = MENU_POPUP.split(/\s+/);
  it("is a bordered, padded popup with the navy shadow and no ring", () => {
    for (const c of ["rounded-lg", "border", "border-border", "p-1.5", "shadow-[0_12px_28px_-8px_rgb(14_42_71/0.22),0_2px_6px_rgb(14_42_71/0.06)]"]) expect(cls).toContain(c);
    expect(cls).not.toContain("ring-1");
  });
});

describe("fields", () => {
  const want = ["rounded-lg", "border-input", "focus-visible:border-ring", "focus-visible:ring-3", "focus-visible:ring-ring/20", "aria-invalid:border-destructive", "placeholder:text-[#5F7084]", "dark:placeholder:text-muted-foreground"];
  it("Input is 40 px with the green focus edge", () => {
    const cls = classesOf(renderToStaticMarkup(<Input />));
    for (const c of [...want, "h-10"]) expect(cls).toContain(c);
  });
  it("Textarea shares the field classes", () => {
    const cls = classesOf(renderToStaticMarkup(<Textarea />));
    for (const c of want) expect(cls).toContain(c);
  });
  it("SELECT uses the input edge, not gray-300", () => {
    const cls = SELECT.split(/\s+/);
    expect(cls).toContain("border-input");
    expect(cls).not.toContain("border-gray-300");
  });
});
