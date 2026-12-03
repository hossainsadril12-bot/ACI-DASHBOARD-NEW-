import fs from "node:fs";
import os from "node:os";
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

  // Followed through every file they reach: a client file importing a lib module that imports the store pulls the store in
  // all the same. Type-only imports are erased; a "use server" module (../actions) is sent as a reference, so it stops there.
  it("nothing a client file reaches, through relative or @/ imports, is under src/server or src/store, or is the FY spend builder", () => {
    const offenders = reachedServerFiles(clientFiles);
    expect(offenders).toEqual([]);
  });

  it("the walk follows imports through other files and stops at use server", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "bundle-walk-"));
    try {
      // The fixture never lands in the working tree: it lives in the system temp folder.
      expect(path.dirname(tmp)).toBe(os.tmpdir());
      expect(path.relative(path.resolve(SRC, ".."), tmp)).toMatch(/^(\.\.|[A-Za-z]:)/);
      const write = (name: string, body: string) => { fs.writeFileSync(path.join(tmp, name), body); return path.join(tmp, name); };
      write("leaf.ts", 'import { STALE_MESSAGE } from "@/store/datasets";\nexport const x = STALE_MESSAGE;\n');
      write("typed.ts", 'import type { Store } from "@/store/client";\nexport type S = Store;\n');
      write("action.ts", '"use server";\nimport { getStore } from "@/store/client";\nexport async function a() { return getStore(); }\n');
      const viaLeaf = write("a.tsx", 'import { x } from "./leaf";\nexport const y = x;\n');
      const clean = write("b.tsx", 'import type { S } from "./typed";\nimport { a } from "./action";\nexport const z = a;\n');
      expect(reachedServerFiles([viaLeaf]).map((p) => p.replace(/\\/g, "/"))).toEqual(["src/store/datasets.ts"]);
      expect(reachedServerFiles([clean])).toEqual([]);
      // The FY spend builder (and the readers it pulls in) is refused too, reached through another file.
      write("mid.ts", 'import { formatMn } from "@/lib/pages/fy-spend";\nexport const f = formatMn;\n');
      const viaMid = write("c.tsx", 'import { f } from "./mid";\nexport const g = f;\n');
      expect(reachedServerFiles([viaMid])).toEqual(["src/lib/pages/fy-spend.ts"]);
      // Positive control: the light formatter is fine.
      const light = write("d.tsx", 'import { formatMn } from "@/lib/pages/mn-format";\nexport const h = formatMn;\n');
      expect(reachedServerFiles([light])).toEqual([]);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});

// The FY spend builder pulls the FY readers into the bundle; the Mn formatters the OOH files need live in the light
// @/lib/pages/mn-format. No OOH .tsx file (server body included) may value-import @/lib/pages/fy-spend.
const fySpendImports = (src: string) => [...src.matchAll(/(?:import|export)\s+([^;]*?)\s+from\s+["']@\/lib\/pages\/fy-spend["']/g)].map((m) => m[1]);

describe("2.3 files and the FY spend builder", () => {
  const ADMIN = path.join(DIR, "admin");
  const tsx = [DIR, ADMIN].flatMap((d) => fs.readdirSync(d).filter((f) => /\.tsx$/.test(f) && !/\.test\.tsx$/.test(f)).map((f) => path.join(d, f)));

  it("checks every component, including the server body and the admin folder", () => {
    const names = tsx.map((f) => path.relative(DIR, f).replace(/\\/g, "/"));
    expect(names).toEqual(expect.arrayContaining(["division-table.tsx", "ooh-body.tsx", "map-tooltip.tsx", "admin/toolbar.tsx"]));
  });

  it("the rule catches a value import or re-export from fy-spend and lets a type through", () => {
    expect(fySpendImports('import { mnText } from "@/lib/pages/fy-spend";').filter(bringsValue)).toHaveLength(1);
    expect(fySpendImports('import { type FyLine, formatMn } from "@/lib/pages/fy-spend";').filter(bringsValue)).toHaveLength(1);
    expect(fySpendImports('import type { FyLine } from "@/lib/pages/fy-spend";').filter(bringsValue)).toHaveLength(0);
    expect(fySpendImports('import { mnText } from "@/lib/pages/mn-format";')).toHaveLength(0);
  });

  it("no OOH .tsx file value-imports @/lib/pages/fy-spend", () => {
    for (const f of tsx) expect(fySpendImports(fs.readFileSync(f, "utf8")).filter(bringsValue), f).toEqual([]);
  });
});

const SRC = path.resolve(DIR, "../../..");
/** Every import or re-export that brings in a value: its module specifier. */
function valueSpecifiers(src: string): string[] {
  const out: string[] = [];
  for (const m of src.matchAll(/(?:^|\n)\s*(import|export)\s+([^;'"]*?)\s+from\s+["']([^"']+)["']/g)) {
    const clause = m[2].trim();
    if (m[1] === "export" ? clause.startsWith("type ") : !bringsValue(clause)) continue;
    out.push(m[3]);
  }
  for (const m of src.matchAll(/(?:^|\n)\s*import\s+["']([^"']+)["']/g)) out.push(m[1]);
  return out;
}
/** A relative or @/ specifier as a file under src, or null for a package. */
function resolveSpecifier(from: string, spec: string): string | null {
  const base = spec.startsWith("@/") ? path.join(SRC, spec.slice(2)) : spec.startsWith(".") ? path.resolve(path.dirname(from), spec) : null;
  if (!base) return null;
  for (const ext of ["", ".ts", ".tsx", "/index.ts", "/index.tsx"]) {
    const p = base + ext;
    if (fs.existsSync(p) && fs.statSync(p).isFile()) return p;
  }
  return null;
}
/** Files outside src/server and src/store that no client file may reach: the FY spend builder pulls in the FY readers. */
const REFUSED = new Set(["lib/pages/fy-spend.ts"]);
/** The files under src/server or src/store, or in REFUSED, reached from `start`, relative to the repo root. */
function reachedServerFiles(start: string[]): string[] {
  const seen = new Set<string>();
  const queue = [...start];
  const bad = new Set<string>();
  while (queue.length) {
    const file = queue.shift()!;
    if (seen.has(file)) continue;
    seen.add(file);
    const rel = path.relative(SRC, file).replace(/\\/g, "/");
    if (rel.startsWith("server/") || rel.startsWith("store/") || REFUSED.has(rel)) { bad.add(`src/${rel}`); continue; }
    if (!/\.tsx?$/.test(file)) continue;
    const src = fs.readFileSync(file, "utf8");
    if (!start.includes(file) && /^\s*["']use server["']/.test(src)) continue;
    for (const spec of valueSpecifiers(src)) {
      const next = resolveSpecifier(file, spec);
      if (next) queue.push(next);
    }
  }
  return [...bad].sort();
}
