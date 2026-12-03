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

// The admin dialogs run in the browser: they take only types from the server and the store (MasterPreview, for one).
// Writes go through the server action (../actions, "use server") or the upload routes, never a server module.
const serverImports = (src: string) => [...src.matchAll(/import\s+([^;]*?)\s+from\s+["']@\/(?:server|store)\/[^"']+["']/g)].map((m) => m[1]);

describe("2.3 client components and server modules", () => {
  const ADMIN = path.join(DIR, "admin");
  const clientFiles = [
    ...fs.readdirSync(DIR).filter((f) => /\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f) && !SERVER.has(f) && f !== "actions.ts").map((f) => path.join(DIR, f)),
    ...fs.readdirSync(ADMIN).filter((f) => /\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f)).map((f) => path.join(ADMIN, f)),
  ];

  it("checks the admin folder and the photo shrinker", () => {
    const names = clientFiles.map((f) => path.relative(DIR, f).replace(/\\/g, "/"));
    expect(names).toEqual(expect.arrayContaining(["photo-shrink.ts", "admin/admin-context.tsx", "admin/master-dialog.tsx", "admin/paste-dialog.tsx", "admin/site-form-dialog.tsx"]));
  });

  it("the rule catches a value import from the store", () => {
    expect(serverImports('import { STALE_MESSAGE } from "@/store/datasets";').filter(bringsValue)).toHaveLength(1);
    expect(serverImports('import type { MasterPreview } from "@/server/ooh-sites";').filter(bringsValue)).toHaveLength(0);
  });

  it("every client file imports only types from @/server and @/store, and nothing from the builder", () => {
    for (const f of clientFiles) {
      const src = fs.readFileSync(f, "utf8");
      expect(serverImports(src).filter(bringsValue), f).toEqual([]);
      expect(builderImports(src).filter(bringsValue), f).toEqual([]);
    }
  });
});
