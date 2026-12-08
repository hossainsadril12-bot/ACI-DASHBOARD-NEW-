import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { SegmentedButtons, SegmentedLinks } from "./segmented";

describe("segmented controls", () => {
  it("are 40px tall, the header row height", () => {
    const links = renderToStaticMarkup(<SegmentedLinks label="L" value="a" items={[{ key: "a", label: "A", href: "/a" }]} />);
    const buttons = renderToStaticMarkup(<SegmentedButtons label="B" value="a" onChange={() => {}} items={[{ key: "a", label: "A" }]} />);
    for (const html of [links, buttons]) {
      expect(html).toMatch(/class="[^"]*\bh-10\b/);
      expect(html).not.toMatch(/\bh-9\b/);
    }
  });
});
