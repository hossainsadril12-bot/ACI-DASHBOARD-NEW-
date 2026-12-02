import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// The 2.3 client components take only types from the page builder (@/lib/pages/ooh), so the builder and its readers
// stay out of the browser bundle. Their shared texts come from the light @/lib/pages/ooh-texts.
// Only the server page and the server body may import the builder's values.

const DIR = path.dirname(fileURLToPath(import.meta.url));
const SERVER = new Set(["page.tsx", "ooh-body.tsx"]);
/** Each import statement from the builder, as written. */
const builderImports = (src: string) => [...src.matchAll(/import\s+([^;]*?)\s+from\s+["']@\/lib\/pages\/ooh["']/g)].map((m) => m[1]);
/** An import that brings in a value (not only `import type …` or `{ type A, type B }`). */
const bringsValue = (clause: string) =>
  !clause.startsWith("type ") && (!clause.startsWith("{") || clause.slice(1, -1).split(",").some((p) => p.trim() && !p.trim().startsWith("type ")));

describe("2.3 client components and the page builder", () => {
  const files = fs.readdirSync(DIR).filter((f) => /\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f) && !SERVER.has(f));

  it("checks the folder's components", () => {
    expect(files).toEqual(expect.arrayContaining(["division-table.tsx", "ooh-pills.tsx", "site-dialog.tsx", "sites-table.tsx", "ooh-map.tsx"]));
  });

  it("the rule tells a value import from a type-only one", () => {
    expect(bringsValue("{ DASH, type OohView }")).toBe(true);
    expect(bringsValue("{ type OohView }")).toBe(false);
    expect(bringsValue("type { OohView }")).toBe(false);
  });

  it("every other file imports only types from the builder", () => {
    for (const f of files) expect(builderImports(fs.readFileSync(path.join(DIR, f), "utf8")).filter(bringsValue), f).toEqual([]);
  });
});
