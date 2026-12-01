import fs from "node:fs";
import path from "node:path";
import { SCRIPT } from "./phase3-script";
import type { ScriptLine } from "./types";

// The script review pages for Sadril: each chapter as a table. The Bangla page puts each Bangla line next to its
// English meaning; the English page (the delivered video's script) has the English lines alone.
// Run: npx tsx demo/script/render-review.ts (writes both pages into D:/ACI Dashboard Research/demo-videos).

export const REVIEW_FILE = path.resolve(__dirname, "../../../demo-videos/phase3-script-review.html");
export const REVIEW_FILE_EN = path.resolve(__dirname, "../../../demo-videos/phase3-script-review-en.html");

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const STYLE = [
  "<style>body{font:15px/1.5 system-ui,sans-serif;margin:0 auto;max-width:1100px;padding:24px 16px;color:#1f2937;background:#fff}",
  "h1{font-size:22px;margin:0 0 4px}p.sub{color:#6b7280;margin:0 0 24px}h2{font-size:17px;margin:28px 0 8px}",
  "table{border-collapse:collapse;width:100%;table-layout:fixed}th,td{border:1px solid #e5e7eb;padding:8px 10px;vertical-align:top;text-align:left}",
  "th{background:#f9fafb}td.bn{font-size:17px;font-family:'Noto Sans Bengali','Nirmala UI',system-ui,sans-serif}td.en{font-size:17px}",
  "tr.card td{background:#0b1f3a;color:#fff;font-weight:600}.id{color:#9ca3af;font-size:12px;margin-top:4px}</style></head><body>",
].join("\n");

const idOf = (l: ScriptLine) => `<div class="id">${esc(l.id)}${l.kind === "card" ? " · title card" : ""}</div>`;
const rowClass = (l: ScriptLine) => (l.kind === "card" ? ' class="card"' : "");

function page(script: readonly ScriptLine[], title: string, sub: string, head: string, row: (l: ScriptLine) => string): string {
  const chapters = [...new Set(script.map((l) => l.chapter))];
  const tables = chapters.map((c) =>
    `<section><h2>Chapter ${c}</h2><table><thead><tr>${head}</tr></thead><tbody>${script.filter((l) => l.chapter === c).map(row).join("")}</tbody></table></section>`);
  const lines = script.filter((l) => l.kind === "line").length;
  return [
    "<!doctype html>",
    '<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">',
    "<title>Phase 3 video script</title>",
    STYLE,
    `<h1>${title}</h1>`,
    `<p class="sub">${chapters.length} chapters · ${lines} lines and ${script.length - lines} title cards. ${sub}</p>`,
    ...tables,
    "</body></html>",
    "",
  ].join("\n");
}

/** The Bangla script: Bangla | English meaning. */
export function renderReview(script: readonly ScriptLine[]): string {
  return page(script, "Phase 3 client video: Bangla script", "The Bangla is the caption and the voice; the English meaning is for review only.",
    "<th>Bangla</th><th>English meaning</th>",
    (l) => `<tr${rowClass(l)}><td class="bn" lang="bn">${esc(l.bn)}</td><td>${esc(l.en)}${idOf(l)}</td></tr>`);
}

/** The English script, one column: each line is both the caption and the voice. */
export function renderReviewEn(script: readonly ScriptLine[]): string {
  return page(script, "Phase 3 client video: English script", "Each line is the caption on screen and what the voice (Andrew) says.",
    "<th>English caption and voice</th>",
    (l) => `<tr${rowClass(l)}><td class="en">${esc(l.en)}${idOf(l)}</td></tr>`);
}

if (process.argv[1] && /render-review\.ts$/.test(process.argv[1].replace(/\\/g, "/"))) {
  fs.mkdirSync(path.dirname(REVIEW_FILE), { recursive: true });
  fs.writeFileSync(REVIEW_FILE, renderReview(SCRIPT), "utf8");
  fs.writeFileSync(REVIEW_FILE_EN, renderReviewEn(SCRIPT), "utf8");
  console.log(`Wrote ${REVIEW_FILE}\nWrote ${REVIEW_FILE_EN}`);
}
