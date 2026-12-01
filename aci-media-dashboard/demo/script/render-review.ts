import fs from "node:fs";
import path from "node:path";
import { SCRIPT } from "./phase3-script";
import type { ScriptLine } from "./types";

// The script review page for Sadril: each chapter as a table, Bangla next to its English meaning.
// Run: npx tsx demo/script/render-review.ts (writes D:/ACI Dashboard Research/demo-videos/phase3-script-review.html).

export const REVIEW_FILE = path.resolve(__dirname, "../../../demo-videos/phase3-script-review.html");

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export function renderReview(script: readonly ScriptLine[]): string {
  const chapters = [...new Set(script.map((l) => l.chapter))];
  const tables = chapters.map((c) => {
    const rows = script.filter((l) => l.chapter === c).map((l) =>
      `<tr${l.kind === "card" ? ' class="card"' : ""}><td class="bn" lang="bn">${esc(l.bn)}</td><td>${esc(l.en)}<div class="id">${esc(l.id)}${l.kind === "card" ? " · title card" : ""}</div></td></tr>`);
    return `<section><h2>Chapter ${c}</h2><table><thead><tr><th>Bangla</th><th>English meaning</th></tr></thead><tbody>${rows.join("")}</tbody></table></section>`;
  });
  const lines = script.filter((l) => l.kind === "line").length;
  return [
    "<!doctype html>",
    '<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">',
    "<title>Phase 3 video script</title>",
    "<style>body{font:15px/1.5 system-ui,sans-serif;margin:0 auto;max-width:1100px;padding:24px 16px;color:#1f2937;background:#fff}",
    "h1{font-size:22px;margin:0 0 4px}p.sub{color:#6b7280;margin:0 0 24px}h2{font-size:17px;margin:28px 0 8px}",
    "table{border-collapse:collapse;width:100%;table-layout:fixed}th,td{border:1px solid #e5e7eb;padding:8px 10px;vertical-align:top;text-align:left}",
    "th{background:#f9fafb}td.bn{font-size:17px;font-family:'Noto Sans Bengali','Nirmala UI',system-ui,sans-serif}",
    "tr.card td{background:#0b1f3a;color:#fff;font-weight:600}.id{color:#9ca3af;font-size:12px;margin-top:4px}</style></head><body>",
    "<h1>Phase 3 client video: Bangla script</h1>",
    `<p class="sub">${chapters.length} chapters · ${lines} lines and ${script.length - lines} title cards. The Bangla is the caption and the voice; the English meaning is for review only.</p>`,
    ...tables,
    "</body></html>",
    "",
  ].join("\n");
}

if (process.argv[1] && /render-review\.ts$/.test(process.argv[1].replace(/\\/g, "/"))) {
  fs.mkdirSync(path.dirname(REVIEW_FILE), { recursive: true });
  fs.writeFileSync(REVIEW_FILE, renderReview(SCRIPT), "utf8");
  console.log(`Wrote ${REVIEW_FILE}`);
}
