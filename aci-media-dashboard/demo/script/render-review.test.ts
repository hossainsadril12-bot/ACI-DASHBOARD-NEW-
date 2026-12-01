import { describe, it, expect } from "vitest";
import path from "node:path";
import { renderReview, renderReviewEn, REVIEW_FILE, REVIEW_FILE_EN } from "./render-review";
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

describe("English script review page", () => {
  const html = renderReviewEn([
    L({ id: "a-card", kind: "card", bn: "শুরু", en: "Start" }),
    L({ id: "a-one", bn: "Home <খালি>", en: "Home & empty" }),
    L({ id: "b-card", chapter: 2, kind: "card", bn: "দ্বিতীয়", en: "Second" }),
  ]);
  it("is UTF-8 HTML with one English column per chapter and no Bangla", () => {
    expect(html).toMatch(/^<!doctype html>/i);
    expect(html).toContain('<meta charset="utf-8">');
    expect(html.match(/<table/g)).toHaveLength(2);
    expect(html.match(/<th>/g)).toHaveLength(2);
    expect(html).not.toContain("<th>Bangla</th>");
    expect(/[ঀ-৿]/.test(html)).toBe(false);
  });
  it("shows every English line in order, escaped, with its id, and marks the cards", () => {
    expect(html.indexOf("Start")).toBeLessThan(html.indexOf("Home &amp; empty"));
    expect(html.indexOf("Home &amp; empty")).toBeLessThan(html.indexOf("Second"));
    expect(html).toContain("a-one");
    expect(html).toMatch(/class="card"[^>]*>[\s\S]*?Start/);
  });
  it("writes to the English review file next to the Bangla one", () => {
    expect(path.basename(REVIEW_FILE_EN)).toBe("phase3-script-review-en.html");
    expect(path.dirname(REVIEW_FILE_EN)).toBe(path.dirname(REVIEW_FILE));
  });
});
