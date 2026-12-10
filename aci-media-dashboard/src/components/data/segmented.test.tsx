import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { SegmentedButtons, SegmentedLinks } from "./segmented";

const links = () => renderToStaticMarkup(<SegmentedLinks label="L" value="a" items={[{ key: "a", label: "A", href: "/a" }, { key: "b", label: "B", href: "/b" }]} />);
const buttons = () => renderToStaticMarkup(<SegmentedButtons label="B" value="a" onChange={() => {}} items={[{ key: "a", label: "A" }, { key: "b", label: "B" }]} />);
const classesOf = (html: string, tag: string, text?: string) => {
  const re = text ? new RegExp(`<${tag}[^>]*class="([^"]*)"[^>]*>${text}<`) : new RegExp(`<${tag}[^>]*class="([^"]*)"`);
  return html.match(re)![1].split(" ");
};

describe("segmented controls", () => {
  it("are 40px tall overall (h-10 group, 3px padding, 32px items), the header row height", () => {
    expect(classesOf(links(), "nav")).toEqual(expect.arrayContaining(["h-10", "rounded-lg", "bg-accent", "border-border", "p-[3px]", "gap-0.5"]));
    expect(classesOf(buttons(), "div")).toEqual(expect.arrayContaining(["h-10", "rounded-lg", "bg-accent", "border-border", "p-[3px]", "gap-0.5"]));
    expect(links()).not.toMatch(/\bh-9\b/);
  });

  it("marks the chosen item bold and the others muted", () => {
    for (const [html, tag] of [[links(), "a"], [buttons(), "button"]] as const) {
      const on = classesOf(html, tag, "A");
      expect(on).toEqual(expect.arrayContaining(["h-8", "rounded-md", "text-foreground", "font-semibold", "relative", "isolate"]));
      const off = classesOf(html, tag, "B");
      expect(off).toEqual(expect.arrayContaining(["h-8", "rounded-md", "text-muted-foreground"]));
      expect(off).not.toContain("bg-card");
      // The raised card is the sliding marker, not the item's own background.
      expect(on).not.toContain("bg-card");
    }
  });

  it("puts the raised card in one sliding marker after the chosen item's label, under it", () => {
    for (const [html, tag] of [[links(), "a"], [buttons(), "button"]] as const) {
      expect(html.match(/data-slot="segment-marker"/g)).toHaveLength(1);
      const chosen = new RegExp(`<${tag}[^>]*>A<span([^>]*)>`).exec(html);
      expect(chosen, tag).not.toBeNull();
      expect(chosen![1]).toContain('data-slot="segment-marker"');
      expect(chosen![1]).toContain('aria-hidden="true"');
      expect(/class="([^"]*)"/.exec(chosen![1])![1].split(" ")).toEqual(
        expect.arrayContaining(["pointer-events-none", "absolute", "inset-0", "-z-10", "rounded-md", "bg-card", "shadow-[0_1px_2px_rgb(14_42_71/0.14),0_0_0_1px_var(--color-border)]"]),
      );
      expect(html).toMatch(new RegExp(`<${tag}[^>]*>B</${tag}>`));
    }
  });
});
