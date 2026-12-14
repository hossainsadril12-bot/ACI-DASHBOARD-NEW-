import fs from "node:fs";
import path from "node:path";
import { expect, it } from "vitest";

// A builder that filters rows carrying a brand must use rowInScope; the business-only inScope is for whole datasets and
// lists. Every file that imports inScope is listed here, so a new builder cannot skip the brand limit unseen. Adding a
// file to this list needs a reason: it must never filter brand rows with inScope.
const BUSINESS_ONLY = [
  "src/app/(modules)/data-entry/atl-batch.ts", // ATL upload batches per dataset (category), never brand rows
  "src/app/(modules)/data-entry/cards-state.ts", // upload cards per dataset
  "src/app/(modules)/data-entry/history-scope.ts", // upload history per dataset
  "src/app/(modules)/data-entry/manual-data.ts", // the business list; rows use ownRow
  "src/lib/pages/atl.ts", // categories; ours uses brandInScope
  "src/lib/pages/digital.ts", // Digital files; rows use rowInScope
  "src/lib/pages/settings.ts", // 7.2 data sources per dataset
  "src/server/download/sources.ts", // source files (refused to limited people anyway)
  "src/server/manual-entry.ts", // new brands per business; rows use ownRow
].sort();

function sourceFiles(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) return e.name === ".spine" ? [] : sourceFiles(p);
    return /\.tsx?$/.test(e.name) && !/\.test\.tsx?$/.test(e.name) ? [p] : [];
  });
}

it("only the listed files import the business-only inScope", () => {
  const importsInScope = /import\s*\{[^}]*\binScope\b[^}]*\}\s*from\s*"@\/lib\/business-scope"/;
  const found = sourceFiles(path.join(process.cwd(), "src"))
    .filter((f) => importsInScope.test(fs.readFileSync(f, "utf8")))
    .map((f) => path.relative(process.cwd(), f).split(path.sep).join("/"))
    .sort();
  expect(found).toEqual(BUSINESS_ONLY);
});
