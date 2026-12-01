import { describe, it, expect } from "vitest";
import { renderReview } from "./render-review";
import type { ScriptLine } from "./types";

const L = (o: Partial<ScriptLine> & Pick<ScriptLine, "id">): ScriptLine => ({ chapter: 1, kind: "line", bn: "বাংলা", en: "English", ...o });

describe("script review page", () => {
  const html = renderReview([
    L({ id: "a-card", kind: "card", bn: "শুরু", en: "Start" }),
    L({ id: "a-one", bn: "Home <খালি>", en: "Home & empty" }),
    L({ id: "b-card", chapter: 2, kind: "card", bn: "দ্বিতীয়", en: "Second" }),
  ]);
  it("is UTF-8 HTML with a Bangla | English meaning table per chapter", () => {
    expect(html).toMatch(/^<!doctype html>/i);
    expect(html).toContain('<meta charset="utf-8">');
    expect(html.match(/<table/g)).toHaveLength(2);
    expect(html).toContain("<th>Bangla</th>");
    expect(html).toContain("<th>English meaning</th>");
  });
  it("shows every line in order, escaped, with its id", () => {
    expect(html.indexOf("শুরু")).toBeLessThan(html.indexOf("Home &lt;খালি&gt;"));
    expect(html.indexOf("Home &lt;খালি&gt;")).toBeLessThan(html.indexOf("দ্বিতীয়"));
    expect(html).toContain("Home &amp; empty");
    expect(html).not.toContain("<খালি>");
    expect(html).toContain("a-one");
  });
  it("marks the title cards", () => {
    expect(html).toMatch(/class="card"[^>]*>[\s\S]*?শুরু/);
  });
});
