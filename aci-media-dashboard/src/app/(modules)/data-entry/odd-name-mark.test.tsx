import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { OddLeftOut, OddNameMark } from "./odd-name-mark";

const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();

describe("OddNameMark", () => {
  it("says why a name looks odd", () => { expect(text(renderToStaticMarkup(<OddNameMark name="Savlon, Soap" />))).toBe("Looks odd: has a comma"); });
  it("shows the name as plain text, never as markup", () => {
    const html = renderToStaticMarkup(<OddNameMark name="<b>x</b>" />);
    expect(html).not.toContain("<b>");
  });
  it("renders nothing for a fine name", () => { expect(renderToStaticMarkup(<OddNameMark name="Savlon Soap" />)).toBe(""); });
});
describe("OddLeftOut", () => {
  it("counts the names left out", () => { expect(text(renderToStaticMarkup(<OddLeftOut count={2} />))).toBe("2 names look odd and were left out of Add all."); });
  it("renders nothing for 0", () => { expect(renderToStaticMarkup(<OddLeftOut count={0} />)).toBe(""); });
});
