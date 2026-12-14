import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { RecoveryCodeBox } from "./recovery-code-box";

describe("RecoveryCodeBox", () => {
  const html = renderToStaticMarkup(<RecoveryCodeBox code="P3VW8KTN2HQDMX6R" />);

  it("shows the code in groups of four, in a selectable mono box", () => {
    expect(html).toContain("P3VW-8KTN-2HQD-MX6R");
    expect(html).toMatch(/font-mono/);
    expect(html.match(/<code[^>]*class="([^"]*)"/)![1]).not.toContain("select-none");
  });

  it("has a Copy button and the shown-once warning", () => {
    expect(html).toMatch(/<button[^>]*type="button"[^>]*>.*Copy/);
    expect(html).toContain("This code is shown once. Your old code no longer works.");
  });
});
