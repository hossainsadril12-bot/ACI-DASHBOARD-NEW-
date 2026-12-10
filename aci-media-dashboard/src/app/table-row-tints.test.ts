import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Gliding tables (page-motion spec): a `Table` (or the billing `ScrollTable`, which is one) draws one gliding highlight
 * for its body rows, so a body row keeps no hover tint of its own and its sticky cells no `group-hover:` tint: an
 * instant tint would flash out of step with the glide. A row may keep a `hover:bg-*` that changes nothing (its own
 * resting colour, or transparent on a header). Sticky total rows carry `data-total-row`, so the glide skips them.
 * Plain `<table>`s (no glide) keep their rows' hover and are not scanned.
 */
function sourceFiles(p: string): string[] {
  return fs.readdirSync(p, { withFileTypes: true }).flatMap((e) => {
    const q = path.posix.join(p, e.name);
    if (e.isDirectory()) return sourceFiles(q);
    return /\.tsx$/.test(e.name) && !/\.test\.tsx$/.test(e.name) ? [q] : [];
  });
}

const gliding = sourceFiles("src/app")
  .map((file) => ({ file, src: fs.readFileSync(file, "utf8") }))
  .filter(({ src }) => /<(Table|ScrollTable)\b/.test(src));

/** Each row's opening tag, from `<TableRow` / `<ClickableRow` to the next tag (its first cell). */
const rowTags = (src: string) => [...src.matchAll(/<(?:TableRow|ClickableRow)\b[^<]*/g)].map((m) => m[0]);
/** The tag's class tokens, with a file-level `const name = "classes"` it names read in (e.g. a header row's colours). */
const tokens = (tag: string, src: string) =>
  tag.split(/[\s"'`(),{}]+/).filter(Boolean).flatMap((t) => {
    const named = /^[A-Za-z_]\w*$/.test(t) ? new RegExp(`^const ${t} = "([^"]*)";`, "m").exec(src) : null;
    return named ? [t, ...named[1].split(/\s+/)] : [t];
  });

describe("rows in gliding tables", () => {
  it("finds the gliding tables", () => {
    expect(gliding.length).toBeGreaterThanOrEqual(13);
  });
  it.each(gliding.map((g) => [g.file, g.src] as const))("%s: no own row hover tint", (_file, src) => {
    for (const tag of rowTags(src)) {
      const all = tokens(tag, src);
      const tints = all.filter((c) => /^(?:dark:)?hover:bg-/.test(c));
      const noOps = tints.filter((c) => c === "hover:bg-transparent" || all.includes(c.replace(/^(dark:)?hover:/, "$1")));
      expect(tints.filter((c) => !noOps.includes(c)), tag).toEqual([]);
    }
  });
  it.each(gliding.map((g) => [g.file, g.src] as const))("%s: no sticky-cell group-hover tint", (_file, src) => {
    expect(src.match(/\S*group-hover:bg-\S*/g) ?? []).toEqual([]);
  });
  it.each(gliding.map((g) => [g.file, g.src] as const))("%s: total rows are marked", (_file, src) => {
    for (const tag of rowTags(src).filter((t) => t.includes("TOTAL_ROW"))) expect(tag).toContain("data-total-row");
  });
});
